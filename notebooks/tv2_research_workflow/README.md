# Bộ notebook tác vụ nghiên cứu TV2

Bộ này giải thích **nguồn → xử lý thực tế → artifact → kiểm chứng → giới hạn** của từng tác vụ Red River BargeLink. Mỗi notebook chạy độc lập trong kernel mới, có INPUT/PROCESSING/OUTPUT và 11 phần tiếng Việt. Notebook tổng hợp [TV2_Logistics_Data_Research_v1](../TV2_Logistics_Data_Research_v1.ipynb) giữ nguyên để đọc toàn cảnh; bộ mới bổ sung tái tính và truy vết chi tiết.

## Phạm vi và trạng thái checkout

Được xây trên nhánh `test/optimizer-f5-base-audit`, HEAD `75a5ab9`, khi đã có thay đổi TV1 chưa commit. Không chuyển nhánh, commit/push hoặc thao tác stash/worktree. Owner và ranh giới dựa trên AGENTS.md cùng [f5_collection_plan.csv](../../data/f5_collection_plan.csv); không tìm thấy một tài liệu phân công TV1/TV2 riêng trong docs, không tự tạo lịch sử phân công.

Các notebook ưu tiên đọc và tính trong bộ nhớ, không gọi API/network, solver hoặc xây lại GraphML. Những artifact đã có vẫn là output chính thức; notebook không xuất lại chúng. `build_notebooks.py` chỉ dùng để tạo bộ mới, từ chối ghi đè notebook đã tồn tại; người chỉnh sửa notebook có thể làm trực tiếp trên bản mới.

## Luồng dữ liệu

```mermaid
flowchart TD
    S[01 Nguồn công khai, robots, evidence đã lưu] --> R[Raw và collection lịch sử]
    R --> N[02 Chuẩn hóa danh mục và lựa chọn điểm nghiên cứu]
    N --> G[03 Proof tuyến OSM directed graph]
    G --> A[04 Access, profile và turn restrictions]
    N --> P[05 Giá xe: eligibility, MISSING]
    S --> H[06 Biểu phí ICD và HICT]
    S --> B[07 Cước carrier sà lan, USD]
    P --> C[10 Cost model, VAT, FX, bundle và sensitivity]
    H --> C
    B --> C
    S --> T[08 Schedule và time fixtures]
    S --> K[09 Capacity và gross fixtures]
    T --> K
    A --> V[11 Snapshot, SHA và lineage]
    C --> V
    T --> V
    K --> V
    V --> D[12 Data contract f5-offline.1]
    D --> X[Research dataset staging: template BLOCKED]
    X --> Y[TV1 proposal và signoff audit, chưa duyệt]
    Y --> F[13 Quyết định BASE riêng, prepare và ledger]
    F --> O[Approved F5 input synthetic, logistics_ready=false]
```

Các nhánh chi phí, thời gian và capacity dùng giả định khác nhau. Không join LOW/BASE/HIGH chỉ bằng tên; `joint_scenario_id`, version, row key và axis phải tường minh. Provenance được dùng xuyên suốt, vị trí 11 là bước kiểm tổng hợp.

## Danh mục, đầu vào, đầu ra và thứ tự đọc

Đọc 01→13. Mỗi file tự đọc đầu vào từ repository, không phụ thuộc biến hoặc output notebook trước. Tệp thực thi không được xem là lần thu thập web mới.

