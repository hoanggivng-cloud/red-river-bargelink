# TV1-07 — Monte Carlo risk v1 (offline, research-only)

Phạm vi chỉ `services/optimizer`. Không HTTP, DB, Backend, dataset TV2 hay BASE.
Không có phân phối nào được tạo trong code: mọi phân phối do người gọi cấp, kèm
`status` và `source_ref`; thiếu dữ liệu → `InsufficientDataError` (không bao giờ p = 0).
Fixture trong `tests/fixtures/mc/` là **SYNTHETIC**, tự soạn cho test, không nằm trong
danh mục dataset đã duyệt.

## Pipeline

```text
F5 input (schedule, cut-off) + mc-time-model.v1 + season + seed (0..2147483647)
  1. estimate_pair_risk   1.000 mẫu  -> p_bps cho MỌI cặp lô x chuyến
  2. apply_pair_risk      kiểm tra rủi ro còn khớp đầu vào, rồi trả bản sao F5 input
                          chỉ đổi pairs[].p_bps
  3. milp.solve_plan      MỘT F5 core duy nhất (R1–R7, validator độc lập)
  4. evaluate_plan        10.000 mẫu MỚI, độc lập -> xác suất trễ, chi phí kỳ vọng, P95
```

`risk_pipeline.plan_with_risk` chỉ nối 4 bước, đo thời gian và kiểm soát ngân sách tổng
(mục "Ngân sách thời gian"). Không có solver thứ hai.

### Chống dùng rủi ro cũ (`apply_pair_risk`)

```python
apply_pair_risk(payload, risk, *, time_model, season,
                icd_loading_checks=None, allow_synthetic=False)
```

Hàm dựng lại ngữ cảnh MC từ đúng đầu vào sẽ gửi F5 và từ chối (`ValueError`) nếu:

* `scenario_id` khác;
* `season` khác (`stale risk: season differs`);
* hash JCS của time model khác (`stale risk: time model differs`);
* `schedule_sha256` khác — dấu vân tay gồm `ready_at`, `cutoff_at`, `park`, `terminal` của
  lô; `icd`, `terminal`, `departure_at` của chuyến; nguồn và giá trị cut-off ICD
  (`stale risk: schedule, cut-offs or ICD evidence differ`);
* các dòng rủi ro bị sửa sau khi tính (`pairs_sha256`), trùng, thiếu cặp hoặc p_bps ngoài
  0..10000.

Chi phí, β, penalty và p_bps cũ trong payload KHÔNG nằm trong dấu vân tay: đổi chúng không
làm rủi ro cũ đi (p_bps luôn bị thay). `allow_synthetic` không bao giờ được hàm tự bật.

### Kiểm tra `icd_loading_checks`

Danh sách các object; `shipment_id`/`trip_id` là chuỗi; mỗi cặp tối đa một dòng (trùng →
lỗi, không "dòng sau thắng"); cặp không có trong `pairs` → lỗi; `icd_cutoff_utc` phải là
chuỗi UTC. Thiếu khóa `icd_cutoff_utc` của một cặp → `InsufficientDataError`
(`icd_loading_checks/<lô>/<chuyến>.icd_cutoff_utc`), không dùng giá trị mặc định.

## Mô hình trễ

Đơn vị vào: giờ (time model) và timestamp UTC ISO-8601 (F5 input). Bên trong: **giây
float64** — timestamp lấy nguyên giá trị kể cả phần lẻ giây (không cắt về giây nguyên),
draw giờ nhân 3600. So sánh là `>` nghiêm ngặt, nên **bằng nhau tại biên = không trễ**
(với các giá trị biểu diễn chính xác được trong float64; có test cho biên bằng nhau, biên
1 giây và biên lẻ giây).

```text
trễ chuyến   ready + road_transit[park] + icd_processing[icd]  >  icd_cutoff(l, j)
trễ tàu      departure_j + barge_departure_delay + barge_transit + terminal_wait
             >  cutoff_l
late         = trễ chuyến  HOẶC  trễ tàu
```

* `icd_cutoff(l, j)` lấy từ `icd_loading_checks[].icd_cutoff_utc` (cùng sidecar F5 đã dùng);
  không có sidecar thì dùng `departure_at`.
