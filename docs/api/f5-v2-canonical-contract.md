# F5 HTTP Contract v2 — canonical (`planning-optimizer-http.v2`)

**Trạng thái tài liệu:** CONTRACT_FROZEN_FOR_REVIEW — phương án do project owner chọn (TV1-09,
rà soát nhất quán TV1-09F, 08/12/2026), ghi lại để TV1 và TV5 triển khai. **Chưa triển
khai:** endpoint `POST /internal/v2/f5/solve` không tồn tại trong code; Backend adapter chỉ
biết v1. Mọi chỗ code hiện tại khác contract được đánh dấu `IMPLEMENTATION_REQUIRED` (danh
sách đầy đủ ở §14). Tài liệu này không đổi HTTP v1, `f5-offline.1`, MILP core, Monte Carlo
TV1-07F, CO₂e Mode A hay BASE CONTROL.

**Phạm vi giai đoạn đầu (khóa):**

| Hạng mục | Giai đoạn đầu | Ngoài phạm vi ban đầu |
|---|---|---|
| Dữ liệu | chỉ BASE CONTROL synthetic đã ghim (`TV1_BASE_CONTROL_APPROVED_20261124`, trùng byte) | mọi `f5_input` khác |
| Chế độ | `cheapest`, `balanced`, `green` | Pareto qua HTTP (chỉ offline F11) |
| Rủi ro | `risk_source = precomputed` | `monte_carlo` bị từ chối (`422`) khi registry time model rỗng (§10) |
| CO₂e | Mode A (theo lô) | Mode B (theo chuyến) |
| Δ/ε | bắt buộc truyền tường minh, không mặc định | chính sách Δ/ε chính thức (PENDING_APPROVAL) |

Field và mã lỗi của `monte_carlo` (§3, §6, §9) được định nghĩa ngay để không phải đổi version
sau, nhưng chưa có request `monte_carlo` nào được chấp nhận.

**Căn cứ đã đọc (đối chiếu ngày 08/12/2026):**

| Nguồn | Vị trí | Trạng thái Git |
|---|---|---|
| HTTP v1 (Backend baseline) | `docs/api/f5-http-integration-contract-v1.md` | trên `main` |
| Python HTTP v1 | `services/optimizer/src/bargelink_optimizer/app.py` | trên `main` |
| `f5-offline.1` | `services/optimizer/src/bargelink_optimizer/f5-input.schema.json` | trên `main` |
| F5Input facade, F7 (TV1-06J) | nhánh `feature/tv1-postmerge-integration` tới `b9d799d` | **chưa merge** vào `origin/main` (74869a1) |
| Monte Carlo (TV1-07F) | `simulation.py`, `risk_pipeline.py`, `MONTE_CARLO_V1.md` @ `4c27f3f` | **chưa merge** |
| Multi-objective (TV1-08F) | `milp.solve_epsilon`, `multiobjective.py`, `emissions.py`, `MULTIOBJECTIVE_V1.md` | **chưa commit** (worktree `tv1-multiobjective`) |
| Backend adapter/mapper/repository | `apps/backend/src/integrations/f5-http.adapter.ts`, `src/plans/f5-input-mapper.ts`, `src/plans/planning-preparation.ts`, `src/plans/planning-execution.repository.ts`, `prisma/schema.prisma` | trên `main`; không đổi từ `52597cd` tới `origin/main` |
| DATA-19A (thời gian) | worktree `tv2-data19a`, `time-parameters-v1-2026-12-08` | chưa commit; PARTIAL |
| DATA-20A (CO₂e) | worktree `tv2-data20a`, `emission-factors-v1-2026-12-08` | chưa commit; PARTIAL |

## 1. Mục đích

Một endpoint nội bộ để Backend (NestJS worker) yêu cầu F5 lập kế hoạch tuần theo ba mục tiêu
`cheapest` / `balanced` / `green` trên **cùng một** F5 MILP core, và nhận lại một kết quả
Backend đối soát được trước khi lưu.

Nguyên tắc không đổi so với v1:

* **Một** F5 MILP core (`milp._solve`), không solver thứ hai, không trọng số, không heuristic.
* Frontend không gọi Python; Python không truy cập DB; Backend tự đối soát và lưu.
* Kết quả chưa chứng minh tối ưu không bao giờ được gọi là `OPTIMAL`.
* Không thay dữ liệu thiếu bằng 0; không tự nới ràng buộc để có nghiệm.
* v1 (`/internal/v1/f5/solve`, `planning-optimizer-http.v1`) và `f5-offline.1` giữ nguyên.

## 2. Các chế độ tối ưu và ràng buộc áp dụng

`C` = chi phí kỳ vọng F5 (xe + sà lan + phí mở chuyến một lần + phạt kỳ vọng
`n·π·p_bps/10000`), chính xác (phân số). `E` = Σ hệ số CO₂e của phương án được chọn cho từng
lô (Mode A, §7). Mỗi chế độ là ε-constraint theo thứ tự từ điển của TV1-08F
(`multiobjective.solve_mode`); bước sau chỉ phá hòa.

| `optimization_mode` | Bước (tên `stage`) | `objective_params` | Ràng buộc phát thải | Ràng buộc chi phí |
|---|---|---|---|---|
| `cheapest` | `min_cost`: `C* = min C`; `tie_break_min_co2e`: `min E` s.t. `C ≤ C*` | `{}` | **không** | chỉ ở bước phá hòa |
| `balanced` | `min_cost`: `C* = min C` s.t. `E ≤ ε`; `tie_break_min_co2e`: `min E` s.t. `E ≤ ε`, `C ≤ C*` | `{"epsilon_kgco2e": ε}` | `E ≤ ε` (đây là R7 duy nhất) | chỉ ở bước phá hòa |
| `green` | `c_min`: `C_min = min C`; `min_co2e`: `E* = min E` s.t. `C ≤ C_min + Δ`; `tie_break_min_cost`: `min C` s.t. `E ≤ E*`, `C ≤ C_min + Δ` | `{"delta_vnd": Δ}` | **không** (chỉ `E ≤ E*` ở bước phá hòa) | `C ≤ C_min + Δ` |

