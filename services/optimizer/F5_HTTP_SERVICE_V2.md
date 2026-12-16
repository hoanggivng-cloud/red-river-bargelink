# TV1-10 — F5 HTTP Service v2 (giai đoạn đầu)

Trạng thái: `POST /internal/v2/f5/solve` (`planning-optimizer-http.v2`) đã triển khai trong
[`http_v2.py`](src/bargelink_optimizer/http_v2.py) theo
[contract đã khóa](../../docs/api/f5-v2-canonical-contract.md). Tài liệu này **không đổi**
contract; nó chỉ ghi triển khai làm gì, chưa làm gì và hiểu chỗ nào theo cách nào.
Dữ liệu vẫn là BASE CONTROL synthetic (`APPROVED_RESEARCH_ONLY`), không phải production.
HTTP v1 (`/internal/v1/f5/solve`) giữ nguyên route, envelope, mã lỗi và kết quả.

## Phạm vi giai đoạn đầu (khóa theo contract)

| Hạng mục | Có | Không (cố ý) |
|---|---|---|
| Dữ liệu | đúng `f5_input` của BASE đã ghim (trùng byte JCS, digest `090ff43b…c036`) | mọi `f5_input` khác → `422 UNSUPPORTED_F5_FEATURE` |
| Chế độ | `cheapest`, `balanced`, `green` trên **một** MILP core | Pareto qua HTTP, Mode B (CO₂e theo chuyến) |
| Rủi ro | `risk_source = precomputed` | `monte_carlo`: kiểm cấu trúc rồi từ chối `422 PROVENANCE_NOT_ALLOWED` (registry time model rỗng) |
| CO₂e | Mode A (theo lô) | không đọc DATA-19/20A |

Không có thay đổi nào ở `milp.py`, `multiobjective.py`, `validator.py`, `f5_input.py`,
`emissions.py`, `solve_plan` hay evidence lịch sử; `app.py` chỉ thêm hai dòng gắn router v2.

## Đường đi của một request

`solve_v2` ghi `started = monotonic()` ngay khi nhận request, đọc thân (cùng giới hạn
`F5_MAX_BODY_BYTES` với v1), rồi chạy `process()` trong threadpool theo đúng thứ tự §5:

| Bước | Kiểm | Lỗi |
|---|---|---|
| 1 | thân ≤ giới hạn, JSON hợp lệ (không khóa trùng, không `NaN`/`Infinity`) | `400 INVALID_ENVELOPE` |
| 2 | đúng tập 14 field, version, UUID, `idempotency_key`, mode, `objective_params` theo mode, `risk_source`/`risk`, `time_budget_s` 1..60, provenance | `400 INVALID_ENVELOPE` · `400 UNSUPPORTED_SCHEMA_VERSION` · `422 UNSUPPORTED_OBJECTIVE` (mode bị tắt) · `422 PROVENANCE_NOT_ALLOWED` |
| 3 | `request_sha256` = `H(JCS(body bỏ request_id, request_sha256))` | `400 INVALID_ENVELOPE` |
| 4 | ≤ 120 lô, ≤ 50 chuyến, `locks` rỗng/vắng | `422 UNSUPPORTED_F5_FEATURE` |
| 5 | gói nghiên cứu đã ghim có sẵn | `503 OPTIMIZER_UNAVAILABLE` (`retryable=false`) |
| 6 | `input_sha256` = `H(JCS(f5_input))` | `400 INVALID_F5_INPUT` |
| 7 | schema, số chính xác, coverage, đối soát chi phí, precheck (`prepare_problem`) | `400 INVALID_F5_INPUT` |
| 8 | `f5_input` trùng byte BASE | `422 UNSUPPORTED_F5_FEATURE` |
| 9 | chỉ `monte_carlo`: `time_model`, digest, season, registry | `400 INVALID_TIME_MODEL` · `422 PROVENANCE_NOT_ALLOWED` |
| 10 | còn slot (dùng chung semaphore với v1) | `429 OPTIMIZER_BUSY`, `retryable=true`, `Retry-After: 1` |
| 11 | giải, rồi kiểm độc lập response | `200` · `500 SOLVER_INTERNAL_ERROR` |

Lỗi đầu tiên quyết định mã. Không request nào bị từ chối ở bước 1–10 khởi chạy solver
hay chiếm slot (có test).

## Giải và ngân sách

- Mỗi chế độ gọi `multiobjective._solve_mode` → `milp.solve_epsilon` → `milp._solve`: cùng
  một lõi, cùng SCIP, cùng seed (`f5_input.seed`, không có seed thứ hai). Không gọi
  `solve_plan`; cap `emission_cap_kgco2e` của payload **không bao giờ** được áp
  (`constraints.payload_emission_cap_applied = false`).