* `arrival_at` của F5 input chỉ phục vụ R3 của F5; MC dùng phân phối `barge_transit_h`.
* Draw của chuyến (delay, transit, wait) dùng chung cho mọi lô cùng chuyến trong một mẫu;
  draw của lô (road, ICD) độc lập theo lô. Các lô cùng chuyến vì vậy cùng trễ khi chuyến trễ.
* Mỗi thực thể có stream riêng `PCG64(SeedSequence(seed, spawn_key=(phase, component,
  hash(id))))`: kết quả không phụ thuộc thứ tự danh sách; PRE (1) và POST (2) không bao
  giờ dùng chung stream → hai bộ mẫu độc lập.
* Mỗi dòng rủi ro báo ba đại lượng tách biệt (`risk_policy` trong kết quả):
  * `p_point` = `late_count/N` (phân số chính xác, ước lượng điểm);
  * `p_bps = ceil(late_count x 10000 / N)` — **đầu vào R4 hiện hành** (ước lượng điểm làm
    tròn lên, không đánh giá thấp do làm tròn);
  * `p_bps_ci95` — khoảng Wilson 95 % theo bps, **chỉ để thông tin, R4 không dùng**.
  Với N = 1.000, sai số chuẩn tại p = 8 % là khoảng 0,9 điểm %: quyết định R4 gần β chịu
  nhiễu mẫu — hệ quả của chỉ tiêu 1.000 mẫu.
* **0/1000 trễ → p_bps = 0** (cận trên Wilson ≈ 39 bps). Ở β = 0 cặp đó vẫn qua R4 (có
  test ghi nhận hành vi hiện tại). Dùng cận trên Wilson hoặc quy tắc khác cho R4 là thay
  đổi công thức R4 → **PENDING_APPROVAL**, chưa triển khai.

### Chính sách bảo thủ / giới hạn (không ẩn)

1. Lô lỡ chuyến sà lan bị tính là trễ; không mô hình hóa việc đi chuyến sau.
2. Lô ROAD không có rủi ro mô hình hóa (giống hàm mục tiêu F5, penalty chỉ ở nhánh sà lan).
3. Không có tương quan giữa các thành phần ngoài `season` và draw dùng chung theo chuyến.
4. `barge_departure_delay_h` ≥ 0: khởi hành sớm không được mô hình hóa.
5. Họ phân phối: `constant`, `uniform`, `triangular`, `lognormal` (median, sigma, shift),
   `empirical` (bootstrap, tối thiểu 30 mẫu — ngưỡng **ĐỀ XUẤT**, chưa duyệt).

## Chi phí kỳ vọng và P95 (sau tối ưu)

Chi phí thực hiện của mẫu s = `base + Σ_lô sà lan n_l · π_l · 1[trễ_l,s]` (VND; n_l là số
container, π_l là VND/container) với `base` = cước ROAD + cước sà lan + phí mở chuyến.
`expected_cost = base + Σ n_l π_l · late_l / N` (Fraction chính xác, đúng tuyến tính).
P95 = giá trị mẫu nhỏ nhất x có F(x) ≥ 0,95 (chỉ số `ceil(0,95 N) − 1`, số nguyên).

**P95 không nhất thiết ≥ kỳ vọng.** Khi P(có lô trễ) < 5 %, P95 = `base` trong khi kỳ vọng
= `base` + phạt kỳ vọng. Bất biến đúng: `base ≤ P95 ≤ max` và `base ≤ kỳ vọng ≤ max`.

`f5_objective_cost_vnd` (F5 dùng p_bps trước tối ưu) và `expected_cost_vnd` (mẫu mới) được
báo cạnh nhau; chênh lệch là nhiễu lấy mẫu + xấp xỉ 1.000 mẫu.

`evaluate_plan` đối chiếu từng hệ số của kết quả F5 với payload (chi phí từng lô, chuyến mở,
tổng); kết quả của payload khác (p_bps khác) bị từ chối. Trạng thái không phải
OPTIMAL/FEASIBLE → không đánh giá.

## Hợp đồng đầu vào mới `mc-time-model.v1` (TV1, nội bộ)