### 2.1 Ràng buộc thực sự áp dụng

| Ràng buộc | Nguồn trong request | `cheapest` | `balanced` | `green` |
|---|---|:-:|:-:|:-:|
| R1 mỗi lô đúng một phương án | `f5_input.model.shipments/pairs` | ✓ | ✓ | ✓ |
| R2 sức chở | `f5_input.model.trips[].capacity_teu` | ✓ | ✓ | ✓ |
| R3 chỉ ghép lô–chuyến có trong `pairs` | `f5_input.model.pairs` | ✓ | ✓ | ✓ |
| R4 `p_bps ≤ beta_bps` | `pairs[].p_bps` (§6), `model.beta_bps` | ✓ | ✓ | ✓ |
| R5 số chuyến thuê ≤ `max_chartered_trips` | `model.max_chartered_trips` | ✓ | ✓ | ✓ |
| R6 lô bị khóa | `model.locks` | phải rỗng (§3) | phải rỗng | phải rỗng |
| R7 theo `model.emission_cap_kgco2e` | — | **không áp** | **không áp** | **không áp** |
| `E ≤ ε` | `objective_params.epsilon_kgco2e` | — | ✓ | — |
| `C ≤ C_min + Δ` | `objective_params.delta_vnd` | — | — | ✓ |

### 2.2 Quan hệ với các field legacy trong `f5_input`

`f5_input` là payload `f5-offline.1` nguyên trạng (schema `additionalProperties: false`,
mọi field dưới đây đã kiểm tra là **bắt buộc** trong schema, trừ `model.locks`):

| Field `f5-offline.1` | Kiểu trong schema | Vai trò trong v2 |
|---|---|---|
| `seed` (cấp gốc, bắt buộc) | int `0..2147483647` | seed duy nhất của request: SCIP (`randomization/randomseedshift`) và, khi có, hai pha MC |
| `data_status`, `model.status` | const `"synthetic"` | v2 giai đoạn đầu chỉ có dữ liệu synthetic |
| `model.beta_bps` | int `0..10000` | R4, mọi chế độ |
| `model.max_chartered_trips` | int `≥ 0` | R5, mọi chế độ |
| `model.emission_cap_kgco2e` | int `≥ 0`, bắt buộc | **legacy**: vẫn phải có để qua schema và thuộc `input_sha256`, nhưng **không bao giờ** được áp trong v2. Không suy ε từ field này và không ghi ε vào field này. Response trả giá trị trong `constraints.payload_emission_cap_kgco2e` cùng `payload_emission_cap_applied = false` |
| `model.locks` | mảng, không bắt buộc | rỗng hoặc vắng; không rỗng → `422 UNSUPPORTED_F5_FEATURE` |
| `model.pairs[].p_bps` | int `0..10000`, bắt buộc | `precomputed`: dùng nguyên trạng cho R4 và phạt kỳ vọng |
| `shipments[].truck_kgco2e`, `pairs[].kgco2e` | int `≥ 0`, bắt buộc | hệ số Mode A (§7) |

`f5_input` **không** có field chế độ; chế độ chỉ đến từ `optimization_mode`. Với BASE giai
đoạn đầu, các giá trị cố định là `seed = 20261124`, `beta_bps = 1000`,
`max_chartered_trips = 0`, `emission_cap_kgco2e = 3024`, `locks = []`.

Δ, ε chỉ nhận giá trị **tường minh** trong request; không có mặc định, không có chính sách
chính thức (PENDING_APPROVAL nhóm). `C_min` do Python tính trong cùng request.

## 3. Request schema

`POST /internal/v2/f5/solve`, `Content-Type: application/json`, `Accept: application/json`,
TLS client certificate như v1 §2. Body là object với **đúng** tập field dưới đây (field lạ hoặc
thiếu → `400 INVALID_ENVELOPE`). Mọi số nguyên JSON trong body nằm trong `0..2^53−1`
(miền số nguyên của RFC 8785).

| Field | Kiểu | Quy tắc |
|---|---|---|
| `contract_version` | string | `"planning-optimizer-http.v2"` |
| `input_schema_version` | string | `"f5-offline.1"` |
| `request_id` | UUID | mới cho mỗi lần truyền (kể cả retry) |
| `plan_id` | UUID | `KeHoach.id` |
| `idempotency_key` | string không rỗng | logical solve key; như v1 |
| `input_sha256` | hex64 thường | §3.1 |
| `request_sha256` | hex64 thường | §3.1 |
| `optimization_mode` | enum | `cheapest` \| `balanced` \| `green` |
| `objective_params` | object | `cheapest`: `{}`; `balanced`: `{"epsilon_kgco2e": int}`; `green`: `{"delta_vnd": int}`; key thừa/thiếu, float, bool, chuỗi → 400 |
| `risk_source` | enum | `precomputed` \| `monte_carlo` (giai đoạn đầu: chỉ `precomputed` được chấp nhận, §10) |
| `risk` | object \| null | `precomputed` → `null`; `monte_carlo` → object bên dưới |
| `time_budget_s` | int | `1..60`, tổng cho cả request (§8) |
| `provenance` | object | đúng 7 field như v1 (`data_status`, `approval_status`, `scenario_id`, `decision_id`, `input_snapshot_sha256`, `source_lock_sha256`, `precheck_evidence_sha256`) |
| `f5_input` | object | toàn bộ payload `f5-offline.1` (§2.2), không thêm/bớt field |

`risk` khi `risk_source = monte_carlo` (định nghĩa sẵn, chưa được chấp nhận):

