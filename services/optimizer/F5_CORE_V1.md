# TV1-W3 — F5 MILP Core v1

Phạm vi chỉ `services/optimizer`: core thực thi MILP, kiểm nghiệm, runner nghiên cứu;
không HTTP solve endpoint, DB, Backend tests hoặc sửa dataset. Research-only,
không xác nhận lịch/cước/dữ liệu vận hành. D1–D14 giữ nguyên owner và trạng thái.

## Căn cứ và API nội bộ Python

- `docs/model/milp-spec.md`: objective và R1–R7 (tài liệu còn DRAFT).
- `docs/api/optimizer-contract-decisions.md`: D5 mixed-size, D6 nullable caps, D12
  capacity, D13 seed/time và D14 penalty chưa được tự động coi là đồng thuận chung.
- `data/research/data-contract-v1-2026-11-24/f5-input.schema.json` và `report.md`:
  strict offline schema, Cartesian pairs, per-container costs, whole-lot emissions,
  ROAD/gross/ICD external prechecks. Packaged schema là bản sao byte-identical,
  được kiểm bởi test, không thay schema TV2.
- `data/research/research-dataset-v1-2026-11-24/runs/base-control-approved-v1-2026-11-24/`:
  approval riêng `TV1_BASE_CONTROL_APPROVED_20261124`, `APPROVED_RESEARCH_ONLY`;
  không lấy status BLOCKED của scenario BASE REVIEW.

```python
result = solve_plan(
    f5_input,
    external_checks=external_checks,
    icd_loading_checks=icd_loading_checks,
    allow_synthetic=True,
    objective_mode="cheapest",
    time_budget_s=45,
)
```

Core validate dữ liệu tường minh nhưng không phải service cấp approval. Caller phải
xác minh nguồn; `allow_synthetic` là opt-in, không phải bằng chứng phê duyệt. Runner
`research_base.py` pin manifest SHA-256 độc lập, kiểm bytes của decision/input/
wrapper/preparation/validation/verification/run manifest; kiểm approved scope và
payload khớp nhau trước solve. Runner không tái chạy toàn bộ pipeline logistics TV2.
Evidence timestamp `milp_executed=false` trong TV2 là sự kiện lịch sử, giữ nguyên;
bằng chứng solve mới ghi trong thư mục Optimizer.

## Mô hình thực thi

Với mỗi shipment l: `n_l=n20+n40`, `t_l=n20+2*n40`. Biến binary `y_l` chọn ROAD,
`x_lj` chọn chuyến j, `z_j` mở chuyến. Chỉ nhận lô homogeneous; mixed-size bị từ
chối thay vì chia lô hoặc áp hệ số bình quân chưa được duyệt.

```text
min sum_l n_l*cR_l*y_l
  + sum_j F_j*z_j
  + sum_lj n_l*(cB_lj + penalty_l*p_bps_lj/10000)*x_lj
```

| Quy tắc | Cách thực thi |
|---|---|
| R1 | `y_l + sum_j x_lj = 1`, nguyên lô |
| R2 | `sum_l t_l*x_lj <= capacity_teu_j*z_j`; `x_lj <= z_j`; `z_j <= sum_l x_lj` không mở chuyến rỗng |
| R3 | Loại pair sai terminal/ICD, `ready+drayage > departure`, hoặc `arrival+terminal_buffer > cutoff`; equality được phép |
| R4 | Loại `p_bps > beta_bps`; equality được phép |
| R5 | Tổng `z_j` của chartered trips không vượt K |
| R6 | Lock option `ROAD` hoặc trip external ID; lock xung đột/ineligible tạo INFEASIBLE, unknown IDs là input error |
| R7 | Tổng whole-lot emissions ROAD/pair không vượt cap integer kg |
| Cost | Cost components reconcile chính xác tới hệ số; fixed cost đúng một lần cho mỗi selected trip, kể cả zero |

Không suy mùa từ ngày: `capacity_teu` là effective capacity được producer cấp.
Không ép Q chẵn; giới hạn số 40FT `<=floor(Q/2)` đã được suy ra từ TEU và được
validator đối soát, không phải phê duyệt bay/stowage. K/cap phải có integer theo
offline schema; không áp nullable/default từ D6 đang pending. Không thay objective
để phá tie: nhiều nghiệm tối ưu tương đương có thể khác trip trên platform/version khác.

ROAD deadline, gross và ICD cutoff không nằm trong `f5_input`. Core yêu cầu sidecar
evidence; không nhét field mới vào schema. ROAD dùng `ready + planned_elapsed_h <=
cutoff` (all-in elapsed), ICD kiểm các timestamps acceptance/cutoff/loading/departure
và coverage từng pair. Thiếu evidence hoặc precheck fail thì reject trước solve,
không biến thành solver INFEASIBLE.

Gross dùng `kg_per_lot` và `available_container_gross_kg`, không dùng DWT thay thế.
Giữ guard bảo thủ của producer: tổng mọi lô eligible của mỗi trip không vượt budget.
MILP thêm row tổng gross selected <= budget*z, nhưng row này redundant sau admission;
không mở rộng miền nhận input bằng cách bỏ precheck để solver chọn subset nhẹ hơn.
Không chứng minh stowage/lashing, draft/tide, permit, axle weight hoặc VGM thực tế.