Không đổi F5 input, HTTP contract hay schema TV2. Thành phần theo mùa
(`seasons.<mùa>.<thành phần>.<khóa>`, khóa `"*"` là wildcard TƯỜNG MINH trong dữ liệu):

| Thành phần | Khóa | Ý nghĩa |
|---|---|---|
| `road_transit_h` | park | Từ KCN đến cổng ICD, gồm kẹt xe/xếp hàng ngoài cổng |
| `icd_processing_h` | icd | Từ vào cổng ICD đến nhận hàng xong |
| `barge_departure_delay_h` | trip hoặc `*` | Giờ khởi hành thực − lịch (≥ 0) |
| `barge_transit_h` | trip hoặc `*` | Thời gian chạy thực ICD → cảng |
| `terminal_wait_h` | terminal | Chờ + dỡ tại cảng đến khi kịp cut-off tàu |

Mỗi phân phối bắt buộc `status` (`real`/`estimated`/`synthetic`), `source_ref`, và `reason`
nếu `synthetic`. `data_status` của model = trạng thái kém nhất. `allow_synthetic=True` phải
được truyền tường minh (giống F5 core). Hash JCS của model được ghi vào kết quả.

**Mùa:** nhãn hợp lệ đúng bằng enum Prisma `Season`: `dry`, `wet`, `all_year`. Không ánh xạ
bí danh (`flood`, `monsoon`, `Dry`… bị từ chối) cả ở tham số `season` lẫn khóa
`seasons.<mùa>` của model. Nhãn hợp lệ nhưng model không có → `InsufficientDataError`.
MC hiện dùng MỘT mùa cho cả kế hoạch; Prisma có `ChuyenSaLan.season` theo chuyến — chính
sách mùa theo chuyến và quy tắc ngày → mùa **PENDING_TV5_APPROVAL**.

**Seed:** int 0..2147483647 (miền của Backend contract v1); ngoài miền → `ValueError`.

## Dữ liệu cần TV2 cung cấp (chỉ là yêu cầu; không sửa pipeline/dataset TV2)

| # | Dữ liệu | Trường / khóa | Đơn vị | Theo mùa | Ghi chú nguồn |
|---|---|---|---|---|---|
| 1 | Thời gian vận chuyển đường bộ KCN → ICD | `road_transit_h[park]`, `park` trùng `industrial_parks` | giờ | có | Định nghĩa mốc đầu/cuối; không suy từ km/tốc độ |
| 2 | Thời gian xử lý tại ICD | `icd_processing_h[icd]` | giờ | có | Từ vào cổng đến nhận xong, tách khỏi chờ trước cổng |
| 3 | Độ trễ khởi hành sà lan | `barge_departure_delay_h[trip\|*]` | giờ, ≥ 0 | có | Thực tế − lịch |
| 4 | Thời gian chạy sà lan | `barge_transit_h[trip\|*]` | giờ | có | Mùa lũ khác mùa khô; OCR EIR (TV3) có thể cấp mẫu thực |
| 5 | Thời gian chờ/dỡ tại cảng | `terminal_wait_h[terminal]` | giờ | có | Ghi năm của số liệu (vd số 2023) |
| 6 | Tham số phân phối | `family` + tham số (`low_h/high_h`, `low_h/mode_h/high_h`, `median_h/sigma/shift_h`, `value_h`) hoặc `samples_h` thô ≥ 30 | giờ | có | Ghi phương pháp fit, cỡ mẫu n, khoảng thời gian quan sát |
| 7 | Lịch chuyến | `trips[].id/departure_at/arrival_at/capacity_teu/icd/terminal` | UTC ISO-8601 | — | Đã có trong F5 input; cần nguồn lịch hiện hành |
| 8 | Cut-off ICD | `icd_loading_checks[].icd_cutoff_utc` theo từng cặp | UTC | — | Quy tắc đóng cổng ICD trước ETD |
| 9 | Cut-off tàu/cảng | `shipments[].cutoff_at` | UTC | — | Đã có trong F5 input |
| 10 | Mùa | Danh mục mùa + ranh giới ngày (quy tắc ngày → mùa); `season` truyền tường minh vào MC | nhãn | — | D-decisions "ranh giới mùa" còn chờ TV2 |
| 11 | Nguồn và nhãn | `status`, `source_ref` (→ `data/source_registry.csv`), `reason` nếu synthetic | — | — | Mỗi phân phối một dòng; không gán p = 0 khi thiếu |