| Field | Kiểu | Quy tắc |
|---|---|---|
| `time_model` | object | `mc-time-model.v1` (TV1-07F: `schema`, `data_status`, `label`, `origin`, `reason`, `run`, `seasons`; mỗi phân phối có `status`, `source_ref`, `reason` nếu synthetic) |
| `time_model_sha256` | hex64 | `SHA-256(JCS(time_model))`, như `simulation.validate_time_model` |
| `season` | enum | `dry` \| `wet` \| `all_year` (Prisma `Season`); không bí danh |
| `pre_samples` / `post_samples` | int | cố định `1000` / `10000`; giá trị khác → 400 |

* Seed: **một** seed = `f5_input.seed`. Không có field seed riêng trong envelope hay `risk`.
* Sidecar `external_checks` và `icd_loading_checks` **không** truyền qua HTTP: như v1, Python
  dùng bản đã ghim cùng BASE (gồm `icd_cutoff_utc`).

### 3.1 Các hash (không tự tham chiếu)

Ký hiệu: `JCS(x)` = bytes UTF-8 của RFC 8785 cho giá trị JSON `x` (Python `rfc8785.dumps`,
Backend `canonicalize`, như v1); `H(b)` = SHA-256 của bytes `b`, viết hex 64 ký tự thường.

| Hash | Công thức | Ai tính / kiểm | Tự tham chiếu? |
|---|---|---|---|
| `input_sha256` | `H(JCS(f5_input))`, đúng object `f5_input` của request | Backend tính khi gửi; Python tính lại trên object nhận được, so khớp; response echo giá trị Python tính | Không: `f5_input` không chứa hash nào |
| `request_sha256` | `H(JCS(R′))`, với `R′` = body request **bỏ hẳn hai key** `request_id` và `request_sha256` (xóa key, không đặt `null`). `R′` gồm `input_sha256` và toàn bộ `f5_input` | Backend tính sau khi đã đặt `input_sha256`; Python bỏ hai key khỏi body đã parse, tính lại, so khớp | Không: chính nó và `request_id` bị loại |
| `effective_input_sha256` | `H(JCS(f5_input_eff))`. `precomputed`: `f5_input_eff = f5_input` nên giá trị **bằng** `input_sha256`. `monte_carlo`: `f5_input_eff` = `f5_input` nhận được, chỉ thay `model.pairs[i].p_bps` bằng `p_bps` của `risk_summary.pre_risk.pairs` cùng `(shipment, trip)`; mọi field khác giữ nguyên | Python tính; Backend kiểm lại (precomputed: so với `input_sha256`; monte_carlo: dựng lại từ `f5_input` đã gửi + `pre_risk.pairs` sau khi kiểm `pairs_sha256 = H(JCS(pairs))`) | Không: chỉ có trong response |

* Thứ tự Backend: dựng body không có `request_id`/`request_sha256` → tính và đặt
  `input_sha256` → tính `request_sha256` → thêm `request_id` và `request_sha256`.
* Retry (v1 §7.2): chỉ `request_id` đổi, nên `request_sha256` giữ nguyên. Đổi bất kỳ field nào
  khác (kể cả `time_budget_s`) là request khác, phải tính lại.
* `request_sha256` là hash toàn vẹn của **body HTTP**; nó **không** phải
  `KeHoach.requestFingerprint` (fingerprint yêu cầu lập kế hoạch của Backend, §12).

Ví dụ (rút gọn `f5_input`, `provenance`):

```json
{
  "contract_version": "planning-optimizer-http.v2",
  "input_schema_version": "f5-offline.1",
  "request_id": "11111111-1111-4111-8111-111111111111",
  "plan_id": "22222222-2222-4222-8222-222222222222",
  "idempotency_key": "plan-22222222-attempt-1",
  "input_sha256": "<H(JCS(f5_input))>",
  "request_sha256": "<H(JCS(body bỏ request_id và request_sha256))>",
  "optimization_mode": "green",
  "objective_params": {"delta_vnd": 500000},
  "risk_source": "precomputed",
  "risk": null,
  "time_budget_s": 60,
  "provenance": {"...": "như v1"},
  "f5_input": {"contract_version": "f5-offline.1", "seed": 20261124, "...": "..."}
}
```

## 4. Response schema

HTTP `200` cho mọi kết quả giải có trạng thái (`OPTIMAL`, `INFEASIBLE`, `TIMEOUT`); lỗi dùng
error envelope §9. Field bắt buộc, không thêm field ngoài danh sách:

| Field | Kiểu | Nội dung |
|---|---|---|
| `contract_version` | string | `"planning-optimizer-http.v2"` |
| `input_schema_version` | string | `"f5-offline.1"` |
| `request_id`, `plan_id`, `idempotency_key` | echo | như request |
| `input_sha256`, `request_sha256` | hex64 | Python tính lại (§3.1), phải bằng request |
| `effective_input_sha256` | hex64 | §3.1 |
| `optimization_mode`, `objective_params`, `risk_source` | echo | như request |
| `solve_status` | enum | §4.1 |
| `simulation_status` | enum | §4.1 |
| `pipeline_status` | enum | §4.1 |
| `termination_reason` | enum | `OPTIMALITY_PROVEN` \| `NO_FEASIBLE_SOLUTION` \| `TIME_LIMIT` |
| `failed_stage` | string \| null | tên bước gây `INFEASIBLE`/`TIMEOUT` (`min_cost`, `c_min`, `min_co2e`, `tie_break_min_co2e`, `tie_break_min_cost`); null khi `OPTIMAL` |
| `stages` | array | mỗi bước: `stage`, `role` (`primary`\|`reference`\|`tie_break`), `minimize` (`cost`\|`emissions`), `emission_cap_kgco2e` (int\|null), `cost_cap_vnd` (chuỗi chính xác\|null), `solve_status` (`OPTIMAL`\|`INFEASIBLE`\|`TIMEOUT`), `solver_invoked` (bool), `time_budget_s` (int\|null) |
| `constraints` | object | `payload_emission_cap_kgco2e` (int), `payload_emission_cap_applied` (luôn `false`), `emission_cap_applied_kgco2e` (ε hoặc null), `cost_cap_applied_vnd` (chuỗi chính xác hoặc null), `c_min_vnd` (green: chuỗi chính xác; khác: null) |
| `total_cost_vnd` | string \| null | chi phí kỳ vọng chính xác: `"a"` hoặc `"a/b"` tối giản (định dạng tiền chính xác của v1 §5.4); null nếu không `OPTIMAL` |
| `total_kgco2e` | string \| null | số nguyên kgCO₂e dạng chuỗi; null nếu không `OPTIMAL` |
| `assignments` | array | mỗi lô đúng một dòng: `shipment_id`, `option` (`ROAD`\|`MULTIMODAL`), `trip_id` (null cho ROAD), `assignment_cost_vnd` (chuỗi chính xác, không gồm phí mở chuyến), `co2e_kg` (chuỗi nguyên), `miss_probability` (`p_bps/10000` dạng chuỗi 4 chữ số thập phân, vd `"0.0200"`; null cho ROAD); rỗng nếu không `OPTIMAL` |
| `opened_trips` | array | `{trip_id, cost_vnd}` (chuỗi chính xác), đúng một lần cho mỗi chuyến mở, kể cả `"0"`; rỗng nếu không `OPTIMAL` |
| `risk_summary` | object | §6 |
| `emission_summary` | object \| null | §7; null nếu không `OPTIMAL` |
| `budget` | object | §8 |
| `data_status` | string | `"synthetic"` (worst-of `f5_input` và time model, nếu có) |
| `solver_version` | string | như v1 |
| `diagnostics` | array | `{code, message}` |

Quy tắc đối soát (Python bảo đảm, Backend kiểm lại): `total_cost_vnd = Σ assignment_cost_vnd +
Σ opened_trips.cost_vnd` (chính xác); `total_kgco2e = Σ co2e_kg`; `assignment_cost_vnd` của
MULTIMODAL dùng `p_bps` của `f5_input_eff`; `miss_probability` = `p_bps(f5_input_eff)/10000`;
ε/cap chi phí thỏa đúng như `constraints`; **không** so với `payload_emission_cap_kgco2e`.

### 4.1 Ba trạng thái tách biệt

| Trạng thái | Trả lời câu hỏi | Giá trị |
|---|---|---|
| `solve_status` | Tối ưu hóa có phương án được **chứng minh** tối ưu không? | `OPTIMAL` (mọi bước OPTIMAL có bằng chứng và bất biến thứ tự từ điển đúng) \| `INFEASIBLE` (bước **đầu tiên** vô nghiệm) \| `TIMEOUT` (hết ngân sách: bước không khởi chạy được hoặc dừng với nghiệm chưa chứng minh) |
| `simulation_status` | Hậu kiểm Monte Carlo 10.000 mẫu đã chạy chưa? | `NOT_APPLICABLE` (`precomputed`, luôn như vậy ở giai đoạn đầu) \| `COMPLETED` \| `SKIPPED_BUDGET` (có phương án nhưng hết ngân sách trước hậu kiểm) \| `NOT_RUN` (`monte_carlo` nhưng không có phương án) |
| `pipeline_status` | Toàn request đã hoàn thành tới đâu? | `COMPLETE` = `OPTIMAL` và `simulation_status ∈ {NOT_APPLICABLE, COMPLETED}` \| `PLAN_WITHOUT_POST_EVALUATION` = `OPTIMAL` và `SKIPPED_BUDGET` \| `NO_PLAN` = `INFEASIBLE` hoặc `TIMEOUT` |

* v2 **không** trả `FEASIBLE` ở bất kỳ cấp nào (response hay `stages[]`): nghiệm chưa chứng
  minh ở một bước → `stages[].solve_status = TIMEOUT` và `solve_status = TIMEOUT`.
* Vô nghiệm ở bước sau bước đầu, bước OPTIMAL thiếu bằng chứng tối ưu, hay bất biến thứ tự
  từ điển sai là lỗi nội bộ (`SOLVER_ERROR` trong code) → HTTP `500`, không có body `200`.
* `simulation_status` và `budget.status` **không** đổi `solve_status`.
* Giai đoạn đầu chỉ có hai tổ hợp: (`OPTIMAL`, `NOT_APPLICABLE`, `COMPLETE`) và
  (`INFEASIBLE`|`TIMEOUT`, `NOT_APPLICABLE`, `NO_PLAN`).

## 5. Validation

Thứ tự giữ đúng thứ tự của Python v1 (`app.py`), thêm các bước v2; lỗi đầu tiên quyết định mã
(§9):

1. Thân ≤ giới hạn (`F5_MAX_BODY_BYTES`, mặc định 4 MiB, PROPOSED), JSON hợp lệ → else `400 INVALID_ENVELOPE`.
2. Envelope: đúng tập field; `contract_version`; `input_schema_version`
   (→ `400 UNSUPPORTED_SCHEMA_VERSION`); UUID; `idempotency_key`; `optimization_mode`;
   `objective_params` đúng mode và kiểu; `risk_source`/`risk` nhất quán; `time_budget_s`;
   provenance đủ 7 field và digest hex64 → else `400 INVALID_ENVELOPE`. Provenance có giá trị
   khác BASE đã duyệt → `422 PROVENANCE_NOT_ALLOWED`. `f5_input` phải là object.
3. `request_sha256` khớp §3.1 → else `400 INVALID_ENVELOPE`.
4. Kích thước `model.shipments ≤ 120`, `model.trips ≤ 50` (PROPOSED như v1); `model.locks`
   rỗng/vắng → else `422 UNSUPPORTED_F5_FEATURE`.