- Một ngân sách: `deadline = started + time_budget_s`, `started` là lúc nhận request nên
  thời gian kiểm input tính vào ngân sách. Mỗi bước nhận số giây nguyên còn lại (tối đa
  60); còn < 1 s thì không khởi chạy (`solver_invoked=false`, `TIMEOUT`). Hệ quả của quy
  tắc này: `time_budget_s = 1` hợp lệ về envelope nhưng không bao giờ khởi chạy được bước
  nào sau khi đã trôi qua bất kỳ thời gian nào → `200 TIMEOUT`, `exhausted_at =
  BEFORE_SOLVE`.
- Ba trạng thái: `solve_status ∈ {OPTIMAL, INFEASIBLE, TIMEOUT}`, `simulation_status =
  NOT_APPLICABLE`, `pipeline_status ∈ {COMPLETE, NO_PLAN}`. Nghiệm chưa chứng minh
  (`FEASIBLE`) ở một bước là `TIMEOUT`, không bao giờ trả nghiệm một phần hay chữ
  `FEASIBLE`. Vô nghiệm ở bước sau bước đầu, OPTIMAL thiếu bằng chứng tối ưu, vi phạm bất
  biến từ điển, lỗi backend MIP → `500`, không có body 200.
- `budget.exhausted_at`: `BEFORE_SOLVE` (bước đầu không khởi chạy được), `DURING_SOLVE`
  (hết ngân sách giữa/trong các bước), `null` nếu ngân sách không cắt pipeline (kể cả khi
  hậu kiểm làm `budget.status = EXCEEDED`).

## Kiểm độc lập trước khi trả 200

`validate_plan` (validator độc lập với MIP) chạy trên **chính các field của response**
(`assignments`, `opened_trips`, tổng): R1–R6, ε / cap chi phí **đã áp** (theo `constraints`,
không theo payload), chi phí/CO₂e/`miss_probability` từng dòng và tổng chính xác. Sai một
chỗ là `500`. Test sửa từng field của kết quả solver rồi xác nhận service không trả 200.

## Hash (§3.1)

`input_sha256`, `request_sha256` được Python **tính lại** trên body nhận được và phải
trùng request; response echo giá trị Python tính. `effective_input_sha256` = digest của
`f5_input_eff` (= `f5_input` khi `precomputed`) nên bằng `input_sha256`. Retry chỉ đổi
`request_id` thì `request_sha256` không đổi. Vector known-answer của request cố định
(`green`, Δ = 500.000, id cố định): `request_sha256 =
fb539f26a8e58f5f7579969fc34d6693772678eec7312889760e828d933008c0`. Node (thư viện
`canonicalize` của Backend + `node:crypto`) và Python (`rfc8785`) cho cùng giá trị
(`tests/test_f5_v2_interop.py`).

## Hiểu contract ở chỗ còn hở (đều theo hướng từ chối, không nới)

1. Khóa trùng trong JSON và `NaN`/`Infinity` là `400 INVALID_ENVELOPE`: hash tính trên giá
   trị đã parse nên thân parse mơ hồ không được nhận.
2. UUID phải đúng dạng 8-4-4-4-12.
3. Thân không canonical hóa được (RFC 8785): `INVALID_F5_INPUT` nếu nguyên nhân nằm ở
   `f5_input` (đúng "JCS lỗi" ở §9), ngược lại `INVALID_ENVELOPE`.
4. §5 bước 2 liệt kê cấu trúc/digest provenance (400) trước giá trị provenance (422); dùng
   đúng thứ tự viết đó (v1 kiểm giá trị trước). Hai lỗi cùng lúc là trường hợp hiếm.
5. `diagnostics` chỉ có `STAGE_INFEASIBLE` / `STAGE_TIME_LIMIT` cho kết quả không có plan.
6. Mode hợp lệ có thể bị tắt theo môi trường (`http_v2.ENABLED_MODES`) → `422
   UNSUPPORTED_OBJECTIVE`; giai đoạn đầu cả ba đều bật.

## Đối chiếu §14 (phía Python)