| Notebook | INPUT thực tế (dưới data/research/) | Xử lý thực thi | OUTPUT pipeline gốc | Execution |
|---|---|---|---|---|
| [01_Source_Collection](01_Source_Collection.ipynb) | `road-price-v1-2026-11-23/sources.csv`<br>`handling-price-v1-2026-11-22/sources.csv`<br>`barge-price-v1-2026-11-23/sources.csv`<br>`schedule-time-v1-2026-11-23/sources.csv`<br>`capacity-v1-2026-11-23/source_documents.csv` | Gom danh mục tài liệu; Đối chiếu byte evidence; Truy vết thu thập tới trường số | `road-price-v1-2026-11-23/source_registry.csv`<br>`handling-price-v1-2026-11-22/source_registry.csv`<br>`barge-price-v1-2026-11-23/source_registry.csv` | PASS |
| [02_Logistics_Locations](02_Logistics_Locations.ipynb) | `identity-routing-v1-2026-11-22/nodes.csv`<br>`identity-routing-v1-2026-11-22/endpoint_comparison.csv` | Tái chuẩn hóa danh mục gốc từ raw và snapshot; Đọc quyết định lựa chọn; Kiểm khóa và phạm vi | `identity-routing-v1-2026-11-22/nodes.csv`<br>`identity-routing-v1-2026-11-22/endpoint_comparison.csv` | PASS |
| [03_Road_Routing](03_Road_Routing.ipynb) | `identity-routing-v1-2026-11-22/nodes.csv`<br>`identity-routing-v1-2026-11-22/snaps.csv`<br>`identity-routing-v1-2026-11-22/routes.csv` | Đọc implementation và snapshot; Đối chiếu chuỗi cạnh với khoảng cách; So sánh các OD | `identity-routing-v1-2026-11-22/routes.csv`<br>`identity-routing-v1-2026-11-22/routes_exclude_explicit_no_private.csv` | PASS |
| [04_Road_Access](04_Road_Access.ipynb) | `road-access-v1-2026-11-23/route_access.csv`<br>`road-access-v1-2026-11-23/alternative_routes.csv`<br>`road-access-v1-2026-11-23/turn_checks.csv` | Thực thi bộ phân loại trên tag có thật; So sánh raw và candidate | `road-access-v1-2026-11-23/alternative_routes.csv`<br>`road-access-v1-2026-11-23/restricted_edges.csv`<br>`road-access-v1-2026-11-23/turn_checks.csv` | PASS |
| [05_Road_Price_Eligibility](05_Road_Price_Eligibility.ipynb) | `road-price-v1-2026-11-23/reference_prices.csv`<br>`identity-routing-v1-2026-11-22/nodes.csv`<br>`identity-routing-v1-2026-11-22/routes.csv` | Tái chạy producer eligibility; Phân tích nguyên nhân không chấp nhận | `road-price-v1-2026-11-23/prices.csv`<br>`road-price-v1-2026-11-23/reference_prices.csv`<br>`road-price-v1-2026-11-23/data_gaps.csv` | PASS |
| [06_Handling_Cost](06_Handling_Cost.ipynb) | `handling-price-v1-2026-11-22/fees.csv`<br>`handling-price-v1-2026-11-22/event_mapping.csv`<br>`handling-price-v1-2026-11-22/fuel_tiers.csv` | Tái tạo fee rows từ facts; Đối chiếu VAT và event ledger | `handling-price-v1-2026-11-22/fees.csv`<br>`handling-price-v1-2026-11-22/event_mapping.csv`<br>`handling-price-v1-2026-11-22/data_gaps.csv` | PASS |
| [07_Barge_Transportation_Cost](07_Barge_Transportation_Cost.ipynb) | `barge-price-v1-2026-11-23/tariffs.csv`<br>`barge-price-v1-2026-11-23/scenario_candidates.csv`<br>`barge-price-v1-2026-11-23/cost_boundaries.csv` | Tính lại hiệu lực theo mốc nghiên cứu; Giữ nguyên ứng viên và ranh giới | `barge-price-v1-2026-11-23/scenario_candidates.csv`<br>`barge-price-v1-2026-11-23/tariffs.csv`<br>`barge-price-v1-2026-11-23/cost_boundaries.csv` | PASS |
| [08_Schedule_Transit_Time](08_Schedule_Transit_Time.ipynb) | `schedule-time-v1-2026-11-23/road_times.csv`<br>`schedule-time-v1-2026-11-23/actual_schedule.csv`<br>`schedule-time-v1-2026-11-23/scenario_times.csv`<br>`schedule-time-v1-2026-11-23/time_components.csv` | Tái chạy toàn bộ trường hợp thời gian; Phân tích kết quả và lịch thiếu | `schedule-time-v1-2026-11-23/scenario_times.csv`<br>`schedule-time-v1-2026-11-23/time_components.csv`<br>`schedule-time-v1-2026-11-23/road_times.csv`<br>`schedule-time-v1-2026-11-23/actual_schedule.csv` | PASS |
| [09_Barge_Capacity](09_Barge_Capacity.ipynb) | `capacity-v1-2026-11-23/vessel_references.csv`<br>`capacity-v1-2026-11-23/actual_capacity.csv`<br>`capacity-v1-2026-11-23/capacity_scenarios.csv`<br>`capacity-v1-2026-11-23/capacity_checks.csv` | Tái tính sức chở khả dụng; Kiểm lại TEU và phân loại từng chuyến | `capacity-v1-2026-11-23/capacity_scenarios.csv`<br>`capacity-v1-2026-11-23/capacity_checks.csv`<br>`capacity-v1-2026-11-23/lot_reconciliation.csv` | PASS |
| [10_Cost_Model_Sensitivity](10_Cost_Model_Sensitivity.ipynb) | `cost-model-v1-2026-11-23/scenario_results.csv`<br>`cost-model-v1-2026-11-23/cost_breakdown.csv`<br>`cost-model-v1-2026-11-23/sensitivity.csv` | Tái tính ledger từ nguồn đóng băng; Tái tính Δ của từng phép thử one-at-a-time; Vẽ ảnh hưởng tỷ giá | `cost-model-v1-2026-11-23/scenario_results.csv`<br>`cost-model-v1-2026-11-23/cost_breakdown.csv`<br>`cost-model-v1-2026-11-23/sensitivity.csv` | PASS |
| [11_Provenance_Validation](11_Provenance_Validation.ipynb) | `provenance-recovery-v1-2026-11-24/recovery_catalog.csv`<br>`provenance-recovery-v1-2026-11-24/fresh_fact_reassessment.csv` | Kiểm snapshot và so byte workspace; Đối chiếu bộ BASE và các file khóa | `provenance-recovery-v1-2026-11-24/recovery_catalog.csv`<br>`provenance-recovery-v1-2026-11-24/fresh_fact_reassessment.csv` | PASS |
| [12_F5_Data_Contract](12_F5_Data_Contract.ipynb) | `data-contract-v1-2026-11-24/mapping.csv`<br>`data-contract-v1-2026-11-24/source_field_mapping.csv` | Kiểm schema JSON và mapping; Đối chiếu implementation F5 thật | `data-contract-v1-2026-11-24/mapping.csv`<br>`data-contract-v1-2026-11-24/source_field_mapping.csv` | PASS |
| [13_Approved_Research_Dataset](13_Approved_Research_Dataset.ipynb) | `tv1-scenario-inputs-v1-2026-11-24/shipments.csv`<br>`tv1-scenario-signoff-v1-2026-11-24/signoff.csv`<br>BASE `tv1_input.approved.json`, `f5_input.json`, source_lock | Đọc run cuối và kiểm tổng lượng; Tái chạy prepare trong bộ nhớ; Đối chiếu ledger và giới hạn chạy nguyên producer | BASE `f5_input.json`, `preparation.json`, `cost_reconciliation.csv` (đối chiếu; không ghi lại) | PASS |