## Ngân sách thời gian (`plan_with_risk`)

Kiểm soát offline trên thời gian đo thực, **không phải SLA**.

* `total_budget_s` (int 1..60, mặc định 60) bao trùm MC trước + F5 + MC sau;
  `solver_budget_s` (int 1..60, mặc định 45) là trần cho F5.
* Sau MC trước, F5 nhận `min(solver_budget_s, floor(total − t_pre − dự_trữ_post))` giây;
  `dự_trữ_post = t_pre x post_samples/pre_samples + 1 s` (biên 1 s là **ĐỀ XUẤT**).
* `budget.status`:
  * `WITHIN_BUDGET` — tổng đo được ≤ ngân sách;
  * `EXHAUSTED_BEFORE_SOLVE` — còn < 1 s cho F5, F5 KHÔNG được gọi (`f5_result = null`);
  * `EXHAUSTED_BEFORE_POST` — hết ngân sách sau F5, bỏ MC sau (`post_evaluation = null`);
  * `EXCEEDED` — đã chạy hết nhưng tổng > ngân sách (F5/MC không ngắt giữa chừng được).
* `timing_s` báo riêng `pre_monte_carlo`, `f5_solve`, `post_monte_carlo`, `total`.

## Kiểm thử

```sh
# From services/optimizer, Python 3.11 venv:
ruff check . && ruff format --check . && mypy
pytest -q                       # 368 tests (bỏ interop và perf)
pytest -q -m perf               # 4 test đo thời gian thực (tùy máy)
F5_INTEROP_REQUIRED=1 pytest -q -m interop
python scripts/run_mc_synthetic.py   # evidence/mc-synthetic-v1.json
```

mypy kiểm tra cả `simulation.py` và `risk_pipeline.py`.

* `tests/test_simulation.py` — validation, oracle giải tích, biên bằng-nhau/1 giây, đơn vị
  giờ↔giây, tái lập, bất biến thứ tự, độc lập PRE/POST, thiếu dữ liệu, P95/làm tròn.
  Thêm: rủi ro cũ (lịch, cut-off, ICD, mùa, time model, dòng bị sửa), `icd_loading_checks`
  trùng/sai/thiếu, mùa theo enum Prisma, miền seed, lẻ giây, chính sách 0/1000.
* `tests/test_risk_pipeline.py` — tích hợp F5 thật (SCIP), R4 biên inclusive, truyền p_bps/đơn vị,
  BASE không đổi, HTTP vẫn chỉ nhận BASE, ngân sách (đồng hồ giả, tất định), 0/1000 ở β = 0.
  Không còn import từ `test_f5_http`. Đo thời gian thực 10/60/120 lô và MC 120 lô x 50 chuyến
  gắn marker `perf` (không chạy mặc định, tránh flaky trên CI).
* Kiểm tra đột biến thủ công (hours→minutes, `>=`, floor, chung stream, bỏ nhánh trễ chuyến):
  cả 5 đều làm test fail.

## Chưa làm / chờ quyết định

* Chưa có phân phối thật (chờ TV2/TV3); mọi số trong repo là SYNTHETIC.
* Chưa mở HTTP: service chỉ nhận BASE hash-pinned; p_bps MC làm đổi hash nên bị từ chối (có test).
* Cách Backend truyền `time_distributions` (draft `optimizer-contract.md`) chưa được TV1 + TV5 chốt.
* PENDING_TV5_APPROVAL: contract v2 cho MC, mùa theo chuyến, ánh xạ lỗi
  (`InsufficientDataError` hiện là lớp con `ValueError`), timeout/ngân sách, lưu kết quả.
* PENDING_APPROVAL: R4 dùng ước lượng điểm hay cận trên CI khi 0/N; biên dự trữ post 1 s.
* Hiệu chỉnh chính sách: lỡ chuyến = trễ; ROAD không có rủi ro; ngưỡng bootstrap 30 mẫu.
* Chưa đo trên máy đích/CI; thời gian trong README/evidence là đo cục bộ.
