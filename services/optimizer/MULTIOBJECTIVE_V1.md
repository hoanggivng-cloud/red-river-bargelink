# TV1-08 — Cheapest / Balanced / Green (ε-constraint, offline)

Phạm vi chỉ `services/optimizer`. Offline, research-only. Không đổi HTTP v1 (vẫn chỉ
`cheapest`, `balanced`/`green` → `422 UNSUPPORTED_OBJECTIVE`), không đổi schema
`f5-offline.1`, BASE CONTROL, dữ liệu TV2, Backend hay Monte Carlo.

## Một mô hình, hai cửa vào

| Hàm | Dùng bởi | Mục tiêu | R7 |
|---|---|---|---|
| `milp.solve_plan` | HTTP v1, BASE, F7, Monte Carlo | min C | `E ≤ emission_cap_kgco2e` của payload (không đổi) |
| `milp.solve_epsilon` | chỉ `multiobjective` | min C **hoặc** min E | cap do người gọi truyền (`None` = không áp), thêm cap chi phí tùy chọn |

Cả hai dựng **cùng một** mô hình (`milp._solve`): cùng biến `y_l, x_lj, z_j`, R1–R6 (gồm
R4 `p_lj ≤ β`), cùng hệ số chi phí và CO₂e, cùng validator độc lập. Không có solver thứ
hai, không trọng số, không heuristic. `solve_plan` trên BASE cho kết quả trùng evidence
đã khóa (có test).

## Ký hiệu

```text
C = Σ_l n_l c^R_l y_l + Σ_j F_j z_j + Σ_l Σ_j n_l (c^B_lj + π_l p_lj) x_lj   (VND, chính xác)
E = Σ_l e^R_l y_l + Σ_l Σ_j e_lj x_lj                                         (kgCO2e, nguyên)
```

`e^R_l = shipments[l].truck_kgco2e`, `e_lj = pairs[l,j].kgco2e` (cho cả lô).

## Ba chế độ (`multiobjective.solve_mode`)

Mỗi chế độ là một chuỗi bài toán ε-constraint trên cùng mô hình; bước sau chỉ phá hòa
(lexicographic) để nghiệm không bị trội, không đánh đổi thêm.

```text
cheapest  (1) C* = min C                 s.t. R1–R6
          (2) min E                       s.t. R1–R6, C ≤ C*
green     (1) C_min = min C               s.t. R1–R6
          (2) E* = min E                  s.t. R1–R6, C ≤ C_min + Δ
          (3) min C                       s.t. R1–R6, E ≤ E*, C ≤ C_min + Δ
balanced  (1) C* = min C                  s.t. R1–R6, E ≤ ε
          (2) min E                       s.t. R1–R6, E ≤ ε, C ≤ C*
```

* **Cheapest** không áp R7 (theo đề cương). Đây là giao diện nội bộ riêng; `solve_plan`
  vẫn áp cap của payload.
* **Green**: `C_min` tính lại từ cùng bộ dữ liệu trong cùng lần gọi; `Δ` (VND, int/Fraction
  ≥ 0) do người gọi truyền tường minh. Δ ≥ 0 nên Green chỉ vô nghiệm khi chính R1–R6 vô
  nghiệm.
* **Balanced**: `ε` (kgCO₂e, int ≥ 0) truyền tường minh; `ε` chính là cap R7. `ε` nhỏ hơn
  E nhỏ nhất → `INFEASIBLE` thật, không nới.
* `emission_cap_kgco2e` trong payload **không** được áp ở ba chế độ; kết quả ghi rõ
  `payload_emission_cap_applied: false` và cap nào đã áp.
* **Không có giá trị chính thức** cho Δ, ε hay chính sách balanced: `policy_status =
  PROPOSED`. Evidence dùng Δ = 500.000 VND và ε = cap của BASE (3.024 kg) làm **ví dụ**.

### Trạng thái và ngân sách

* `time_budget_s` (1..60) là **một** ngân sách cho cả lần gọi chế độ, tính từ lúc vào hàm
  (gồm cả kiểm tra input). Mỗi bước chỉ nhận số giây nguyên còn lại (tối đa 60); còn < 1 s
  thì bước đó **không** được khởi chạy (`solver_invoked: false`).