02 còn đọc raw `data/raw/kcn_bac_ninh_cu.csv`, tái chạy `normalize_locations.build()` và đối chiếu `data/processed/locations.csv` trước khi tái tạo điểm nghiên cứu. 03 đọc proof JSON và manifest graph; 04 đọc vehicle_profiles, rules và turn proof. 10/13 đọc config và ledger tương ứng. `qa/repository_inventory.csv` kiểm kê toàn bộ file research, row count CSV, bytes và hash tại lượt tạo tài liệu; `qa/producer_inventory.json` ghi source implementation/line/hash.

## Môi trường Python 3.11

Từ repository root, tạo môi trường riêng (không cần OR-Tools/PuLP):

```powershell
py -3.11 -m venv .cache/tv2-notebooks-env
.cache/tv2-notebooks-env/Scripts/python.exe -m pip install -r notebooks/tv2_research_workflow/requirements.txt
.cache/tv2-notebooks-env/Scripts/python.exe -m ipykernel install --prefix .cache/tv2-jupyter --name tv2-python311
```

Mở notebook trong VS Code, chọn interpreter `.cache/tv2-notebooks-env/Scripts/python.exe`, bấm Run All. Script verifier tự tạo kernel spec cục bộ trong `.cache`; không phụ thuộc kernel mặc định hoặc đăng ký Jupyter của người dùng. Các package trực tiếp được pin theo môi trường thực chạy; không khẳng định đã kiểm Linux/hosted CI.

## Thực thi và kiểm tra

```powershell
# Chạy đủ 13 notebook, mỗi file một kernel mới; lưu output và QA trong thư mục mới.
.cache/tv2-notebooks-env/Scripts/python.exe notebooks/tv2_research_workflow/verify_notebooks.py
# Kiểm một notebook khi chỉnh sửa:
.cache/tv2-notebooks-env/Scripts/python.exe notebooks/tv2_research_workflow/verify_notebooks.py --only 10_
# Chạy lại đúng selection unit tests có sẵn và kiểm chất lượng cuối:
.cache/tv2-notebooks-env/Scripts/python.exe notebooks/tv2_research_workflow/run_existing_tests.py
.cache/tv2-notebooks-env/Scripts/python.exe notebooks/tv2_research_workflow/final_review.py
```

`qa/protected_before.json` là inventory trước công việc, gồm file tracked/untracked có sẵn và worktree F5 (không chứa bản sao dữ liệu). `--snapshot` chỉ dành cho một lượt tạo baseline mới và từ chối thay thế baseline đã có. `qa/verification.json` lưu execution đầy đủ; `verification-debug.json` chỉ dành cho lần chạy một file. Kiểm tra schema ipynb/JSON, syntax từng cell, execution_count và error outputs được thực hiện trước khi báo PASS. Bảng kiểm và kết quả nằm ở [QA_REPORT.md](QA_REPORT.md).