5. Gói nghiên cứu đã ghim có sẵn → else `503 OPTIMIZER_UNAVAILABLE` (`retryable=false`).
6. `JCS(f5_input)` được và `input_sha256` khớp → else `400 INVALID_F5_INPUT`.
7. `prepare_problem` (schema, số chính xác, coverage, đối soát chi phí, precheck) → else
   `400 INVALID_F5_INPUT`.
8. `f5_input` trùng byte BASE (`JCS` và digest) → else `422 UNSUPPORTED_F5_FEATURE` (như v1).
9. Chỉ `monte_carlo`: `validate_time_model` và `time_model_sha256` (→ `400 INVALID_TIME_MODEL`);
   time model thuộc registry đã duyệt (→ `422 PROVENANCE_NOT_ALLOWED`; registry rỗng nên giai
   đoạn đầu luôn dừng ở đây); đủ phân phối/mùa/cut-off (→ `422 INSUFFICIENT_DATA`).
10. Còn slot → else `429 OPTIMIZER_BUSY`, `retryable=true`, `Retry-After`.
11. Giải; validator độc lập kiểm R1–R6, ε/cap chi phí đã áp, tổng; lỗi → `500`.

Không suy diễn: thiếu dữ liệu thời gian → `INSUFFICIENT_DATA`; không lấy 0, không lấy mặc định.

## 6. Risk contract

| `risk_source` | Nguồn `p_bps` | Hậu kiểm 10.000 mẫu | Cho phép hiện tại |
|---|---|---|---|
| `precomputed` | `f5_input.model.pairs[].p_bps` nguyên trạng | không (không có time model) | **có**: chỉ BASE synthetic đã khóa |
| `monte_carlo` | 1.000 mẫu trước tối ưu (`estimate_pair_risk` → `apply_pair_risk`) | 10.000 mẫu mới, độc lập (`evaluate_plan`) | **không**: registry time model rỗng (§10) |

* Cách tính `p_bps` giữ nguyên TV1-07F: `p_bps = ceil(10000·late_count/N)` (ước lượng điểm,
  làm tròn lên). Đây là giá trị duy nhất đi vào R4 và phạt kỳ vọng.
* Khoảng Wilson 95% (`p_bps_ci95`) **chỉ để báo cáo**, không dùng cho R4 hay chi phí.
  `late_count = 0` → `p_bps = 0` dù cận trên Wilson > 0; dùng cận trên cho R4 là PENDING_APPROVAL.

`risk_summary`:

| Field | Nội dung |
|---|---|
| `risk_source` | echo |
| `beta_bps` | từ `f5_input.model.beta_bps` |
| `max_assigned_p_bps` | lớn nhất trong các lô sà lan; null nếu không có lô sà lan hoặc không `OPTIMAL` |
| `expected_penalty_vnd` | `Σ n·π·p_bps/10000` của phương án (chuỗi chính xác); null nếu không `OPTIMAL` |
| `pre_risk` | `precomputed`: null. `monte_carlo`: kết quả `mc-risk.v1` của TV1-07F (`n_samples` 1000, `season`, `seed`, `time_model_sha256`, `schedule_sha256`, `pairs_sha256`, `pairs[]` gồm `shipment`, `trip`, `late_count`, `p_point`, `p_bps`, `p_bps_ci95`, `risk_policy`) |
| `post_evaluation` | khi `simulation_status = COMPLETED`: kết quả `evaluate_plan` (10.000 mẫu); ngược lại null |

## 7. Emissions contract

* **Mode A** (theo lô, hệ số do producer phân bổ sẵn): ROAD dùng `shipments[].truck_kgco2e`,
  MULTIMODAL dùng `pairs[].kgco2e`; `E = Σ` hệ số đã chọn; mỗi lô một số hạng, không đếm trùng,
  tuyến tính. Cùng `E` cho ε, tie-break, validator và response.
* **Mode B** (phát thải cố định theo chuyến) **ngoài phạm vi**: `f5-offline.1` không có trường
  cấp chuyến; cần quyết định schema TV1/TV5 và dữ liệu DATA-20A.
* `0` qua được schema là giá trị hợp lệ, dùng nguyên trạng và được liệt kê
  (`zero_truck_kgco2e_shipments`, `zero_pair_kgco2e`). Thiếu/null/âm/số thực/chuỗi/bool bị
  schema từ chối (`400 INVALID_F5_INPUT`), không bao giờ thành 0. Quy tắc "0 sau làm tròn =
  BLOCKED" (DATA-20A) PENDING_APPROVAL.
* `emission_summary`: `unit` (`kgCO2e`), `scope` (Mode A), `road_kgco2e`, `barge_kgco2e`,
  `road_teu`, `barge_teu`, `road_lots`, `barge_lots`, `kgco2e_per_teu` (phân số chính xác hoặc
  null), `zero_truck_kgco2e_shipments`, `zero_pair_kgco2e`, `provenance` (mức payload:
  `data_status`, `model_status`, `reason`), `zero_rule_status`.

## 8. Timeout

* `time_budget_s` (1..60; Backend mặc định 45 theo v1 §7.1; tối đa 60) là **một** ngân sách
  cho cả request, bắt đầu khi nhận request: kiểm tra input + MC trước (nếu có) + mọi bước
  ε-constraint + hậu kiểm (nếu có).
* Mỗi bước MILP nhận số giây nguyên còn lại; < 1 s → không khởi chạy (`solver_invoked=false`,
  `stages[].solve_status = TIMEOUT`). Với `monte_carlo`, trước khi giải giữ dự trữ cho hậu kiểm
  (`t_pre × 10 + 1 s`, PROPOSED như TV1-07F).
* `budget`: `total_s`, `elapsed_s`, `status` (`WITHIN_BUDGET` \| `EXCEEDED`), `exhausted_at`
  (`null` \| `BEFORE_SOLVE` \| `DURING_SOLVE` \| `BEFORE_POST`), `timing_s` (`validation`,
  `pre_monte_carlo`, `solve`, `post_monte_carlo`; bước không chạy = `0`).