* Chế độ chỉ trả `plan` khi **mọi bước OPTIMAL**; `failed_stage` chỉ bước gây lỗi:

  | `status` | Nghĩa |
  |---|---|
  | `OPTIMAL` | mọi bước chứng minh tối ưu |
  | `INFEASIBLE` | **bước đầu** vô nghiệm: không phương án nào thỏa R1–R6 và cap đã nêu |
  | `TIMEOUT` | hết ngân sách: bước không được chạy, hoặc dừng với nghiệm chưa chứng minh (`FEASIBLE`) |
  | `SOLVER_ERROR` | backend MIP/kiểm tra sau giải lỗi (có `error`), hoặc bước sau vô nghiệm dù bước trước đã cho nghiệm khả thi (mâu thuẫn) |

  Input sai vẫn ném `ValueError` trước khi giải. Lý do fail-closed: nếu `C_min` chưa
  chứng minh tối ưu thì cap `C_min + Δ` sai nghĩa. `OPTIMAL` của một bước còn phải có
  **bằng chứng** (mục "Bằng chứng tối ưu"); thiếu bằng chứng → `SOLVER_ERROR`.
* `budget.status`: `WITHIN_BUDGET` hoặc `EXCEEDED` (kiểm tra sau giải không ngắt được
  giữa chừng). Vượt ngân sách được báo riêng, không hạ hay giấu trạng thái giải.
* Giới hạn 60 s/lần gọi giống `solve_plan`; không đổi giới hạn Backend/HTTP.
* Cap chi phí: vế trái là số nguyên khi nghiệm nguyên nên `floor(cap·10000/d)` là chính
  xác; sau khi giải, validator kiểm lại bằng `Fraction` (`epsilon cost cap exceeded`).

## TV1-08G — đóng kỹ thuật

### Bằng chứng tối ưu (`milp.optimality_evidence`)

`OPTIMAL` không còn dựa vào lời của solver. Mọi mục tiêu đều nguyên tại nghiệm nguyên (VND
quy đổi nguyên hoặc kgCO₂e nguyên), nên sau mỗi lần giải mục tiêu được **dựng lại chính xác**
từ nghiệm và so với `best bound` của SCIP:

* `proven_optimal` ⇔ solver báo `OPTIMAL` **và** bound hữu hạn, không vượt nghiệm quá dung
  sai, **và** `ceil(best_bound − tol) ≥ objective` (không còn số nguyên nào nằm giữa bound và
  nghiệm). Khoảng cách tuyệt đối còn lại có thể < 1 đơn vị quy đổi mà vẫn là chứng minh.
* `tol = max(1e-5, 8·ulp(|objective|))`: dấu phẩy động của mục tiêu quy đổi lớn (tới 2⁴⁰)
  thô hơn 1e-5, nên dung sai tăng theo độ lớn. Tham số SCIP ghi trong evidence:
  `limits/gap = 0`, `limits/absgap = 0`, `numerics/feastol = 1e-9`.
* `solve_plan`/`solve_epsilon` ném `RuntimeError` thay vì trả `OPTIMAL` khi bound không chứng
  minh được; điều đó áp cho cả `solve_plan` (HTTP v1, BASE). Mỗi bước ở `solve_mode` khi đó là
  `SOLVER_ERROR` có `error`, kể cả khi mock/backend khác trả `OPTIMAL` mà thiếu bằng chứng.
* `FEASIBLE` giữ nguyên `FEASIBLE`, không nâng cấp dù bound đã chặt (`bound_closes_gap` chỉ
  để đọc); mode trả `TIMEOUT`, không có `plan`. `INFEASIBLE` là khẳng định của solver (không
  có chứng chỉ riêng); được đối chiếu độc lập bằng oracle trên các ca nhỏ.
* Bằng chứng ở `execution.optimality` của mỗi lần giải (thêm vào, không bỏ trường cũ) và tóm
  tắt ở `stages[].optimality`: `claimed_by_solver`, `proven_optimal`, `bound_closes_gap`,
  `bound_consistent`, `objective`, `best_bound`, `absolute_gap` (đơn vị VND/kgCO₂e), `tolerance_scaled`.

Kiểm tra từ điển (`lexicographic_checks`, chạy khi mọi bước `OPTIMAL`; sai một điều → mode
`SOLVER_ERROR`, `failed_stage = lexicographic_check`, không có `plan`): bước tie-break giữ
**nguyên** giá trị chính (cheapest/balanced: `C` bằng `C*`; green: `E` bằng `E*`), chỉ được cải
thiện giá trị phụ, `ε` đúng ở cả hai bước, `C_min ≤ C ≤ C_min + Δ` ở green.

### Mục tiêu chính và tie-break (`objective`)