| # | Trạng thái | Ghi chú |
|---|---|---|
| P1 endpoint v2 | **xong** | tách khỏi v1; test v1 không đổi |
| P2 MC + `solve_mode` | **một phần** | `solve_mode` dùng cho 3 chế độ; `plan_with_risk`/MC chưa nối (ngoài giai đoạn đầu) |
| P3 một ngân sách từ lúc nhận | **xong** | `started`/`deadline` truyền vào `_solve_mode` |
| P4 `INSUFFICIENT_DATA` / `INVALID_TIME_MODEL` | **một phần** | `INVALID_TIME_MODEL` xong; `INSUFFICIENT_DATA` chưa có đường tới vì không có request MC nào qua registry (lớp lỗi vẫn là con của `ValueError`, nên khi mở MC phải bắt riêng trước) |
| P5 `429 OPTIMIZER_BUSY` | **xong** | dùng chung semaphore với v1; v1 vẫn trả 503 |
| P6 `request_sha256`, `effective_input_sha256` | **xong** | |
| P7 đổi tên field, `FEASIBLE`→`TIMEOUT`, `SOLVER_ERROR`→500 | **xong** | |
| P8 seed = `f5_input.seed` | **xong** | |
| P9 registry time model | **xong (rỗng)** | `APPROVED_TIME_MODEL_SHA256 = ∅`; mở registry mà chưa có pipeline thì `500` (fail closed, có test) |
| P10 `evaluate_plan` với kết quả `solve_epsilon` | **chưa** | hậu kiểm MC thuộc giai đoạn sau |
| P11 `simulation_status`, `pipeline_status` | **xong** cho `precomputed` | các giá trị MC (`COMPLETED`, `SKIPPED_BUDGET`, `NOT_RUN`, `PLAN_WITHOUT_POST_EVALUATION`) chưa phát sinh |
| P12 `apply_pair_risk` / `f5_input_eff` | **chưa** | chỉ cần khi mở `monte_carlo` |

Phía Backend (B1–B10) không thuộc nhiệm vụ này và không bị sửa.

## Kiểm thử

- `tests/test_f5_http_v2.py`: ba chế độ trên BASE so với bảng §11 **và** oracle vét cạn
  (`oracle_f5`: ε ∈ 10 giá trị, Δ ∈ 6 giá trị, ε = 2.729/1.000/0 → `INFEASIBLE`); mọi
  response được `tests/v2_support.py` kiểm lại bằng số học riêng (không dùng mã service);
  hash; ánh xạ lỗi theo từng mã và thứ tự; admission 429 và dùng chung slot với v1;
  timeout bằng đồng hồ giả; lỗi nội bộ → 500; kiểm độc lập bằng cách sửa kết quả solver;
  MC bị từ chối; v1 không đổi (khớp `evidence/base-control-http-v1.json`).
- `tests/test_f5_v2_interop.py` (marker `interop`): client Node dùng `canonicalize` của
  Backend dựng request v2, gọi service thật qua uvicorn; hash trùng Python, retry giữ
  `request_sha256`, field đổi sau khi băm bị từ chối. Backend chưa có adapter v2 nên không
  thể chạy `F5HttpAdapter` cho v2; bộ interop v1 vẫn chạy adapter thật cho v1.
- `ruff check`, `ruff format --check`, `mypy` (thêm `http_v2.py` vào phạm vi).

### Kết quả chạy thật (worktree `tv1-http-v2`, nhánh `feature/tv1-10-http-v2`, base `75050cc`)

| Hạng mục | Kết quả |
|---|---|
| Bộ mặc định | `766 passed, 22 deselected` (580 cũ + 186 mới trong `test_f5_http_v2.py`) |
| `-m perf` | `6 passed` (MILP không đổi) |
| Interop v2 + v1 (`F5_INTEROP_REQUIRED=1 -m interop`) | `16 passed` (6 v2 + 10 v1 với adapter Backend thật) |
| `ruff check` / `ruff format --check` | sạch / 54 file đã format |
| `mypy --no-incremental` | `no issues found in 11 source files` |
| `pip check` | `No broken requirements found` |
| BASE regression (`base_regression.compare`, chỉ đọc) | `INPUT_EQUIVALENT`, `RESULT_EQUIVALENT` (152.556.800 VND / 3.000 kgCO₂e), `IMPLEMENTATION_HASH_CHANGED` do `f5_input.py`, `milp.py`, `validator.py` đã đổi từ trước TV1-10 |
| Evidence khóa `base-control-milp-v1.json` | sha `1a9a54a1…` không đổi; `evidence/` không khác `HEAD` |

Kiểm thử đột biến (đã chạy một lần, file được khôi phục): 14/14 đột biến vào `http_v2.py`
(thứ tự bước, hash, ánh xạ mã lỗi, hậu kiểm độc lập, ngân sách…) đều làm ít nhất một test đỏ.