* HTTP deadline phía Backend: `time_budget_s × 1000 + 15000 ms` (giữ v1 §7.1). Client timeout
  ≠ `TIMEOUT`: kết quả không rõ, không retry (v1 §7.2).

## 9. Error mapping

| HTTP | `error.code` | Khi nào | Retry |
|---:|---|---|---|
| 400 | `INVALID_ENVELOPE` | body/JSON/field/kiểu/UUID/budget/mode/params/provenance sai cấu trúc; `request_sha256` sai | không |
| 400 | `UNSUPPORTED_SCHEMA_VERSION` | `input_schema_version` khác | không |
| 400 | `INVALID_F5_INPUT` | `input_sha256` sai, JCS lỗi, `f5_input` không qua schema/precheck | không |
| 400 | `INVALID_TIME_MODEL` (**mới**) | `time_model` sai cấu trúc, `time_model_sha256` sai, season không thuộc enum | không |
| 401/403 | `UNAUTHENTICATED` / `FORBIDDEN` | TLS client certificate (như v1 §4.3) | không |
| 422 | `UNSUPPORTED_OBJECTIVE` | mode hợp lệ nhưng bị tắt ở môi trường (giai đoạn đầu: không dùng) | không |
| 422 | `PROVENANCE_NOT_ALLOWED` | provenance khác BASE đã duyệt; time model không thuộc registry đã duyệt | không |
| 422 | `UNSUPPORTED_F5_FEATURE` | `locks` không rỗng, vượt kích thước, `f5_input` khác BASE | không |
| 422 | `INSUFFICIENT_DATA` (**mới**) | MC thiếu phân phối/mùa/cut-off (`InsufficientDataError`) | không |
| 429 | `OPTIMIZER_BUSY` | hết slot trước khi nhận việc; `retryable=true`, `Retry-After` | một lần (v1 §7.2) |
| 500 | `SOLVER_INTERNAL_ERROR` | backend MIP lỗi, kiểm tra sau giải thất bại, `SOLVER_ERROR` nội bộ (§4.1) | không |
| 503 | `OPTIMIZER_UNAVAILABLE` | thiếu gói nghiên cứu đã ghim | không (`retryable=false`) |

Envelope lỗi như v1 §4.3, với `contract_version` v2 và echo thêm `request_sha256` (giá trị
nhận được nếu là hex64, ngược lại null). Trạng thái giải (`INFEASIBLE`, `TIMEOUT`) là `200`,
không phải lỗi. `504`/client timeout xử lý như v1 (không retry).

## 10. Data admission

* `precomputed` (giai đoạn đầu): chấp nhận khi provenance trùng v1 (`synthetic`,
  `APPROVED_RESEARCH_ONLY`, `TV1_BASE_CONTROL_APPROVED_20261124`,
  `USER_TV1_TV2_BASE_RESEARCH_SIGNOFF_20261124`) **và** `f5_input` trùng byte (JCS) BASE CONTROL
  đã ghim. Provenance khác → `422 PROVENANCE_NOT_ALLOWED`; `f5_input` khác → `422
  UNSUPPORTED_F5_FEATURE` (đúng như v1).
* `monte_carlo`: ngoài điều kiện trên, `time_model_sha256` phải thuộc registry time model đã
  duyệt cho scenario. **Registry hiện rỗng** (DATA-19A PARTIAL: thiếu
  `barge_departure_delay_h`, `icd_cutoff_utc` đo thực; ánh xạ mùa PENDING_TV5) → mọi request
  `monte_carlo` bị `422 PROVENANCE_NOT_ALLOWED`. Fixture MC trong test không phải dữ liệu
  được duyệt. Mở registry là quyết định riêng, không thuộc tài liệu này.
* `f5_input_eff` (§3.1) chỉ là dẫn xuất nội bộ của input đã nhận; không mở admission cho
  `f5_input` khác BASE.
* Không mở dataset nghiên cứu chưa phê duyệt; không sửa BASE hoặc evidence lịch sử
  (`evidence/base-control-milp-v1.json`).

## 11. Backward compatibility

* v1 giữ nguyên: endpoint, envelope, `objective_mode = cheapest`, áp R7 theo payload, `FEASIBLE`
  hợp lệ, hành vi busy hiện tại; `solve_plan` trên BASE cho kết quả trùng evidence
  (`RESULT_EQUIVALENT`, `evidence/base-control-regression-tv1-08.json`).
* Khác biệt ngữ nghĩa có chủ đích v1 → v2 trên BASE (evidence
  `evidence/multiobjective-synthetic-v1.json`):

  | Lời gọi | Tổng chi phí (VND) | kgCO₂e |
  |---|---:|---:|
  | v1 `cheapest` (áp R7 = 3.024) | 152.556.800 | 3.000 |
  | v2 `cheapest` (không R7) | 151.915.200 | 3.360 |
  | v2 `balanced`, ε = 3.024 | 152.556.800 | 3.000 |
  | v2 `green`, Δ = 500.000 (ví dụ) | 152.236.000 | 3.180 |

  E nhỏ nhất dưới R1–R6 là 2.730 kg, nên `balanced` với ε < 2.730 → `INFEASIBLE`. Không trộn
  kết quả hai version trong cùng so sánh.
* `f5-offline.1` không đổi; Prisma enum `ObjectiveMode {cheapest, balanced, green}` và `Season`
  đã có; không cần migration cho giai đoạn đầu (§12).
* v2 đổi tên metric (`total_kgco2e` thay `metrics.total_co2e_kg`, `opened_trips` thay
  `opened_trip_costs`): adapter v2 riêng, không sửa adapter v1.

## 12. Mapping Backend

