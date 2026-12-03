# FINAL ROLE COMPLETION AUDIT — TV1 & TV2 (RED RIVER BARGELINK)

**Ngày kiểm toán:** 04/12/2026  
**Vai trò được kiểm toán:**
- **TV1** — Technical Lead / Optimization Engineer
- **TV2** — Logistics Data Engineer

**Phạm vi & Nguyên tắc:** Kiểm toán chỉ đọc (read-only) trên toàn bộ repository `E:\DATTSM` (nhánh `test/optimizer-f5-base-audit` và worktree `.cache/worktrees/f5-offline`). Không sửa code/dữ liệu/notebook, không chạy lại benchmark 480 trường hợp, không tự đánh dấu `PASS` khi thiếu bằng chứng.

---

## 1. Executive Summary

- **Về mặt nghiên cứu và thuật toán lõi (Offline / Synthetic):** Cả **TV1** và **TV2** đã đạt mức độ hoàn thành rất cao, có đầy đủ bằng chứng định lượng, mã băm SHA-256, kiểm thử độc lập và sổ cái nguồn gốc minh bạch.
  - **TV2** đã hoàn tất 14 gói nghiên cứu dữ liệu trong `data/research/`, phục hồi 100% nguyên bản byte cho 56 file gốc (`provenance-recovery-v1-2026-11-24`), hoàn thiện Data Contract `f5-offline.1` (53 trường F5), xuất bộ dữ liệu nghiên cứu được phê duyệt `TV1_BASE_CONTROL_APPROVED_20261124` (`data_status=synthetic`, `logistics_ready=false`) và bộ 15 Jupyter Notebook có thực thi kiểm chứng.
  - **TV1** đã hoàn tất lõi F4 (`breakeven.py`, `breakeven_api.py` trên worktree `feature/optimizer-f4`), F5 MILP offline (`f5_models.py`, `f5_offline.py`, `validator.py`), kiểm toán F5 BASE RUN (`f5-result-audit-review-v1-2026-12-01`), hoàn tất **45/45** core stress fixtures (`39 OPTIMAL`, `6 INFEASIBLE`, khớp brute-force) và **480/480** final benchmark cases (`30 seeds × 4 regimes × 4 quy mô`, `max gap = 0.00997%`, `max runtime = 10.02s ≤ 60s`), cùng báo cáo đánh giá F7 (`f7-final-evaluation-v1-2026-11-29/report.md`).
- **Lý do CHƯA THỂ ĐÓNG CHÍNH THỨC hai vai trò ngay lúc này:**
  1. **Phân mảnh nhánh Git (Critical P0):** Toàn bộ source code thực thi của TV1 (F4, F5, F7, tests) hiện đang nằm ở worktree phụ `.cache/worktrees/f5-offline` (nhánh `feature/optimizer-f4`), **chưa được hợp nhất** vào nhánh `main` hay `test/optimizer-f5-base-audit` — nơi `services/optimizer/src/bargelink_optimizer/` vẫn đang là stub Tuần 1 (`raise NotImplementedError`). Nhánh `test/optimizer-f5-base-audit` có 5 commit local chưa push.
  2. **Các module TV1 chưa triển khai (P0/P1):** Mô hình phát thải `emissions.py` và mô phỏng Monte Carlo `simulation.py` vẫn là stub `NotImplementedError`; dịch vụ HTTP `app.py` chưa có endpoint F5/F7 (mới có `/health` và `/v1/breakeven` ở worktree `feature/optimizer-f4`).
  3. **Tích hợp Backend TV5 & Dữ liệu vận hành thực (P2):** `apps/backend/src/integrations/` mới có `python-health.client.ts`, chưa gọi `/v1/breakeven` hoặc F5; các quyết định D1–D14 (`docs/api/optimizer-contract-decisions.md`) vẫn ở trạng thái `TV5 ĐỀ XUẤT / CHỜ CHỐT`; dữ liệu thực tế vẫn giữ `logistics_ready=false` (32 ô `ROAD_PRICE` `MISSING`, lịch sà lan/sức chở thực `UNDETERMINED`, tọa độ/tuyến đường bộ `PENDING/NEEDS_VERIFICATION`).

---

## 2. Git Status