Trước đây `plan.objective.minimize` là của **bước cuối** (tie-break: `emissions` với Cheapest).
Nay mỗi bước có `role` (`primary` / `reference` / `tie_break`) và mode có khối `objective`:

| Mode | `primary` | `reference` | `tie_break` |
|---|---|---|---|
| cheapest | min C (không R7) | — | min E s.t. `C ≤ C*` |
| balanced | min C s.t. `E ≤ ε` | — | min E s.t. `C ≤ C*`, `E ≤ ε` |
| green | min E s.t. `C ≤ C_min + Δ` | `c_min`: min C | min C s.t. `E ≤ E*`, `C ≤ C_min + Δ` |

Mỗi mục có `stage`, `minimize`, `unit`, hai cap đã áp, `solve_status`, `value`;
`tie_break_changes_primary: false` được kiểm bằng `lexicographic_checks`.
`plan.objective` = khối này; kết quả solve của bước cuối còn ở `plan.final_stage`. Nghiệm toán
học không đổi; `milp.solve_epsilon(...)["objective"]` vẫn là mô tả **một** lần giải.

### Thời gian

`budget` thêm `validation_s` (kiểm tra payload ban đầu), `solver_stages_s` (tổng các bước) và
`tie_break_s`; mỗi bước thêm `phase_s` = `prepare` (nhận & kiểm tra input, **lặp lại ở mọi
bước**), `model`, `solve`, `post_checks` (cộng lại bằng `elapsed_s`). Chỉ đường offline
`solve_epsilon` ghi thời gian; `solve_plan` không gọi thêm đồng hồ.

Đo local, lần chạy đơn (không phải SLA; chênh lệch giữa các lần chạy tới ~2,5×), 120 lô, mọi
mode `OPTIMAL`/`WITHIN_BUDGET`: cheapest 21,3 s, green 12,3 s, balanced 9,5 s. Bước tie-break
chiếm 51–65% thời gian mode; `prepare` mỗi bước chiếm 0,9–3,1 s (16–49% thời gian bước).
Chưa tối ưu: dùng lại bài toán đã chuẩn bị giữa các bước sẽ giảm khoảng 0,9–2,8 s/mode ở 120
lô nhưng đổi chữ ký `solve_epsilon`, nên để lại làm đề xuất. Không đổi giới hạn Backend/HTTP.

### Evidence tái lập và provenance