Đối chiếu `prisma/schema.prisma` trên `main`: `KeHoach.totalCostVnd Decimal(18,0)?`,
`KeHoach.totalCo2eKg Decimal(18,3)?`, `KeHoach.outputSnapshot Json?` (jsonb),
`PhanBo.costVnd Decimal(18,0)?`, `PhanBo.co2eKg Decimal(18,3)?`,
`PhanBo.missProbability Decimal(5,4)?`, đều **nullable**. Repository v1 đã có
`decimalFromExactVnd`: trả `null` khi giá trị chính xác không nguyên. Vì vậy chi phí phân số
lưu được **chỉ trong `outputSnapshot`** với cột typed `null`, **không cần migration**.

| v2 | Backend hiện có | Ghi chú |
|---|---|---|
| `optimization_mode` | `KeHoach.objectiveMode` (`ObjectiveMode`) | enum đã có |
| `objective_params.epsilon_kgco2e` | `KeHoach.emissionLimitKg` `Decimal(18,3)?` (giá trị nguyên) | chỉ `balanced`; `cheapest`/`green` → `null`. Không ghi vào/không đọc từ `f5_input.model.emission_cap_kgco2e` |
| `objective_params.delta_vnd` | **không có cột** | lưu trong `inputSnapshot` (JSON); cột riêng = quyết định TV5 |
| `f5_input.model.emission_cap_kgco2e` | v1: lấy từ `emissionLimitKg` | v2 giai đoạn đầu: giá trị BASE (3024) có trong `f5_input` trùng byte; nguồn ngoài BASE PENDING_TV5 |
| `f5_input.seed` | `KeHoach.randomSeed` `BigInt?` | bắt buộc, `0..2147483647`, bằng `f5_input.seed` (đã kiểm ở repository); BASE: `20261124` |
| `f5_input.model.beta_bps` | `KeHoach.riskBeta` `Decimal(5,4)` × 10000 | như v1; BASE: `0.1000` |
| `risk_source`, `risk.season`, `risk.time_model` | không có cột | lưu trong `inputSnapshot`; `ChuyenSaLan.season` là theo chuyến, quy tắc chuyến → mùa PENDING_TV5 |
| `solve_status` | `PlanStatus`: `OPTIMAL→succeeded`, `INFEASIBLE→infeasible`, `TIMEOUT→timed_out`; lỗi HTTP → `failed` | v2 không sinh `feasible` |
| `simulation_status`, `pipeline_status` | không có cột | `outputSnapshot`; hiển thị riêng với `PlanStatus`, không đổi `PlanStatus` |
| `total_cost_vnd` | `KeHoach.totalCostVnd` | như v1 §5.4: ghi cột chỉ khi nguyên và vừa `Decimal(18,0)`; phân số → cột `null`, giá trị chính xác trong `outputSnapshot`; không làm tròn |
| `total_kgco2e` | `KeHoach.totalCo2eKg` | số nguyên, vừa scale 3 |
| `assignments[]` | `PhanBo` (`mode` truck/barge, `bargeTripId`, `costVnd`, `co2eKg`, `missProbability`) | `assignment_cost_vnd` phân số → `costVnd` `null`; `miss_probability` = `p_bps/10000` luôn vừa `Decimal(5,4)` |
| `opened_trips`, `risk_summary`, `emission_summary`, `budget`, `stages`, `constraints` | `KeHoach.outputSnapshot` | không migration |
| `request_sha256`, `effective_input_sha256` | **không có cột** | lưu trong `outputSnapshot`. **Không** ghi vào `KeHoach.requestFingerprint` |
| — | `KeHoach.requestFingerprint` | = `H(JCS(planning-create-request.v1))` do `planning-preparation.ts` tính từ `shipmentIds`, `bargeTripIds`, `objectiveMode`, `riskBeta`, `emissionLimitKg`, `maxCharteredTrips`, `randomSeed`, cửa sổ, `basedOnPlanId`; **chưa gồm** `delta_vnd`, `risk_source`, time model, season (§14 B9) |

## 13. Checklist integration và E2E

**Python (TV1)**

- [ ] Endpoint `POST /internal/v2/f5/solve` tách khỏi v1; test v1 vẫn xanh.
- [ ] Validation theo thứ tự §5, error mapping §9.
- [ ] Hash §3.1: `request_sha256`, `effective_input_sha256`; test retry đổi `request_id` giữ hash.
- [ ] Pipeline một ngân sách tính từ lúc nhận request (§8); ba trạng thái §4.1.
- [ ] Response §4 (tên field, không `FEASIBLE`, `SOLVER_ERROR` → 500) và đối soát nội bộ.
- [ ] Admission §10 (BASE; registry time model rỗng).
- [ ] Test vector BASE: 3 chế độ khớp bảng §11; `balanced` ε = 2.729 → `INFEASIBLE`;
      `TIMEOUT` bằng đồng hồ giả; `monte_carlo` → `422 PROVENANCE_NOT_ALLOWED`; `locks` không
      rỗng → `422`; `objective_params` sai mode → `400`.

**Backend (TV5)**

- [ ] Adapter v2 riêng (types, hash §3.1, validate request/response, retry 429/503 như v1 §7.2).
- [ ] Đối soát theo `constraints` đã áp, không theo `emission_cap_kgco2e` payload.
- [ ] Đối soát `miss_probability`/chi phí theo `p_bps` của `f5_input_eff`.
- [ ] Mapper/repository nhận 3 chế độ; `emissionLimitKg` = ε hoặc null; lưu `delta_vnd`,
      `risk_source` trong `inputSnapshot`; thêm chúng vào fingerprint yêu cầu lập kế hoạch.
- [ ] Lưu `request_sha256`, `effective_input_sha256`, `risk_summary`, `emission_summary`,
      `budget`, `simulation_status`, `pipeline_status` vào `outputSnapshot`.

**E2E gates**