## Tái lập, sai khác và bằng chứng chưa đủ

- Snapshot chính: [recovered_originals.zip](../../data/research/provenance-recovery-v1-2026-11-24/recovered_originals.zip), inventory và manifest recovery. Helper kiểm từng member/digest; không overlay hoặc sửa root.
- **Sai khác mới trong checkout:** recovery `acquisition.json` khác EOL. Bản LF→CRLF trong bộ nhớ khớp historical SHA; workspace vẫn DIFFERENT. `barge-price/.../scenario_candidates.csv` có thêm khoảng trắng đầu header từ commit `f60e26b`, khác expected nguồn. Git blob ở commit ghi trong manifest dataset (`6a98e5e...`) khớp đúng digest. Notebook đọc bản lịch sử, hiển thị nguồn byte và giữ file hiện tại nguyên vẹn. Cần còn Git object đó; nếu mất, helper dừng, không đoán sửa header.
- **Không báo PASS full producer root:** `rd.sources()` nguyên trạng bị guard recovery acquisition chặn. Notebook 13 kiểm `prepare(request, tables)` và `reconcile_costs` gốc với bảng đã xác thực hash và đối chiếu payload/preparation/ledger đã duyệt. Không override ROOT/REC, không thay guards hoặc expected. Tái tạo CLI/exporter toàn gói trên root chưa đạt; cần một tác vụ phục hồi riêng được review nếu muốn xử lý dữ liệu hiện tại.
- 03/04 kiểm artifact và một phần thuật toán trên dữ liệu đã lưu; không tái chạy toàn graph/snap/shortest-path. Graph/PBF đúng SHA cần có khi tính lại; xem [graph_reproduction.md](../../data/research/road-access-v1-2026-11-23/graph_reproduction.md).
- URL/accessed_at thiếu của tọa độ không được điền; mọi điểm nghiên cứu vẫn PENDING. Route candidate và OSM_NO_RESTRICTION_FOUND chưa là quyền xe container; turn relations chưa hỗ trợ đầy đủ và connector chưa xác minh.
- ROAD_PRICE giữ 32 ô MISSING. Giá/phí công bố và cước MSC còn điều kiện, raw PDF/visual QA chưa đủ ở một số nguồn. Không phỏng vấn hoặc xin báo giá riêng. Văn bản cũ giữ năm; notebook không kiểm hiệu lực pháp lý hiện tại.
- Thời gian/ETD/ETA/capacity/gross/giá xe/FX/bundle/VAT/risk/penalty/emissions và policy của BASE có giả định synthetic. Không chuyển tỷ lệ fixture pass thành xác suất, không tuyên bố tiết kiệm vận hành hoặc kiểm kê GLEC từ fixture.

## Bàn giao và phạm vi Git

Đầu vào cuối là [BASE f5_input.json](../../data/research/research-dataset-v1-2026-11-24/runs/base-control-approved-v1-2026-11-24/f5_input.json), cùng wrapper, decision, preparation, source_lock, manifest và ledger trong cùng run. Giữ `research_approved=true` trong wrapper BASE; `logistics_ready=false` trong quyết định/preparation, `data_status=synthetic` trong payload. Không thêm các trường này trái schema. [DATA CONTRACT](../../data/research/data-contract-v1-2026-11-24/report.md) và [schema](../../data/research/data-contract-v1-2026-11-24/f5-input.schema.json) là tài liệu đích.

Chỉ chuyển `notebooks/tv2_research_workflow/` và phần memory bổ sung của tác vụ này sang nhánh TV2 để review sau. Không đưa các thay đổi audit/stress/F7 có sẵn của TV1 vào cùng commit. Không commit môi trường `.cache`, graph, byte nguồn thay thế hoặc notebook tổng hợp cũ. Agent chưa commit/push.

## Bổ sung 04/12/2026 — Sổ nguồn và tọa độ

[14_Source_and_Coordinate_Ledger](14_Source_and_Coordinate_Ledger.ipynb) cùng thư mục [source_ledger/](source_ledger/) là nơi **tra cứu nguồn và tọa độ** cho mọi thành viên: 50 URL nguồn có tier (A nhà nước/nhà khai thác, B hãng tàu/công ty, C blog thứ cấp), kiểm SHA256 evidence, đối chiếu trích dẫn, tải lại trực tiếp có robots.txt, đối chiếu bằng mắt PDF scan, và 12 tọa độ nghiên cứu. Chỉ đọc `data/`, không sửa registry. Chạy lại: `python -P build_source_ledger.py`; thêm `live_recheck.py` và `check_binaries.py` khi cần kiểm trực tiếp.