* Đường dẫn trong evidence luôn là POSIX tương đối repo (`base_regression.repo_relative_posix`):
  không ổ đĩa, không `\`, không `..`; đường dẫn ngoài repo là lỗi, không phải đường dẫn tuyệt đối.
* `evidence/multiobjective-synthetic-v1.json` và `base-control-regression-tv1-08.json` mang
  khối `provenance` (`evidence_provenance.py`): `dataset_status = SYNTHETIC`; `git.head_commit`
  /`head_tree` (chỉ là **nền** của worktree); `git.working_tree_dirty`, `git.source_dirty`,
  `dirty_sources`; `git.code_commit` — **`null`** khi mã nguồn chưa commit (HEAD không chứa mã
  đó); `source_snapshot_sha256` + hash từng module thuật toán (SHA-256 sau khi đọc CRLF thành
  LF, nên giống nhau trên Windows/Linux); sha256 8 artifact input BASE và evidence BASE khóa;
  phiên bản solver (`ortools …; SCIP …`) và Python.
* Test `test_committed_evidence_is_not_stale` báo lỗi nếu mã nguồn đã đổi mà evidence chưa
  sinh lại. Evidence BASE lịch sử không đổi.

### Oracle độc lập (`tests/oracle_f5.py`, `tests/test_multiobjective_oracle.py`)

Oracle chỉ dùng thư viện chuẩn: liệt kê mọi phương án với luật R2 (sức chở), trọng lượng gộp,
R3/R4, R5 (số chuyến thuê tối đa), R6 (khóa) và `Fraction`; **không** gọi MILP, validator hay
`F5Problem.eligible`. Ví dụ tay 3 lô/1 chuyến (27,3 triệu VND, 200 kgCO₂e; 24,3 triệu nếu bỏ
sức chở) kiểm chính oracle. Instance tổng hợp 10 lô/4 chuyến (2 chuyến thuê, tối đa 1): 21.803
phương án khả thi trong ≤ 184.320 tổ hợp; front 15 điểm. Mỗi luật **thật sự ràng buộc** (tắt
luật trong oracle làm tối ưu rẻ hơn): sức chở 112,22 → 107,82 triệu, R5 → 109,44, R4 → 108,98;
trọng lượng **không bao giờ** ràng buộc sau bước nhận (cần ngân sách ≥ tổng lô đủ điều kiện),
nên luật trọng lượng của oracle được thử riêng trên dữ liệu mà solver sẽ từ chối. So khớp
status, chi phí, CO₂e, phân bổ và cap đã áp cho cheapest, balanced (mọi ε), green (7 Δ),
`solve_plan` với cap R7, Pareto 10 điểm; 5 ca INFEASIBLE (khóa mâu thuẫn, cặp bị R4 loại, cặp
trễ cutoff, vượt sức chở, vượt số chuyến thuê) và hai ca ngân sách trọng lượng (đúng bằng tổng
→ nhận; thiếu 1 kg → cả oracle và `prepare_problem` từ chối).

## Phát thải CO₂e (`emissions.py`)

```text
E = Σ_{lô đi xe} truck_kgco2e_l + Σ_{lô đi sà lan j} kgco2e_lj
```

* Đơn vị kgCO₂e, số nguyên; mỗi lô góp đúng một số hạng (chọn đúng một phương án) → không
  đếm trùng giữa xe/sà lan; tuyến tính trong MILP.
* Đây đúng là E mà R7 và validator dùng. `plan_emissions` tính lại độc lập từ hệ số
  payload (không đọc biến MILP), báo E xe/sà lan, TEU xe/sà lan, kgCO₂e/TEU (phân số chính
  xác) và theo chuyến; `plan_summary` từ chối nếu E của solver khác E tính lại.
  `barge_trips[j].kgco2e` là **tổng** hệ số theo lô của các lô trên chuyến j, không phải phát
  thải đo/mô hình của chuyến sà lan.
* **Giới hạn phạm vi (không ẩn):** `f5-offline.1` chỉ có hệ số theo lô do producer phân bổ
  sẵn. Không có: phát thải cố định theo chuyến sà lan, phát thải nâng hạ tách riêng, hệ
  số phát thải, quãng đường. Vì vậy **chưa** chia phát thải chuyến theo TEU thực chở.
  Mô hình đề xuất (chưa triển khai, cần schema + dữ liệu):

  ```text
  E = Σ_l e^R_l y_l + Σ_j E_j z_j + Σ_l Σ_j e^V_lj x_lj + Σ_l h_l
  phân bổ báo cáo: E_j · t_l / Σ_{k trên j} t_k   (chỉ hậu kiểm, tổng = E_j đúng một lần)
  ```

  Vẫn tuyến tính vì tổng phân bổ của chuyến j bằng `E_j z_j`; chia theo TEU chỉ làm hậu
  kiểm, không đưa vào hàm mục tiêu.
* **MISSING khác 0.** Trong `f5-offline.1` mỗi hệ số là số nguyên ≥ 0 **bắt buộc**: thiếu
  trường, `null`, âm, số thực, chuỗi hay `bool` đều bị kiểm tra schema chuẩn từ chối trước
  khi giải — không bao giờ thành 0. Số 0 qua được schema là giá trị producer cung cấp,
  được dùng nguyên trạng (không từ chối mặc định) và được liệt kê trong `emission_data`
  (`zero_truck_kgco2e_shipments`, `zero_pair_kgco2e`).
* Provenance: schema chỉ có ở mức payload (`data_status`, `model.status`, `model.reason`),
  không có theo từng hệ số → không phân biệt được 0 đo thực với 0 do làm tròn. DATA-20A
  đề xuất "0 sau làm tròn = BLOCKED_BY_DATA"; quy tắc này **PENDING_APPROVAL**, chưa áp.
* Mọi hệ số hiện có là SYNTHETIC (BASE CONTROL, F7 generator). Không có hệ số GLEC/ISO
  14083 nào được tạo hay gán là số thực.

## Đường đánh đổi (`multiobjective.pareto_front`, F11 offline)

* Hai mút: `E_hi` = E của cheapest; `E_lo` = min E không cap chi phí.
* `points` (2..10) mức ε nguyên cách đều từ `E_hi` xuống `E_lo` (gồm hai mút, bỏ trùng);
  mỗi mức chạy balanced.
* `time_budget_s` (1..3600, offline, PROPOSED) là **một** ngân sách cho cả lần quét; mỗi
  lần gọi chế độ nhận phần còn lại (tối đa 60 s). Hết ngân sách → các mức ε còn lại là
  `TIMEOUT`, không khởi chạy solver. `status`: `OPTIMAL` / `PARTIAL` / `NO_POINT_SOLVED` /
  `ANCHOR_NOT_OPTIMAL`, kèm `budget`.
* Mỗi dòng: ε, status, chi phí, CO₂e, TEU/lô xe và sà lan, kgCO₂e/TEU, chuyến mở, phạt
  kỳ vọng, p_bps lớn nhất được gán, cờ `dominated`. Không nội suy, không vẽ biểu đồ.

## Kiểm thử

```sh
# From services/optimizer, Python 3.11 venv:
ruff check . && ruff format --check . && mypy
pip check
pytest -q                                  # gồm test_multiobjective{,_oracle,_closure}.py
pytest -q -m perf                          # đo thời gian (local, không phải SLA)
F5_INTEROP_REQUIRED=1 pytest -q -m interop # Backend F5HttpAdapter thật, cần Node + apps/backend
python scripts/run_multiobjective_synthetic.py   # evidence/multiobjective-synthetic-v1.json
python scripts/check_base_regression.py          # evidence/base-control-regression-tv1-08.json
```

### BASE regression (`base_regression.py`)

Evidence lịch sử `base-control-milp-v1.json` **không đổi** (sha256 được ghim; bản bị sửa thì
từ chối so sánh). Bằng chứng riêng `base-control-regression-tv1-08.json` báo tách biệt:

* `INPUT_EQUIVALENT`: hash 8 artifact BASE trùng bản ghi.
* `RESULT_EQUIVALENT`: sha256 phần tất định của kết quả (status, phân bổ, chuyến mở, metrics,
  validator, objective scale/scaled) trùng evidence.
* `IMPLEMENTATION_HASH_CHANGED`: `f5_input.py` (đổi từ TV1-06J, commit `becbfce`),
  `milp.py`, `validator.py` (TV1-08) khác hash lịch sử. Hash lịch sử không được cập nhật.
* `base_evidence.path` là POSIX tương đối repo (`services/optimizer/evidence/…`) trên cả
  Windows và Linux.

`tests/test_multiobjective.py`: oracle **liệt kê toàn bộ** 3⁹ = 19.683 phương án của BASE và
4 biến thể test (sức chở 12 TEU, β thấp, có khóa, hệ số CO₂e bằng 0) bằng mã riêng (điều kiện R3/R4, sức chở,
chuyến thuê, khóa, `Fraction`), không dùng solver, `F5Problem.eligible` hay validator.
So khớp status, chi phí, CO₂e và phân bổ (phải thuộc tập phương án tối ưu của oracle) cho
cả ba chế độ, nhiều Δ (gồm đúng biên), nhiều ε (gồm ε = E_min − 1 → INFEASIBLE) và Pareto.
Thêm: `solve_plan` BASE trùng evidence khóa, R4 không bị bỏ qua, khóa mâu thuẫn →
INFEASIBLE, tham số tường minh, hệ số 0 được dùng và liệt kê, hệ số thiếu/sai bị từ chối,
CO₂e đếm đúng một lần, cap chi phí lệch 1/10.000 VND, validator kiểm cap đã áp. Ngân sách:
đồng hồ giả + solver giả/thật (phân bổ giây, không khởi chạy khi < 1 s, đồng hồ tính từ
lúc vào hàm, INFEASIBLE/TIMEOUT/SOLVER_ERROR, EXCEEDED, Pareto chung một ngân sách).

## Chưa làm / chờ quyết định

* PENDING_APPROVAL (nhóm): giá trị/chính sách Δ, ε cho balanced; cheapest bỏ R7 của payload.
* Đề xuất (chưa làm): dùng lại bài toán đã chuẩn bị giữa các bước để bớt khoảng 0,9–2,8 s/mode
  ở 120 lô.
* `INFEASIBLE` chỉ có chứng chỉ của solver; đối chiếu bằng oracle ở ca nhỏ, không có chứng
  chỉ độc lập cho instance lớn.
* PENDING_TV5: contract v2 cho `balanced`/`green` (tham số Δ/ε, output stages/summary, lưu
  `KeHoach`), ngân sách nhiều bước trong 60 s.
* PENDING_APPROVAL: quy tắc số 0 / làm tròn (DATA-20A đề xuất); trần Pareto 3600 s.
* BLOCKED_BY_DATA (TV2): hệ số CO₂e có nguồn; phát thải theo chuyến và nâng hạ.
* Mode B (phát thải cố định theo chuyến) **không** triển khai: cần dữ liệu và quyết định
  schema F5/Backend (TV1/TV5).