1. Mock conformance (Backend ↔ fixture JSON v2).
2. Python v2 trên BASE: 3 chế độ, `precomputed`, kết quả khớp §11.
3. Interop thật Backend ↔ Python (mở rộng `services/optimizer/tests/test_f5_backend_interop.py`,
   marker `interop`).
4. Persistence: `KeHoach`/`PhanBo`/`outputSnapshot` đúng (gồm cột `null` khi chi phí phân số);
   v1 không hồi quy.
5. `monte_carlo` end-to-end chỉ sau khi có time model được duyệt (ngoài giai đoạn đầu).

## 14. Khác biệt contract ↔ implementation (`IMPLEMENTATION_REQUIRED`)

| # | Bên | Hiện trạng (bằng chứng) | Contract v2 yêu cầu |
|---|---|---|---|
| P1 | Python | `app.py` chỉ có `/internal/v1/f5/solve`, `HTTP_CONTRACT = planning-optimizer-http.v1` | endpoint v2 |
| P2 | Python | `risk_pipeline.plan_with_risk` gọi `solve_plan(objective_mode="cheapest")`: áp R7 payload, chỉ cheapest | MC + `solve_mode` (ngoài giai đoạn đầu) |
| P3 | Python | `solve_mode` bắt đầu đồng hồ khi vào hàm (không tính kiểm tra HTTP); `plan_with_risk` có ngân sách riêng (`total_budget_s`, `solver_budget_s`) | một ngân sách từ lúc nhận request (§8) |
| P4 | Python | `InsufficientDataError` là lớp con `ValueError`; handler v1 bắt `ValueError` → `INVALID_F5_INPUT` | bắt riêng → `422 INSUFFICIENT_DATA`; time model sai → `400 INVALID_TIME_MODEL` |
| P5 | Python | hết slot trả `503 OPTIMIZER_UNAVAILABLE retryable=true` (v1 doc ghi `429 OPTIMIZER_BUSY`) | v2: `429 OPTIMIZER_BUSY` |
| P6 | Python | không có `request_sha256`, `effective_input_sha256` | §3.1 |
| P7 | Python | `solve_mode` trả `status`, `summary.total_co2e_kg`, `plan.opened_trip_costs`, `budget.{validation_s, solver_stages_s, tie_break_s}`; `stages[]` có `FEASIBLE`, `SOLVER_ERROR`, `elapsed_s`, `optimality` | đổi theo §4/§4.1/§8; `stages[].solve_status` chỉ `OPTIMAL`/`INFEASIBLE`/`TIMEOUT`; `SOLVER_ERROR` → 500 |
| P8 | Python | `plan_with_risk(seed=...)` nhận seed riêng | seed = `f5_input.seed` |
| P9 | Python | không có registry time model đã duyệt | §10 (registry rỗng) |
| P10 | Python | `evaluate_plan` chưa test với kết quả `solve_epsilon` | test hậu kiểm 3 chế độ (trước khi mở `monte_carlo`) |
| P11 | Python | chưa có `pipeline_status`, `simulation_status` cho đường `precomputed` | §4.1 |
| P12 | Python | `apply_pair_risk` trả bản sao đã validate (trên BASE `JCS` trùng input) | `f5_input_eff` chỉ khác ở `pairs[].p_bps`; có test khóa điều này |
| B1 | Backend | `f5-http.adapter.ts`: `F5_HTTP_CONTRACT_VERSION = v1`, `objective_mode: 'cheapest'`, `SolveStatus` gồm `FEASIBLE` | adapter v2 |
| B2 | Backend | `f5-http.adapter.ts:759` từ chối khi `totalCo2 > emission_cap_kgco2e` | kiểm theo `constraints` đã áp |
| B3 | Backend | `expectedAssignmentCost` lấy `p_bps` từ `f5_input` gửi đi | `p_bps` của `f5_input_eff` |
| B4 | Backend | `f5-input-mapper.ts:249` từ chối `objectiveMode ≠ cheapest`; cap payload lấy từ `emissionLimitKg` | nhận 3 chế độ; cap payload tách khỏi ε (§12) |
| B5 | Backend | `planning-execution.repository.ts:306` bắt buộc `cheapest`, `emissionLimitKg ≠ null` và `= emission_cap_kgco2e` | quy tắc theo mode (§12) |
| B6 | Backend | không có nơi lưu `delta_vnd`, `risk_source`, time model, season | `inputSnapshot` (không migration) |
| B7 | Backend | validator response v1 đòi `metrics.total_co2e_kg`, `opened_trip_costs` | tên field v2 |
| B8 | Backend | `outputSnapshot` lưu kết quả v1 | thêm field v2 (§12) |
| B9 | Backend | `computePlanningRequestFingerprint` (`planning-preparation.ts:365-385`) không gồm `delta_vnd`, `risk_source`, time model, season | thêm vào fingerprint (version mới của body); nếu không, hai kế hoạch `green` khác Δ bị coi là cùng yêu cầu |
| B10 | Backend | không tính `request_sha256` | §3.1 |

## 15. Chưa quyết định (không thuộc phạm vi freeze)

* PENDING_APPROVAL (nhóm): giá trị Δ/ε; quy tắc 0/N (cận trên Wilson) cho R4; quy tắc số
  0/làm tròn CO₂e; dự trữ hậu kiểm 1 s; phiên bản GLEC.
* PENDING_TV5: cột typed cho `delta_vnd`; nguồn `emission_cap_kgco2e` legacy ngoài BASE; mùa
  theo chuyến; locks (F8); giới hạn kích thước 120/50; version body fingerprint mới (B9).
  (`total_cost_vnd` phân số: dùng nguyên quy tắc v1 §5.4, không làm tròn, không migration.)
* BLOCKED_BY_DATA: time model được duyệt (DATA-19A), hệ số CO₂e có nguồn (DATA-20A), Mode B.