| Hạng mục | Hiện trạng thực tế | Bằng chứng / Ghi chú |
|---|---|---|
| **Branch hiện tại (workspace chính)** | `test/optimizer-f5-base-audit` (`724392d`) | Ahead `origin/main` 5 commits; chưa push lên `origin` |
| **Worktree phụ** | `.cache/worktrees/f5-offline` trên `feature/optimizer-f4` (`b192e68`) | Đang giữ code F4/F5/F7; có `AGENTS.md` (modified) và `PROJECT_MEMORY.md` (untracked) chưa commit |
| **Các nhánh liên quan TV1/TV2** | `main` (`d3171ad`, đã merge PR #16 `feat/tv2-logistics-data`), `feat/tv2-logistics-data` (`7f6c4c5`), `feat/tv1-tv2-integration` (`af1c6f0`), `feature/data-locations` (`7b701fd`), `docs/contract-decisions-d1-d14` (`91d6136`) | `main` local chậm hơn `origin/main` 18 commits; `feat/tv2-logistics-data` chậm hơn 37 commits |
| **Commit chưa push trên nhánh hiện tại** | 5 commits: `f60e26b`, `4d160fe`, `75a5ab9`, `62909c6`, `724392d` | Đang chỉ tồn tại ở local |
| **Untracked / rác ở workspace chính** | `scratch/tv4_review/` (6 file tạm) và file `tatus -sb` ở root | Cần dọn `scratch/tv4_review/` khi kết thúc review |
| **Stash** | `stash@{0}: On feature/optimizer-f4: WIP before switching to main` | Giữ nguyên theo quy tắc bảo toàn |

---

## 3. TV1 Completion Matrix

| Công việc | Trạng thái | Bằng chứng | Vấn đề còn lại | Điều kiện đóng |
|---|---|---|---|---|
| **F4 – Optimization Core & API** | `DONE_WITH_LIMITATIONS` | Code `breakeven.py`, `breakeven_api.py` (`POST /v1/breakeven`), tests `test_breakeven.py`, `test_breakeven_api.py` tại worktree `.cache/worktrees/f5-offline` (`b192e68`). | Code chưa merge về nhánh `main` / `test/optimizer-f5-base-audit` (root vẫn là stub `NotImplementedError`). Chưa nối vào NestJS Backend. | Merge code F4 vào nhánh chính; TV5 xác nhận tích hợp `POST /api/v1/hoa-von`. |
| **F5 – MILP Formulation & Offline Contract** | `DONE_WITH_LIMITATIONS` | `toy_milp.py`, `f5_models.py` (`f5-offline.1`), `f5_offline.py`, `validator.py` (kiểm R1–R7 bằng `Fraction`), `f5_cli.py`, tests `test_f5_offline.py`, `test_f5_cli.py` tại worktree `b192e68`. | Chưa merge từ worktree về nhánh chính; mới chạy dạng CLI offline (`f5-offline.1`), chưa có FastAPI route F5 cho NestJS gọi (`docs/api/optimizer-contract.md` vẫn `DRAFT v0.1`). | Merge code F5 về nhánh chính; chốt contract v0.2 với TV5 nếu cần chạy qua HTTP. |
| **F5 – BASE RUN & Audit** | `DONE` | Input `f5_input.json` (SHA-256 `0afcf30a...`) đã sign-off; Audit review `services/optimizer/runs/f5-result-audit-review-v1-2026-12-01/` (`report.md`, `review.json`, `tests.log` 5/5 PASS, `manifest.json` 10/10 hash). Xác nhận `OPTIMAL` 152.556.800 VND, 3.000 kgCO₂e, gap 0%. | Diễn giải ban đầu ở `f5-base-control-approved-v1-2026-11-24/report.md` có lỗi (nhầm `3.060 kg`, `232.600 kg` gross, `ETD 23/11`), đã được đính chính chính thức tại audit review `01/12/2026`. | Đã đạt mức nghiên cứu `F5_BASE_RUN_VALIDATED_SYNTHETIC`. Chỉ cần đẩy commit lên remote. |
| **F5 – STRESS TEST (`F5_STRESS_FINAL_COMPLETED_SYNTHETIC`)** | `DONE` | `services/optimizer/runs/f5-stress-design-v1-2026-11-29/`: 45/45 core fixtures S01–S09 (`39 OPTIMAL`, `6 INFEASIBLE`, brute-force khớp); `final/` đủ **480/480** case (30 seeds × 4 regimes × 4 quy mô `10, 30, 60, 120`), max gap `0.00997%`, max runtime `10.02s ≤ 60s`, `manifest.json` 490/490 hash khớp. | Chưa có fixture dùng dữ liệu doanh nghiệp thật (chỉ synthetic). | Đủ bằng chứng chốt mốc `F5_STRESS_FINAL_COMPLETED_SYNTHETIC`. |
| **F7 – Evaluation & Benchmark** | `DONE` | `services/optimizer/runs/f7-final-evaluation-v1-2026-11-29/report.md`, `eval.json`, `integrity.json` (`ok: true`, 490/490 hash), `table_greedy_by_cell.csv`, 6 biểu đồ PNG trong `charts/`. Đã phân tích đủ MILP vs `GREEDY` / `ALL_ROAD` / `ALL_MULTIMODAL`, phân tích theo regime, quy mô, runtime, kiểm định ổn định và giới hạn nghiên cứu. | Đã hoàn thành báo cáo đánh giá cuối ở phạm vi synthetic (không chỉ là benchmark thô). | Đã hoàn tất ở mức nghiên cứu; giữ nguyên giới hạn không suy diễn tiết kiệm thực. |
| **EMISSIONS (`emissions.py`)** | `NOT_STARTED` | `services/optimizer/src/bargelink_optimizer/emissions.py` (cả nhánh chính và worktree `b192e68`) vẫn chỉ có `raise NotImplementedError("TODO W3: emissions")`. | Chưa cài đặt tính phát thải GLEC v3.0 / ISO 14083 độc lập (F5 hiện nhận hệ số `kgCO2e` dựng sẵn từ input). | Cài đặt hàm tính CO₂e có nguồn hệ số hoặc xác nhận phạm vi đồ án chỉ dùng hệ số đầu vào. |
| **RISK / Monte Carlo (`simulation.py`)** | `NOT_STARTED` | `services/optimizer/src/bargelink_optimizer/simulation.py` (cả nhánh chính và worktree `b192e68`) vẫn chỉ có `raise NotImplementedError("TODO W3: simulation")`. | Chưa cài đặt Monte Carlo 1.000 / 10.000 mẫu theo `docs/model/milp-spec.md` (F5 hiện nhận `p_bps` dựng sẵn). | Cài đặt Monte Carlo với seed tái lập và phân phối có nguồn, hoặc chốt rút gọn phạm vi với nhóm. |
| **Backend / API Integration với TV5** | `BLOCKED` | `apps/backend/src/integrations/python-health.client.ts` chỉ gọi `/health`; `plans.service.ts` chỉ mới có read API (`GET /plans`). `docs/api/optimizer-contract-decisions.md` (D1–D14) vẫn `TV5 ĐỀ XUẤT / CHỜ CHỐT`. | Chưa có HTTP client từ NestJS gọi F4/F5; chưa chốt chính thức D1–D14 và `objective_mode` (`balanced`/`green`). | TV1 + TV5 chốt D1–D14, merge optimizer code, nối NestJS ↔ Python HTTP. |
| **Regression & Final Testing** | `DONE_WITH_LIMITATIONS` | Worktree `b192e68`: `321 passed, 1 xfailed` (P0.4 cũ), ruff/mypy sạch (17/11). Nhánh `test/optimizer-f5-base-audit`: 5/5 tests review `01/12/2026` PASS. | Chưa có CI/Linux verification cho code F5 mới trên nhánh `main` sau khi hợp nhất. | Chạy lại full pytest + ruff + mypy sau khi merge worktree `feature/optimizer-f4` vào nhánh chính. |

---

## 4. TV2 Completion Matrix

| Công việc | Trạng thái | Bằng chứng | Vấn đề còn lại | Điều kiện đóng |
|---|---|---|---|---|
| **Source Collection & Source Ledger** | `DONE_WITH_LIMITATIONS` | `data/source_registry.csv`, `notebooks/tv2_research_workflow/source_ledger/` (`audit_summary.json`, `source_ledger.csv`, 50 URLs, 32/36 SHA khớp evidence, 5 PDF gốc MSC/CMA). | 8 trang `*.bacninh.gov.vn` chặn bot, `antvina.com` SSL error; 4 HTML `road-price` lệch hash động; 67 dòng scan/PDF do AI đọc cần người rà chéo. | Xác nhận rà chéo thủ công các dòng scan quan trọng (nếu cần đưa vào vận hành). |
| **Logistics Locations (12 điểm)** | `DONE_WITH_LIMITATIONS` | `data/research/identity-routing-v1-2026-11-22/nodes.csv` (8 KCN Bắc Ninh, ICD Quế Võ gate/berth, TC-HICT gate/berth), hồ sơ `data/validation/identity/*.md`. | Tất cả 12 điểm mang nhãn `RESEARCH_APPROVED` nhưng giữ `PENDING` và `logistics_ready=false`; `KCN005` chỉ đại diện phân khu Yên Phong II-C. | Xác minh thực địa/văn bản chính thức vị trí cổng container. |
| **Road Routing & Road Access** | `DONE_WITH_LIMITATIONS` | `data/road_routing/research_routes.py`, `identity-routing-v1-2026-11-22/routes.csv` (16 tuyến Dijkstra trên OSM 612.279 node / 1.424.005 cạnh), `road-access-v1-2026-11-23/` (`route_access.csv`, né biển cấm +76,4m). | 16 tuyến ứng viên ở trạng thái `CANDIDATE_FOUND / NEEDS_VERIFICATION`; raw `KCN004/KCN005 → ICD` có 13 cạnh `access=no` (`KNOWN_PROHIBITION`); thiếu turn restrictions và tải trọng cầu đường chính thức. | Có xác nhận quyền lưu thông xe đầu kéo container thực tế cho 16 tuyến. |
| **Transportation Cost (`ROAD/HANDLING/BARGE/COST_MODEL`)** | `DONE_WITH_LIMITATIONS` | `handling-price-v1-2026-11-22/` (48 dòng giá ICD Quế Võ & HICT), `barge-price-v1-2026-11-23/` (MSC 70/100 USD), `road-price-v1-2026-11-23/` (24 giá tham khảo), `cost-model-v1-2026-11-23/` (528 breakdown, 48 scenario, 624 sensitivity). | **32/32 ô `ROAD_PRICE` vẫn `MISSING`** (không bịa giá); MSC 70/100 USD có điều kiện (`approved_for_model=false`), `charter_Fj=MISSING`; phạm vi VAT/THC/phí hạ tầng/lưu bãi chưa chốt thương mại. | Thu được báo giá thực tế / văn bản phí hạ tầng Hải Phòng hiệu lực (ngoài phạm vi phương án 5.3 hiện tại). |
| **Schedule, Time & Capacity** | `DONE_WITH_LIMITATIONS` | `schedule-time-v1-2026-11-23/` (288 ca mô phỏng, 9 công đoạn), `capacity-v1-2026-11-23/` (54 checks, TEU 24/48/72, gross 400/1.000/1.600t). | `actual_road_times` (16 OD) và `actual_schedule` (ETD/ETA/cutoff/chỗ khả dụng thực) đều `MISSING / UNDETERMINED`; thông số đang là `RESEARCH_SCENARIO`. | Bổ sung lịch sà lan thực tế và dữ liệu thời gian đo từ EIR thật (F3/F10). |
| **Data Quality & Provenance Recovery** | `DONE` | `tv2-pre-contract-audit-v1-2026-11-24/` (truy vết 38 lệch EOL CRLF/LF), `provenance-recovery-v1-2026-11-24/` (`recovered_originals.zip` khôi phục 56/56 file khớp SHA-256 100%, `138/138 PASS` trên bản mirror). | Bản checkout gốc trên Windows vẫn giữ quy ước EOL hiện tại (không ghi đè lịch sử); đã cô lập qua snapshot phục hồi. | Đã hoàn thành trọn vẹn kiểm toán và phục hồi tái lập. |
| **DATA CONTRACT & RESEARCH DATASET** | `DONE` | `data-contract-v1-2026-11-24/` (`mapping.csv` phủ 53 trường lá `F5Input`, 10/10 tests PASS), `research-dataset-v1-2026-11-24/` (12/12 tests PASS), `tv1-scenario-signoff-v1-2026-11-24/`, `base-control-approved-v1-2026-11-24/f5_input.json` (SHA-256 khóa cứng). | Dữ liệu xuất ra ở trạng thái `data_status=synthetic`, `logistics_ready=false` (chỉ phục vụ nghiên cứu và benchmark F5). | Đã hoàn thành và bàn giao thành công cho TV1 chạy F5 BASE. |

---

## 5. Data Readiness Matrix

| Nhóm dữ liệu | Mức độ hoàn thành | Nhãn trạng thái | Đủ điều kiện nghiên cứu (F5 Synthetic)? | Đủ điều kiện vận hành thực tế? |
|---|---|---|---|---|
| **12 Tọa độ KCN / ICD / Cảng** | Đủ ID & tọa độ nghiên cứu | `RESEARCH_APPROVED`, `PENDING` | **Có** | **Chưa** (`logistics_ready=false`) |
| **16 Tuyến đường bộ (OSM)** | Đủ độ dài & tập cạnh ứng viên | `CANDIDATE_FOUND`, `NEEDS_VERIFICATION` | **Có** (allowlist synthetic) | **Chưa** (`KCN004/005` có `access=no`, thiếu turn relations) |
| **Giá nâng hạ (ICD Quế Võ, TC-HICT)** | 48 dòng từ QĐ/biểu phí công khai | `VERIFIED_DOCUMENTS`, `all_in=UNVERIFIED` | **Có** (theo giả định BASE) | **Chưa** (chưa chốt VAT & gói trọn gói) |
| **Cước sà lan (MSC 70/100 USD)** | Có văn bản 08/2026, hết hạn 31/12/2026 | `CONDITIONAL_TARIFF`, `charter_Fj=MISSING` | **Có** (giả định FX 26.000) | **Chưa** (`approved_for_model=false`) |
| **Cước đường bộ (32 ô OD × 20/40)** | 24 giá tham khảo; **32/32 ô chính MISSING** | `32/32 MISSING` | **Có** (qua giả định TV1 `4,5M/5,0M`) | **Không** (thiếu báo giá đúng OD) |
| **Thời gian & Lịch sà lan** | 288 ca mô phỏng; `actual` trống | `RESEARCH_SCENARIO`, `UNDETERMINED` | **Có** (`SYN_J1`, `SYN_J2`) | **Không** (chưa có ETD/ETA/cutoff thực) |
| **Sức chở & Tải trọng (Capacity)** | 6 kịch bản TEU/Gross; 4 tàu tham khảo | `RESEARCH_SCENARIO`, `actual=MISSING` | **Có** (`48 TEU`, `1.000t`) | **Không** (chưa có booking/bayplan thực) |
| **Phát thải (CO₂e) & Rủi ro (p_bps, π)** | Hệ số dựng sẵn cho F5 BASE | `SYNTHETIC` | **Có** | **Không** (chưa có nguồn GLEC/Monte Carlo) |

---

## 6. Notebook & Documentation Audit

Repository hiện có **2 hệ thống Notebook** song song trong `notebooks/`:

1. **`notebooks/TV2_Logistics_Data_Research_v1.ipynb`** (833 KB + `notebooks/README.md`):
   - Tổng hợp 11 phần theo quy trình TV2, chạy thực thi qua script kiểm chứng (`12/12` code cells PASS), dùng đường dẫn tương đối, không nhúng payload nặng.
2. **`notebooks/tv2_research_workflow/`** (14 notebook chuyên đề `01` → `14` + `QA_REPORT.md`, `README.md`, `qa/verification.json`):
   - **Notebook 01–13:** Đều có cấu trúc chuẩn `INPUT → PROCESSING → OUTPUT`, liên kết nguồn dữ liệu và test repository, tổng cộng **86 assertions thực thi PASS** (theo `qa/verification.json`), giữ output gọn nhẹ, có 3 biểu đồ phân tích ở các phần trọng tâm (khoảng cách, sức chở, độ nhạy FX). Không phải notebook chỉ chép CSV.
   - **Notebook 14 (`14_Source_and_Coordinate_Ledger.ipynb`):** Đã thực thi `8/8` code cells, đối chiếu 50 URL nguồn và tọa độ.
   - **Đánh giá trùng lặp:** Có sự **chồng chéo mục đích** giữa file tổng hợp `TV2_Logistics_Data_Research_v1.ipynb` (11 phần) và bộ 14 file chi tiết `tv2_research_workflow/01..14`. Cần ghi chú rõ trong `notebooks/README.md` file nào là bản tóm tắt nhanh, file nào là bản chi tiết đầy đủ để thành viên mới không bị nhầm.
   - **Khả năng tái lập:** Đủ cho thành viên TV1/TV5 hiểu và tái kiểm các kiểm chứng nội bộ từ snapshot; tuy nhiên `01` không thu web mới và `03/04` không chạy lại GraphML routing do giới hạn thời gian/file lớn (được ghi nhận trung thực trong `QA_REPORT.md`).

---

## 7. Integration Status (TV2 → TV1 → TV5)

Kiểm tra chuỗi: `TV2 DATA → RESEARCH DATASET → DATA CONTRACT → F5 INPUT → F5 MILP → F5 SOLUTION → F7 EVALUATION → BACKEND/API`

- **Đoạn `TV2 → F5 INPUT → F5 MILP → F5 SOLUTION → F7 EVALUATION`:** **Thông suốt và nhất quán 100% ở mức offline/synthetic.**
  - Schema `f5-offline.1` khớp tuyệt đối 53 trường lá với `F5Input.model_json_schema()`.
  - Không có mapping sai đơn vị: VND (integer), TEU (`20ft=1`, `40ft=2`), giờ, km, `bps` (`1/10000`), `kgCO2e` đều đồng nhất.
  - Không có dữ liệu giả định bị gắn nhầm thành dữ liệu thật (`data_status=synthetic`, `logistics_ready=false` được bảo toàn xuyên suốt từ TV2 tới báo cáo F7).
- **Đoạn đứt gãy / Dependency chưa xử lý (`F5/F4 → BACKEND/API`):**
  1. **Lỗi thuộc TV1 (chưa merge & chưa mở HTTP route F5):** Code F4/F5/F7 nằm ở worktree `.cache/worktrees/f5-offline`, chưa merge vào nhánh chính; `milp.py` ở nhánh chính vẫn là stub; FastAPI `app.py` chưa có endpoint `/v1/plans/optimize` (mới có `/v1/breakeven` ở worktree).
  2. **Lỗi phụ thuộc TV1 + TV5:** `docs/api/optimizer-contract-decisions.md` (D1–D14) vẫn chưa chốt ký; `apps/backend` chưa có module gọi HTTP tới Python Optimizer (ngoài `PythonHealthClient` gọi `/health`); enum mùa giữa `database-design` (`dry/wet/all_year`) và `D4` (`DRY/FLOOD`) chưa thống nhất; route API trong `architecture.md` chưa khớp `planning-read-api-v1.md` (như TV4 đã chỉ ra ở `OQ-09`, `OQ-10`).
  3. **Phụ thuộc TV1 (chưa cài đặt):** `emissions.py` và `simulation.py` chưa có code thực (ảnh hưởng chế độ `balanced`/`green` và Monte Carlo 1.000/10.000 mẫu theo `milp-spec.md`).

---

## 8. Remaining Tasks

### P0 – Bắt buộc (Phải xong trước khi đóng vai trò TV1/TV2)
1. **Hợp nhất code F4/F5/F7 từ worktree `.cache/worktrees/f5-offline` về nhánh tích hợp/chính**
   - *Mục tiêu:* Xóa bỏ tình trạng nhánh chính vẫn chạy stub `NotImplementedError` trong `services/optimizer/`.
   - *Tại sao:* Không hợp nhất thì TV5/CI không thể thấy hoặc gọi code F4/F5.
   - *Input/Output:* Code ở nhánh `feature/optimizer-f4` (`b192e68`) → Hợp nhất sạch vào nhánh làm việc chung và chạy `pytest` + `ruff` + `mypy`.
   - *Phụ trách:* TV1 (Độc lập: **Có**).
   - *Tiêu chí nghiệm thu:* `pytest`, `ruff`, `mypy` PASS trên nhánh chính; không còn `NotImplementedError` ở `breakeven.py` và `milp.py`.
2. **Push 5 commit local trên `test/optimizer-f5-base-audit` và dọn file tạm (`scratch/tv4_review/`, `tatus -sb`)**
   - *Mục tiêu:* Đồng bộ kết quả audit BASE, stress 480 case, F7 evaluation và bộ 14 notebook lên GitHub.
   - *Tại sao:* Tránh mất dữ liệu local và giúp nhóm thấy bản mới nhất.
   - *Phụ trách:* TV1/TV2 (Độc lập: **Có**).
   - *Tiêu chí nghiệm thu:* `git status` sạch trên workspace chính, nhánh được push lên `origin` và kiểm tra PR/merge.

### P1 – Quan trọng (Đảm bảo đầy đủ yêu cầu đồ án & bảo vệ)
3. **Làm rõ phạm vi hoặc triển khai `emissions.py` & `simulation.py` (Monte Carlo)**
   - *Mục tiêu:* Hoàn thiện hoặc chốt thu gọn phạm vi đối với Monte Carlo (1.000/10.000 mẫu) và tính CO₂e GLEC v3.0 / chế độ `balanced` & `green` trong `milp-spec.md`.
   - *Tại sao:* Trong code hiện tại hai file này vẫn là `NotImplementedError`.
   - *Input/Output:* `docs/model/milp-spec.md` → Hoặc cài đặt + unit test, hoặc cập nhật `decision-register.md` chốt phạm vi MVP.
   - *Phụ trách:* TV1 (Độc lập: **Có** về mặt code/tài liệu kỹ thuật).
4. **Mở endpoint HTTP F5 trong `services/optimizer/src/bargelink_optimizer/app.py`**
   - *Mục tiêu:* Cho phép NestJS gọi F5 qua HTTP nội bộ theo đúng kiến trúc thay vì chỉ chạy CLI offline.
   - *Phụ trách:* TV1 + TV5 (Độc lập: **Một phần**, cần chốt schema JSON với TV5).
5. **Cập nhật chú giải đồng bộ 2 bộ Notebook trong `notebooks/README.md`**
   - *Mục tiêu:* Phân biệt rõ `TV2_Logistics_Data_Research_v1.ipynb` (tổng hợp 1 file) với `tv2_research_workflow/01..14` (chi tiết từng bước).
   - *Phụ trách:* TV2 (Độc lập: **Có**).

### P2 – Phụ thuộc thành viên khác
6. **Chốt hợp đồng API D1–D14 và nối NestJS Backend ↔ Python Optimizer**
   - *Mục tiêu:* Đóng `docs/api/optimizer-contract-decisions.md`, thống nhất enum mùa (`DRY/FLOOD`), endpoint (`/api/v1/...`), và viết NestJS client gọi `/v1/breakeven` + F5.
   - *Phụ trách:* **TV5** (chủ trì Backend) + **TV1** (xác nhận contract).
7. **Đồng bộ kết quả TV1/TV2 đã hoàn thành sang tài liệu SRS/UAT của TV4**
   - *Mục tiêu:* Giúp TV4 cập nhật `OQ-06`, `OQ-07`, `OQ-16`, `OQ-20` trong `docs/ba/srs-v0.1.md` (không còn ghi `NOT_PROVIDED` cho F7 baselines và benchmark 120 lô).
   - *Phụ trách:* **TV4** (dựa trên nhánh đã merge của TV1/TV2).

### P3 – Tùy chọn (Ngoài phạm vi bắt buộc hiện tại)
8. **Thu thập dữ liệu doanh nghiệp thật để chuyển `logistics_ready=true`**
   - *Mục tiêu:* Bổ sung 32 ô `ROAD_PRICE`, lịch sà lan/sức chở thực, xác minh quyền xe container 16 tuyến.
   - *Ghi chú:* Theo quyết định ngày 19/10/2026 (`AGENTS.md`), nhóm không phỏng vấn/xin báo giá doanh nghiệp nên phần này giữ trạng thái `MISSING/PENDING` có minh chứng và không chặn đóng đồ án ở mức nghiên cứu `synthetic`.

---

## 9. Kết luận nghiệm thu hai vai trò

Trả lời trực tiếp 9 câu hỏi kiểm toán:

1. **TV1 đã hoàn thành bao nhiêu hạng mục?**
   - Hoàn thành trọn vẹn **3/9** hạng mục (`F5 BASE RUN`, `F5 Stress Test 480/480`, `F7 Evaluation`), hoàn thành có giới hạn nhánh/tích hợp **3/9** hạng mục (`F4 Core`, `F5 MILP Offline`, `Regression/Tests`), chưa triển khai **2/9** (`emissions.py`, `simulation.py`) và bị chặn tích hợp **1/9** (`Backend/API Integration với TV5`).
2. **TV2 đã hoàn thành bao nhiêu hạng mục?**
   - Hoàn thành trọn vẹn **2/7** hạng mục (`Provenance Recovery`, `Data Contract & Research Dataset v1`) và hoàn thành đầy đủ phần nghiên cứu với giới hạn dữ liệu vận hành thực **5/7** hạng mục (`Source Collection`, `Locations`, `Road Routing & Access`, `Transportation Cost`, `Schedule & Capacity`), cùng bộ 15 Jupyter Notebook đã thực thi kiểm chứng.
3. **TV1 có thể đóng nhiệm vụ chưa?**
   - **Chưa thể đóng ngay.** Dù lõi thuật toán F4/F5/F7 và kiểm thử synthetic đã đạt chuẩn rất cao, TV1 **bắt buộc** phải hoàn tất: (a) merge code từ worktree `.cache/worktrees/f5-offline` về nhánh chính, (b) push các nhánh/kết quả audit-stress-F7 lên GitHub, và (c) cài đặt hoặc chốt cắt giảm rõ ràng cho `emissions.py`, `simulation.py`, cũng như mở HTTP route F5 để nối với TV5.
4. **TV2 có thể đóng nhiệm vụ chưa?**
   - **Có thể đóng phần Nghiên cứu Dữ liệu (Research Scope)** ngay sau khi push nhánh `test/optimizer-f5-base-audit` (chứa bộ 14 notebook và source ledger mới) và hợp nhất về `main`. Việc còn 32 ô `ROAD_PRICE` `MISSING` hay `logistics_ready=false` là **đúng nguyên tắc trung thực khoa học** theo quyết định ngày 19/10/2026, không phải thiếu sót cần làm lại.
5. **Có phần việc nào đang bị trùng giữa hai vai trò không?**
   - Không bị làm trùng sai vai trò, chỉ có 2 hệ thống Notebook trong `notebooks/` (`TV2_Logistics_Data_Research_v1.ipynb` và `tv2_research_workflow/01..14`) có nội dung giao nhau (1 bản tóm tắt, 1 bản chi tiết).
6. **Có dữ liệu hoặc thuật toán nào cần làm lại không?**
   - **Không.** Không cần chạy lại 480 case stress test, không cần thu thập lại 14 gói TV2. Chỉ cần **hợp nhất code đã có** từ worktree `f5-offline` và bổ sung phần stub còn thiếu (`emissions.py`, `simulation.py`, HTTP route F5).
7. **Còn phụ thuộc thành viên nào?**
   - Phụ thuộc **TV5 (Backend)** để chốt D1–D14, thống nhất enum mùa/endpoint và gọi API Optimizer; phụ thuộc **TV4 (BA/QA)** để cập nhật lại SRS/UAT theo kết quả TV1/TV2 đã chạy.
8. **Cần bao nhiêu bước nữa để hoàn thành cả hai vai trò?**
   - **4 bước chính:** (1) Dọn file tạm & push nhánh hiện tại; (2) Merge worktree `feature/optimizer-f4` vào nhánh chính và chạy lại regression test; (3) Xử lý phần còn thiếu của TV1 (`emissions.py`, `simulation.py`, HTTP endpoint F5 hoặc chốt scope bằng văn bản); (4) Chốt D1–D14 và kiểm tra tích hợp đầu-cuối với TV5.
9. **Thứ tự triển khai tiếp theo là gì?**
   - Bước 1 → Bước 2 → Bước 3 → Bước 4 (như trên).

### Đánh giá tổng kết theo 5 khía cạnh

- **Hoàn thành kỹ thuật (Engineering):** **Chưa hoàn tất toàn phần** — Code F4/F5/F7 đang nằm ở worktree phụ; `emissions.py`, `simulation.py` và HTTP route F5 trên nhánh chính vẫn còn stub.
- **Hoàn thành nghiên cứu (Research):** **ĐẠT** — Đủ 14 gói dữ liệu TV2, 45 core fixtures, 480 benchmark cases, báo cáo F7 và BASE audit đều có bằng chứng định lượng và kiểm chứng độc lập.
- **Hoàn thành tài liệu (Documentation):** **ĐẠT (mức nghiên cứu)** — Có `RESEARCH_INDEX.md`, 14 `report.md`, 15 Notebook đã thực thi, báo cáo F5 Audit & F7 Evaluation; chỉ cần chú thích phân biệt 2 bộ Notebook.
- **Hoàn thành Git và bàn giao (Git & Handover):** **Chưa hoàn tất** — Cần push 5 commit local, dọn `scratch/tv4_review/` + file `tatus -sb`, và merge worktree `feature/optimizer-f4` vào `main`.
- **Hoàn thành tích hợp hệ thống (System Integration):** **Chưa hoàn tất (Blocked ở tầng NestJS ↔ Python)** — TV2 → TV1 đã thông suốt ở mức offline; TV1 ↔ TV5 mới dừng ở `/health` và bản nháp hợp đồng D1–D14.