## Solver và số học

- Backend solver: OR-Tools **9.15.6755**, `pywraplp` SCIP **10.0.0**, SoPlex **8.0.0**
  trong wheel đã chạy. Pin OR-Tools; không dùng PuLP fallback, không CP-SAT hoặc mock.
- Dependency mới: `jsonschema==4.26.0`; schema đóng gói trong wheel. Dependencies
  khác giữ nguyên, `pip check` PASS trong venv test. Python thực chạy **3.11.16**.
- Money nhập integer, `Fraction` cho penalty/10000. Nhân 10000 chính xác rồi chia
  GCD toàn bộ hệ số để tạo integer objective; không qua float khi tái dựng tiền.
  Output money là integer/rational string; probability là decimal string từ bps.
- MIP library dùng double nội bộ: giới hạn tổng hệ số objective đã scale <=2^40;
  TEU/emission/gross sums cũng bị giới hạn. JSON integer ngoài safe range, floats,
  unsupported precision bị reject. Đây là giới hạn kỹ thuật core, không phải
  business rounding policy. Không cam kết hỗ trợ toàn miền integer vô hạn của schema.
- Một thread, seed explicit, relative/absolute gap=0, feasibility tolerance 1e-9.
  Sau solve kiểm integral incumbent, `VerifySolution`, đối soát độc lập bằng
  integer/Fraction R1–R7, loads và totals. Không round solver objective để lưu tiền;
  numerical objective phải khớp exact reconstruction. Tolerance chỉ dùng kiểm
  numeric output của MIP engine, không thay feasibility checks exact hoặc giá tiền.
- Solver statuses OPTIMAL/FEASIBLE/INFEASIBLE được giữ; NOT_SOLVED trả TIMEOUT
  không assignment, status abnormal/unbounded/model error ném lỗi. FEASIBLE chỉ
  trả incumbent đầy đủ đã validate, không gọi nó tối ưu. Đây là output core riêng,
  chưa phải envelope `planning-optimizer-http.v1`.
- Budget mặc định45/max60 giây, giảm solver budget theo thời gian preparation/model
  đã dùng; budget hết trước Solve không gọi solver. Không phải hard realtime toàn
  process; validation/postcheck overhead có thể vượt budget. Chưa benchmark120 lô.

## Bằng chứng chạy BASE thật

`evidence/base-control-milp-v1.json` ghi output thật, version, timestamp, source hashes,
implementation hashes, seed, elapsed, scaled objective/best bound và assignments.

| Hạng mục | Kết quả |
|---|---|
| Input | 16 lô, 25 containers, 38 TEU, 2 trips |
| Status | OPTIMAL (SCIP status code0) |
| Objective expected cost | **152556800 VND** |
| Total CO₂e | **3000 kg**, cap3024 |
| Assignment | 7 lô MULTIMODAL, 9 lô ROAD |
| SYN_J1 | 11/48 TEU; 178000/1000000 kg gross |
| SYN_J2 | 4/48 TEU; 52000/1000000 kg gross |
| Fixed costs | 0 cho mỗi selected trip, đúng BASE slot-purchase assumptions |
| Constraint validation | 0 violations |
| Scaled primal / dual bound | 381392 / 381392; 1 branch-and-bound node |
| Local elapsed | Khoảng0.030s cho preparation/model/solve/postcheck; không phải SLA |

Không hardcode assignments vào solver. Test BASE tính minimum độc lập bằng exhaustive
enumeration của các options thỏa time/risk/capacity/charter/emission rồi đối chiếu
objective thật. Gross admission bảo thủ và lock trống của BASE đã kiểm trước đó.
Tiền/phát thải này là kết quả trên coefficients synthetic được duyệt nghiên cứu,
không là báo giá hay kết quả giảm phát thải vận hành.

## Kiểm thử và tái lập

```sh
# From services/optimizer, in an isolated Python 3.11 venv:
python -m pip install -e '.[dev]'
ruff check .
ruff format --check .
pytest -q
python -m bargelink_optimizer.research_base --repo-root ../..
pip check
git diff --check
```

39 tests PASS (gồm existing health/units): BASE thực/exhaustive optimum; bài tính
tay3 lô một chuyến (2*2+10+5=19); rational penalty; chênh1/10000VND; capacity lẻ;
time/risk/emission/gross equality; charter/locks; vô nghiệm; all-road/zero cost;
mixed-size, missing/duplicate/mismatched input và lineage; approval artifact tamper;
seed bounds; input immutability và output tampering. Test budget exhaustion điều
khiển clock trước solver, không giả lập thành công solver; chưa đo timeout với
incumbent trên bài toán lớn. Có upstream deprecation warnings từ SWIG/Starlette,
không bỏ qua/skips tests.

READY cho PR core nghiên cứu hẹp. Các bước còn lại: HTTP DTO/serializer/errors/JCS,
service interoperability/mTLS; benchmark và stress timeout; nguồn operational,
domain bindings/season và MC/emissions implementation nếu cần tính coefficients
mới. Core không tự fill các phần còn thiếu, không bật production worker.
