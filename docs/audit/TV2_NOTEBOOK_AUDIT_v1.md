# TV2-01 — JUPYTER NOTEBOOK QUALITY AUDIT v1

Ngày kiểm toán: **04/12/2026**. Dự án: Red River BargeLink. Phạm vi: **AUDIT ONLY**, đọc notebook/nguồn/metadata và phân tích tĩnh; **không thực thi cell**, không thu web, không chạy producer/pipeline, không sửa notebook/code/dữ liệu/output/manifest/hash lịch sử. Báo cáo này là file duy nhất được tạo cho tác vụ.

## 1. Executive Summary

**Chưa đủ điều kiện nghiệm thu bộ notebook.** Không nên viết lại cả bộ: phần lớn notebook chi tiết đã có cấu trúc và phép kiểm hữu ích, nhưng revision được lưu có lỗi thực thi, bằng chứng QA không cùng trạng thái và một số phép kiểm chưa kiểm đúng điều được tuyên bố.

### 1.1. Phạm vi và hai lớp kiểm kê

- Git hiện tại: **`main`, HEAD `1c901399d46e9fe8e0e5bed31697d43496459a29`**. Không chuyển nhánh. Stash giữ nguyên `d8dcb7c0a1b5d724b8a8fb6d11642a08fae91218`. Trước audit có `scratch/` untracked; không đụng tới.
- **Working tree/main có 1 notebook TV2**: `notebooks/TV2_Logistics_Data_Research_v1.ipynb`. `notebooks/tv2_research_workflow/` chỉ còn `__pycache__/`, không có 14 file notebook, README, requirements hoặc helper nguồn. Cache `.pyc` không thay thế mã nguồn.
- **Git có 14 notebook chi tiết** ở commit **`47dbb401d2aea2d2c60374c15da26a995a5a87a5`**, reachable từ `test/optimizer-f5-base-audit` và remote-tracking branch cùng tên. Commit trước là `62909c61c08dc394ae15adb1df740044174d5304`.
- Do đó kiểm toán được **15 định danh notebook = 1 file hiện hữu + 14 Git blobs**, **không phải 15 file chạy được trong checkout hiện tại**. 14 bản lịch sử được đọc bằng `git show`, không checkout/restore/chép ra workspace. Chúng được đánh giá nội dung để không bỏ sót công việc đã làm.
- `rg --files --hidden` với loại trừ `.git`, dependency/vendor/venv/cache và `git ls-files --cached --others --exclude-standard '*.ipynb'` đều chỉ tìm thấy notebook tổng hợp ở cây nguồn hiện tại. Worktree F5 không có notebook tracked thuộc phạm vi này. Không tính bản sao cache hoặc notebook của thư viện bên thứ ba.

### 1.2. Kết quả tổng hợp và cách đếm

| Chỉ tiêu | Kết quả | Ý nghĩa |
|---|---:|---|
| Định danh được đọc và kiểm toán | 15 | Có ghi rõ nguồn working tree/Git cho từng file |
| Notebook hiện có trong checkout `main` | 1 | Thiếu 14 file chi tiết và helper để bàn giao từ nhánh này |
| PASS hoàn chỉnh/nghiệm thu hiện tại | **0** | Không có kết luận chạy lại thành công trong phiên AUDIT ONLY |
| FAIL về chất lượng nội dung/trạng thái lưu | **4** | Tổng hợp; 02, 03, 04 có error output lưu |
| PARTIAL về chất lượng nội dung/kiểm tra | **4** | 08, 09, 12, 14 |
| NEEDS_EXECUTION về nghiệm thu | **7** | 01, 05, 06, 07, 10, 11, 13; nội dung cốt lõi tốt, chưa kiểm runtime hiện tại |
| Notebook cần bổ sung giải thích trọng điểm | **5** | Tổng hợp, 01, 07, 13, 14; xem mục 6–7 |
| Notebook có code cần sửa/bổ sung cụ thể | **5 tối thiểu** | Tổng hợp, 08, 09, 12, 14; chưa sửa trong audit |
| Notebook cần thực thi sạch trước nghiệm thu | **15** | Sau khi sửa lỗi/đưa đúng bộ vào môi trường riêng được cho phép; không chạy trong phiên này |

Ba trạng thái chất lượng cuối **4+4+7=15** là phân loại nội dung của 15 bản đã đọc. Lớp **availability** được xét riêng: 14 Git-only notebook đều **FAIL khả năng bàn giao từ `main`**; không cộng thêm 14 vào tổng 15. `NEEDS_EXECUTION` còn áp dụng như một điều kiện nghiệm thu cho cả các file FAIL/PARTIAL, không phải số file đã chạy.

### 1.3. Vấn đề ưu tiên

1. **P0 — Checkout không chứa bộ được mô tả**: không thể bàn giao “15 notebook” từ `main` hiện tại.
2. **P0 — Output cũ lẫn error mới**: 02–04 lưu `ModuleNotFoundError: No module named 'pyproj'`, các cell sau lỗi có `execution_count=null` nhưng vẫn giữ bảng/output PASS. README/QA báo PASS 13 notebook không đại diện revision này.
3. **P0 — Notebook tổng hợp trình bày kết quả sai/misleading**: filter phí rỗng; biểu đồ capacity lệch nhãn; thành phần time hardcode; profile xe tự mô tả khác dữ liệu `UNKNOWN`; gán trọng tải Nam Dương54 sang98 trong Markdown.
4. **P1 — Guard chưa đúng phạm vi**: 08 chỉ kiểm 16 dòng để nói actual MISSING; 09 chưa gọi lại `check_trip` cho kết quả capacity; 12 chưa đối chiếu toàn bộ tập field mapping; 14 chưa đủ portable và chỉ trình bày ledger QA đã lưu.

## 2. Notebook Inventory

### 2.1. Quy ước nguồn, cell và thư viện

- **W**: file trong working tree hiện tại. **G**: Git blob ở commit `47dbb401d2aea2d2c60374c15da26a995a5a87a5`, cùng đường dẫn dự kiến nhưng không hiện hữu trên `main`.
- Chỉ số `cell N` trong báo cáo đếm **từ 1**, gồm cả Markdown và code. Ví dụ `02-11` là `id` cell, không phải `execution_count`.
- **L0** của notebook tổng hợp: `os`, `sys`, `pathlib`, `json`, `pandas`, `numpy`, `matplotlib.pyplot`, `IPython.display`.
- **L1** của 01–13: `pathlib`, `sys`, `json`, `pandas`, `IPython.display`, helper `workflow_support`. Helper còn dùng `ast`, `hashlib`, `importlib`, `io`, `subprocess`, `zipfile`, matplotlib theo nhu cầu. Nó thêm `data/` và `data/road_routing/` vào `sys.path`; imports gián tiếp phải được tính là dependency.
- `source_metadata()` và `profile()` của helper có trình bày cột/kiểu/missing/trạng thái; đây là phần làm tốt nên giữ lại. `check()` ghi kết quả và raise khi điều kiện sai; việc 01–13 không dùng cú pháp `assert` trực tiếp **không có nghĩa không có validation**.

| ID | File | Nguồn | Markdown | Code | Mục tiêu/gói | Thư viện bổ sung ngoài L1 | Execution/output đã lưu |
|---|---|---|---:|---:|---|---|---|
| N0 | `notebooks/TV2_Logistics_Data_Research_v1.ipynb` | W | 23 | 12 | Tổng quan 11 phần TV2 | L0 | count 1–12; không error lưu; kernel metadata 3.13.5; chỉ 1 assert kiểm thư mục |
| N01 | `notebooks/tv2_research_workflow/01_Source_Collection.ipynb` | G | 17 | 8 | Source Collection/evidence | Không thêm trực tiếp | count 1–8; 4 check PASS lưu; metadata 3.13.5 |
| N02 | `notebooks/tv2_research_workflow/02_Logistics_Locations.ipynb` | G | 17 | 8 | Logistics Identity | `normalize_locations` → bs4; `research_routes` → pyproj/networkx/numpy | count 1–5 rồi null; lỗi pyproj tại cell12, id02-11; bảng PASS6 vẫn lưu phía sau |
| N03 | `notebooks/tv2_research_workflow/03_Road_Routing.ipynb` | G | 17 | 8 | Road Routing | matplotlib; `research_routes` → pyproj/networkx/numpy | count 1–4 rồi null; lỗi pyproj cell9/id03-08; PASS4 cũ còn lưu |
| N04 | `notebooks/tv2_research_workflow/04_Road_Access.ipynb` | G | 15 | 7 | Road Access | `road_access` → `research_routes` → pyproj | count 1–4 rồi null; lỗi pyproj cell9/id04-08; PASS4 cũ còn lưu |
| N05 | `notebooks/tv2_research_workflow/05_Road_Price_Eligibility.ipynb` | G | 15 | 7 | Road Price/eligibility | `collections.Counter`, `road_price` | count 1–7; PASS3 lưu; metadata 3.11.17 |
| N06 | `notebooks/tv2_research_workflow/06_Handling_Cost.ipynb` | G | 15 | 7 | Handling Price | `handling_price` | count 1–7; PASS3 lưu |
| N07 | `notebooks/tv2_research_workflow/07_Barge_Transportation_Cost.ipynb` | G | 15 | 7 | Barge Price | `barge_price` | count 1–7; PASS3 lưu |
| N08 | `notebooks/tv2_research_workflow/08_Schedule_Transit_Time.ipynb` | G | 15 | 7 | Schedule & Time | `schedule_time` | count 1–7; PASS4 lưu |
| N09 | `notebooks/tv2_research_workflow/09_Barge_Capacity.ipynb` | G | 15 | 7 | Capacity | `capacity` | count 1–7; PASS8 lưu |
| N10 | `notebooks/tv2_research_workflow/10_Cost_Model_Sensitivity.ipynb` | G | 17 | 8 | Cost Model | matplotlib, `cost_model`/Decimal | count 1–8; PASS8 lưu |
| N11 | `notebooks/tv2_research_workflow/11_Provenance_Validation.ipynb` | G | 15 | 7 | Provenance Recovery | hashlib/zipfile qua helper | count 1–7; PASS4 lưu |
| N12 | `notebooks/tv2_research_workflow/12_F5_Data_Contract.ipynb` | G | 15 | 7 | Data Contract | `jsonschema.Draft202012Validator`, `data_contract`/Pydantic, worktree F5 | count 1–7; PASS17 lưu |
| N13 | `notebooks/tv2_research_workflow/13_Approved_Research_Dataset.ipynb` | G | 19 | 8 | Research Dataset + TV1 Scenario Inputs | `csv`, `io`, `importlib.util`, `research_dataset`, `export_base.py` | count 1–8; PASS18 lưu; có thông báo ROOT_PRODUCER_BLOCKED |
| N14 | `notebooks/tv2_research_workflow/14_Source_and_Coordinate_Ledger.ipynb` | G | 16 | 10 | Sổ nguồn/tọa độ, nguồn bổ sung04/12 | pandas, json, pathlib, matplotlib; `display` từ môi trường IPython | count 1–10; không error lưu; 7 assert trực tiếp; metadata 3.13.5 |

Toàn bộ 15 bản đọc được là nbformat JSON, code cells phân tích được bằng `ast.parse`; không phát hiện code cell rỗng hoặc SyntaxError. Đây là **PASS cú pháp tĩnh**, không phải PASS thực thi/thuật toán.

### 2.2. Đầu vào/đầu ra và schema

Prefix dưới đây đều là `data/research/`, trừ khi ghi khác:

| Alias | Gói phiên bản |
|---|---|
| identity | `identity-routing-v1-2026-11-22` |
| access | `road-access-v1-2026-11-23` |
| road | `road-price-v1-2026-11-23` |
| handling | `handling-price-v1-2026-11-22` |
| barge | `barge-price-v1-2026-11-23` |
| time | `schedule-time-v1-2026-11-23` |
| capacity | `capacity-v1-2026-11-23` |
| cost | `cost-model-v1-2026-11-23` |
| recovery | `provenance-recovery-v1-2026-11-24` |
| contract | `data-contract-v1-2026-11-24` |
| dataset | `research-dataset-v1-2026-11-24` |
| proposal/signoff | `tv1-scenario-inputs-v1-2026-11-24` / `tv1-scenario-signoff-v1-2026-11-24` |
| BASE | `dataset/runs/base-control-approved-v1-2026-11-24` |

**OUTPUT** trong các notebook chi tiết là artifact producer **đã tồn tại**, được đọc/đối chiếu, không phải file notebook vừa ghi. Output mới của notebook là bảng/check/biểu đồ trong bộ nhớ và output cells. Không đòi notebook phải ghi lại CSV để đạt tiêu chí Output.

| ID | Input chính, ngoài helper và manifests | Artifact đối chiếu/output |
|---|---|---|
| N0 | `identity/nodes.csv`, `routes.csv`; `handling/fees.csv`; `road/prices.csv`, `reference_prices.csv`; `barge/tariffs.csv`; `cost/scenario_results.csv`; `time/scenario_times.csv`; `capacity/capacity_scenarios.csv`, `vessel_references.csv`; `access/route_access.csv`, `alternative_routes.csv`; audit `provenance_38.csv`; `contract/mapping.csv`; `signoff/signoff.csv` | Bảng/biểu đồ tổng hợp; không xuất file và không đối chiếu hash khi đọc CSV |
| N01 | `road/sources.csv`, `handling/sources.csv`, `barge/sources.csv`, `time/sources.csv`, `capacity/source_documents.csv` và evidence được tham chiếu | `road`, `handling`, `barge` → `source_registry.csv`; bảng catalog/digest |
| N02 | `identity/nodes.csv`, `endpoint_comparison.csv`, `selection.json`; `data/raw/kcn_bac_ninh_cu.csv`, dữ liệu normalization và `data/processed/locations.csv` | `identity/nodes.csv`, `endpoint_comparison.csv`; kết quả build/load_selection trong bộ nhớ |
| N03 | `identity/nodes.csv`, `snaps.csv`, `routes.csv`, manifest và proof edge JSON | `routes.csv`, `routes_exclude_explicit_no_private.csv`; bảng continuity/Σlength và chart OD |
| N04 | `access/route_access.csv`, `alternative_routes.csv`, `turn_checks.csv`, `vehicle_profiles.json`; proof routing | `alternative_routes.csv`, `restricted_edges.csv`, `turn_checks.csv`; mẫu classify |
| N05 | `road/reference_prices.csv`, `identity/nodes.csv`, `routes.csv` | `road/prices.csv`, `reference_prices.csv`, `data_gaps.csv`; rejection reasons |
| N06 | `handling/fees.csv`, `event_mapping.csv`, `fuel_tiers.csv`, `facts.json` | `fees.csv`, `event_mapping.csv`, `data_gaps.csv`; bảng VAT/event |
| N07 | `barge/tariffs.csv`, `scenario_candidates.csv`, `cost_boundaries.csv`, `facts.json`, manifest.as_of_local | Cùng ba CSV; temporal_status/candidate flags |
| N08 | `time/road_times.csv`, `actual_schedule.csv`, `scenario_times.csv`, `time_components.csv`, `model_config.json` | Cùng bốn CSV; evaluate/ledger mẫu và bảng 288 ca |
| N09 | `capacity/vessel_references.csv`, `actual_capacity.csv`, `capacity_scenarios.csv`, `capacity_checks.csv`, config | `capacity_scenarios.csv`, `capacity_checks.csv`, `lot_reconciliation.csv`; đọc thêm `allocation_time_checks.csv` |
| N10 | `cost/scenario_results.csv`, `cost_breakdown.csv`, `sensitivity.csv`, config; handling/fees, barge/tariffs+candidates | Cùng ba CSV; bảng A_D/A_M/K, sensitivity và chart FX |
| N11 | `recovery/recovery_catalog.csv`, `fresh_fact_reassessment.csv`, manifests, inventories, ZIP; BASE manifest; barge candidates | Bảng digest workspace/archive, `evidence_lineage.json`, recovery CSV |
| N12 | `contract/mapping.csv`, `source_field_mapping.csv`, `f5-input.schema.json`, `f5_source_lock.json`; BASE payload/wrapper/preparation và source F5 thực | Mapping, JSON Schema và Pydantic/sidecar validation |
| N13 | Proposal shipments, signoff; BASE payload/wrapper/decision/preparation/source_lock/cost ledger; 9 bộ dữ liệu | `BASE/f5_input.json`, `preparation.json`, lineage/prechecks/ledger; `dataset/source_catalog.json` |
| N14 | `source_ledger/{source_ledger,registry_row_checks,evidence_sha256_check,live_recheck,binary_recheck,visual_verification,coordinates_ledger}.csv`, `audit_summary.json`, `research_additions_2026-12-04.csv` | Bảng tier/QA/sources/coordinates, bản đồ và danh sách gaps; không tự tải web trong cell |

## 3. Detailed Review — A đến H cho từng notebook

Trong phần này, PASS ở A–H chỉ có nghĩa **có nội dung/bằng chứng tĩnh đủ cho thành phần đó**, không suy ra notebook chạy được. `G: NEEDS_EXECUTION` không phủ nhận các phép kiểm đã được viết đúng. Lỗi đã thấy trong output/cấu trúc được ghi FAIL ngay, không đợi chạy lại mới ghi nhận.

### N0 — TV2_Logistics_Data_Research_v1.ipynb — FAIL

- **A Objective — PASS:** có bối cảnh, 11 tác vụ và đối tượng bàn giao; không thiếu bố cục tổng quan.
- **B Input — PARTIAL:** chỉ đường dẫn gói/cột khá đầy đủ, nhưng đọc workspace CSV trực tiếp không qua snapshot; không pin revision/hash. Các con số bối cảnh98%,25–35%,15–18%,12–20h chưa có source_id/locator/năm ngay nơi phát biểu (cell3).
- **C Data Collection — PARTIAL:** dẫn văn bản và tài liệu dự án nhưng chưa trình bày URL/accessed_at/provenance từng bảng; không phân biệt đủ số liệu bối cảnh lịch sử và dữ liệu mô hình. “Hồ sơ kiểm định thực địa” ở cell6 quá mạnh so với PENDING.
- **D Processing — FAIL:** cell13 dùng event `LIFT_TRUCK_YARD/...` và cargo `'laden'`, trong khi source dùng `YARD_TRUCK`, `BARGE_YARD_OR_TRUCK`, `SHIP_OR_BARGE_YARD` và `'LOADED_DRY'`. Kết quả rỗng đã lưu, rồi bảng phí hardcode vẫn được trình bày như phân tích dữ liệu.
- **E Methodology — PARTIAL:** công thức Δ=K−G+U tốt; chưa nối đủ assumptions/scenario vào hình. Cell22 dùng thành phần hardcode không khớp `time/model_config.json`; cell24 nói gross phục vụ R2 nhưng MILP F5 hiện chỉ kiểm TEU, gross là precheck bên ngoài.
- **F Output — FAIL:** cell25 dùng thứ tự `unique()` LOW/BASE/HIGH cho nhãn, còn giá trị `groupby()` mặc định BASE/HIGH/LOW: biểu đồ gắn lần lượt48/72/24TEU và1000/1600/400t cho nhãn LOW/BASE/HIGH, trái bảng nguồn24/48/72TEU và400/1000/1600t. Cell16 còn gộp giá minh họa feeder40ft1,2triệu với giá kéo cảng để lấy mean.
- **G Validation — FAIL:** chỉ assert thư mục tồn tại; thiếu assert filter không rỗng, align label/value, unit/scope price, hash và so chart với model. count1–12 không chứng minh những kết quả này đúng.
- **H Conclusion — PARTIAL:** giữ32MISSING và logistics_ready=false là đúng. Cần sửa “khảo sát thực địa”, profiles xe tự gán, Nam Dương98 chưa có DWT, “BASE thực tế” và đề nghị lấy báo giá doanh nghiệp trái phương án nghiên cứu không phỏng vấn. Phải phân biệt signoff cũ BLOCKED với BASE sau đó đã approved research.

**Sửa ưu tiên:** cell13/16/22/25 và diễn giải cell3/6/18/21/23/24/27/35. Không cần viết lại bố cục 11 phần.

### N01 — 01_Source_Collection — NEEDS_EXECUTION

- **A — PASS:** giải quyết có nguồn/evidence nào trước khi lấy tham số logistics.
- **B — PASS:** catalog5nhóm, schema/missing qua `profile`, input/output rõ.
- **C — PARTIAL:** URL/accessed_at/quote/evidence/digest được đọc, phân biệt nguồn với báo giá đúng OD. Cần liên kết N14 để biết PDF/visual mới và phân biệt mốc thu thập cũ với lần recheck04/12.
- **D — PASS:** concat theo bundle, fillna chỉ metadata/string; không bù missing price bằng0.
- **E — PASS:** dùng khóa phiên bản+doc/source ID và snapshot đúng digest, không suy SHA chứng minh giá áp dụng.
- **F — PASS:** catalog, evidence_checks, registry và số dòng/cột có code thực, không cần thêm chart trang trí.
- **G — NEEDS_EXECUTION:** có4check lưu. Check digest chỉ áp dụng cho hàng `expected_present`; cần nêu coverage, không gọi mọi evidence đã xác thực nếu hàng thiếu expected. Không thực thi mới.
- **H — PASS:** giới hạn nguồn/scan/không phỏng vấn và bước sang eligibility rõ; bổ sung liên kết tới lớp nguồn mới thay vì thay source flags lịch sử.

### N02 — 02_Logistics_Locations — FAIL (trạng thái lưu)

- **A — PASS:** tách cơ sở/cổng/bến/reference access để tránh sai OD.
- **B — PASS:** raw→normalized→selection→nodes, khóa và CRS có mô tả.
- **C — PASS:** hồ sơ quyết định/registry/selection được dẫn; không tự dựng accessed_at.
- **D — PASS về code tĩnh:** gọi `normalizer.build()` và `load_selection()`, đối chiếu bản saved, kiểm12ID/PENDING/KCN005II-C. Không chạy chúng trong audit.
- **E — PASS:** NFC/khoảng trắng, EPSG:4326 và khác biệt research approval/verification.
- **F — PARTIAL:** bảng phía sau lỗi là output cũ, không chứng minh build hiện tại hoàn tất.
- **G — FAIL:** cell12/id02-11 count5 lưu lỗi thiếu pyproj khi import `research_routes`; cell15/19/22 countnull nhưng vẫn có output, kể cả PASS6 ở cell22. Chưa thể chấp nhận validation của revision này.
- **H — PASS nội dung:** connector/quyền cổng chưa xác nhận, không nhầm nghiên cứu với vận hành.

**Không kết luận cần sửa thuật toán:** requirements lịch sử đã khai báo pyproj; trước hết dùng đúng environment và kernel rồi tái chạy bản sao an toàn.

### N03 — 03_Road_Routing — FAIL (trạng thái lưu)

- **A — PASS:** khoảng cách có proof để nghiên cứu, không tự xác nhận xe container.
- **B — PASS:** nodes/snaps/routes/manifest/edgeproof rõ; đúng hai gate.
- **C — PASS:** OSM/PBF/graph và SHA phiên bản được dẫn; cần giữ bản đúng hash ngoài Git khi tái định tuyến.
- **D — PASS về thiết kế:** kiểm liên tục u→v, Σlength_m/1000,16OD; đây là audit path, không phải chạy lại Dijkstra.
- **E — PASS:** reverse tree, EPSG:32648, hướng/key, không cộng connector, giới hạn turn relations nói rõ.
- **F — PARTIAL:** bảng proof/chart sau lỗi không có execution_count mới.
- **G — FAIL:** cell9/id03-08 count4 lỗi pyproj; cell12/15/19/22 countnull vẫn còn output, có PASS4 cũ. Metadata3.13.5 khác môi trường QA3.11.17.
- **H — PASS:** không khẳng định tối ưu toàn graph/giấy phép thực, có hướng phục hồi graph.

### N04 — 04_Road_Access — FAIL (trạng thái lưu)

- **A — PASS:** kiểm context cấm/UNKNOWN trước mô phỏng.
- **B — PASS:** route/profile/turn/edge và `vehicle_profiles.json` có thật.
- **C — PASS:** nói rõ OSM là snapshot, không phải biển báo hiện hành.
- **D — PASS phạm vi mẫu:** gọi classifier trên edge maxweight có thật; đọc32profile/16OD và giữ trạng thái vận hành.
- **E — PASS:** hierarchy hgv, conditional, gross cả tổ hợp, width khác maxwidth, turn đơn giản so với via-way được phân biệt.
- **F — PARTIAL:** chỉ sample classify và bảng saved, không tái search graph; đúng nếu giữ phạm vi hẹp này.
- **G — FAIL:** cell9/id04-08 lỗi pyproj; cell12/16/19 countnull giữ output/PASS4 cũ. `implementation('road_access',...)` vẫn import `research_routes` dù không đọc graph.
- **H — PASS:** giữ NEEDS_VERIFICATION và connector/turn/giờ/giấy phép chưa đủ.

### N05 — 05_Road_Price_Eligibility — NEEDS_EXECUTION

- **A — PASS:** ngăn giá tham khảo bị biến thành báo giá xuất đúng OD.
- **B — PASS:** reference prices, identity/routing và OUTPUT32slot rõ.
- **C — PASS:** có producer/parser/evidence và nguồn ngày/hiệu lực, không đảo chiều giá.
- **D — PASS:** thực sự gọi `build_prices`/`validate_prices`, so từng trường với saved32rows; Counter rejection không điền giá.
- **E — PASS:** OD/EXPORT/loaded dry/đơn vị/VAT/all-in và chính sách missing được giải thích.
- **F — PASS:** bảng rejection và prices/data_gaps có giá trị, không cần thêm chart.
- **G — NEEDS_EXECUTION:**3checks lưu hợp lý: tái tạo rows, price vẫn trống, auto_include=false. Cần fresh run trên revision sẽ bàn giao.
- **H — PASS:** BOT, vỏ/depot, chiều, terminal và feeder chưa có giá thực được giữ; không kết luận vận hành.

### N06 — 06_Handling_Cost — NEEDS_EXECUTION

- **A — PASS:** chọn đúng event, không cộng mọi dòng biểu phí.
- **B — PASS:** facts/fees/event_mapping/fuel_tiers, unit và VATbasis có cột.
- **C — PASS:** locator trang/dòng/cột và scan/manual hạn chế được phân biệt với quote text tự động.
- **D — PASS:** `build_fee_rows(facts)` so mọi record/field; không chỉ in report.
- **E — PASS:** cột VAT8/10 là lựa chọn thay thế, inclusive/exclusive và hướng/bên trả có giải thích.
- **F — PASS:** bảng fees/VAT/events/validation metadata rõ. Không có yêu cầu phải thêm chart vào notebook này.
- **G — NEEDS_EXECUTION:**3checks lưu cho equality/unique/auto_include; quote_verification được đọc từ JSON cũ là evidence lịch sử, không phải scan QA mới.
- **H — PASS:** không tự xác nhận payer/bundle/thuế/hiệu lực pháp lý hiện hành.

### N07 — 07_Barge_Transportation_Cost — NEEDS_EXECUTION

- **A — PASS:** cước carrier không là thuê tàu và không chứng minh chuyến đang chạy.
- **B — PASS:** tariffs/candidates/boundaries/facts/as_of đầy đủ, giá USD/container.
- **C — PARTIAL:** nói nguồn chỉ web extract/rawPDF chưa hoàn tất là mô tả đúng bộ gốc, nhưng N14 đã có live_evidence mới. Cần ghi rõ hai lớp và ngày as_of, tránh đọc là tình trạng hiện tại toàn dự án.
- **D — PASS:** `temporal_status` tái tính theo as_of đóng băng, không dùng ngày hôm nay; giữ candidates không duyệt tự động.
- **E — PASS:** tax-inclusive không gán thuế suất, không tạo FX/VND/fixedcharter thiếu căn cứ.
- **F — PASS:** bảng thời hạn/trạng thái/boundaries là output phù hợp.
- **G — NEEDS_EXECUTION:**3checks lưu, cần fresh run; không kéo lại PDF/web trong phiên nghiệm thu offline.
- **H — PASS:** lịch/booking/quyền dịch vụ/bundle còn thiếu, không coi carrier tariff phổ quát.

### N08 — 08_Schedule_Transit_Time — PARTIAL

- **A — PASS:** kiểm trước deadline bằng event timeline, không suy giờ từ km.
- **B — PASS:**16roadtime,actual_schedule,288scenario,components và config.
- **C — PASS:** tách actual MISSING, nguồn quảng bá và quy tắc HICT khỏi fixture ETD.
- **D — PASS:** gọi `timing.evaluate` cho các dòng và so kết quả; ledger BASE cho thấy công đoạn không chồng lấn.
- **E — PASS:** receive≤cutoff/close, loading≤ETD, planned≤deadline; thiếu chuyến thì giữ tổng/CY trống.
- **F — PASS:** bảng kết quả/ledger có ích và không cần graph mới.
- **G — PARTIAL:** cell12 ghi `check('Actual road time giữ MISSING', rows(...).shape[0] == 16)`. **Có16dòng không chứng minh bất kỳ cột status/value nào là MISSING**; dữ liệu bị điền giờ thật sai vẫn có thể pass. Cần thêm kiểm giá trị/status thật và actual_schedule ETD/ETA/cutoff; giữ phép evaluate hiện có.
- **H — PASS:** không suy tần suất thành ETD, chưa có SI/VGM/booking/thời gian đo thực.

### N09 — 09_Barge_Capacity — PARTIAL

- **A — PASS:** kiểm TEU và gross theo từng chuyến, không gộp tuần.
- **B — PASS:** có vessel/actual/scenario/checks/lot_reconciliation/time_checks.
- **C — PASS:** không gán DWT thành cargo allowance và không khẳng định inventory booking.
- **D — PASS một phần:** thực sự tính `derive_available` theo scenario, so per-trip fields và kiểm n20+2n40.
- **E — PASS:** nominal/operational/available được tách, thiếu gross không thành0.
- **F — PASS:** chart available TEU và bảng results/gross phản ánh đúng phạm vi dữ liệu.
- **G — PARTIAL:** `implementation(...,'check_trip')` chỉ hiển thị source. Notebook **không gọi `check_trip` để tái tạo từng capacity_result/gross/failure reason/time link**; chỉ kiểm tổng TEU và cờ logistics_ready. Không được đọc8check PASS là đã kiểm toàn bộ oversize/overweight/incomplete.
- **H — PASS:** booking/current vessel/bayplan/luồng/mùa còn thiếu và synthetic được nói rõ.

### N10 — 10_Cost_Model_Sensitivity — NEEDS_EXECUTION

- **A — PASS:** chênh cước xe cần đạt để bù phần ngoài xe, không bịa actual total.
- **B — PASS:** scenario_results/breakdown/sensitivity/config và phí nguồn liên quan.
- **C — PASS:** FrozenSources truy đúng phiên bản, không lấy root drift làm giá thật.
- **D — PASS:** gọi `evaluate`, đối chiếu K theo cỡ/scenario, rồi tái tính từng Delta sensitivity bằng Decimal.
- **E — PASS:** Δ=K−G+U, VAT/FX/bundle/referenceprice, gross không cộng thuế hai lần và sharedcost conditional rõ.
- **F — PASS:** chart FX có filter origin/scenario/axis, không lẫn mọi OD/kịch bản.
- **G — NEEDS_EXECUTION:**8check lưu; cần fresh kernel/hash inputs; các tổng actual trống là hành vi đúng.
- **H — PASS:** không kết luận đa phương thức luôn rẻ; bundle/payer/thuế/cước xe chưa xác minh.

### N11 — 11_Provenance_Validation — NEEDS_EXECUTION

- **A — PASS:** phân biệt workspace khác byte với archive đúng hash.
- **B — PASS:** inventories/ZIP/recovery catalog/BASE manifest có thẩm quyền rõ.
- **C — PASS:** ZIPmember/source recovery và lịch sử Git được phân biệt; timestampZIP không là ngày thu thập.
- **D — PASS:** tính SHA từng member, so file workspace, đọc barge header theo source view có digest và kiểm manifestBASE.
- **E — PASS:** không sửa expectedhash, EOL restoration trong bộ nhớ chỉ chấp nhận khi đúng SHA.
- **F — PASS:** bảng MISSING/MATCH/DIFFERENT, archive_status và evidence_lineage phù hợp.
- **G — NEEDS_EXECUTION:**4check lưu; trạng thái workspace là kết quả theo thời điểm, không được giữ “PASS forever”. Từng khác biệt phải hiện ra thay vì sửa source chỉ để xanh.
- **H — PASS:** hash không chứng minh quote/giá/quyềnxe; graph/PBF cần đúng snapshot riêng khi routing.

### N12 — 12_F5_Data_Contract — PARTIAL

- **A — PASS:** giữ contract hiện hữu, không tạo schema F5 khác.
- **B — PASS:** mapping53/source columns225, JSONschema, source_lock, real Pydantic và sidecar được dẫn.
- **C — PASS:** schema lấy từ code thật, worktree và source lock phải tồn tại đúng SHA.
- **D — PASS:** JSON Schema + real F5Input + `validate_research` được gọi, không chỉ đọc report.
- **E — PASS:** per-container/per-trip/whole-lot emissions/bps/UTC/fullpairs/bundle/UNKNOWN nói đúng.
- **F — PASS:** mapping/bindings và validation có output rõ.
- **G — PARTIAL:** mapping thực dùng `rows(..., archived=False)` và chỉ kiểm `f5_path.is_unique`; mapping thiếu một requiredfield vẫn unique và có thể qua. Cần so toàn bộ tập leafpaths/schema và số53/225, so mapping workspace với bản khóa; không sửa contract hay validator để bỏ qua drift.
- **H — PASS:** SOURCE_DATA khác synthetic, ROAD deadline/gross ngoài MILP và risk/CO₂ chưa calibrated được giữ.

### N13 — 13_Approved_Research_Dataset — NEEDS_EXECUTION

- **A — PASS:** nối TV2 với quyết định TV1, không nhầm staging template BLOCKED với approvedrun.
- **B — PASS:** đọc proposal/signoff và actual BASE payload/wrapper/decision/preparation/source_lock đầy đủ trong code; INPUTS đầu mục chưa liệt kê hết nhưng có bổ sung rõ trong body.
- **C — PASS:** ràng buộc từng source digest, ZIP/Git/in-memory EOL view; không override ROOT/REC/guards.
- **D — PASS:** gọi `prepare(request,tables)` và `reconcile_costs`; so payload/preparation/ledger, không chạy writer/solver.
- **E — PARTIAL cho TV1ScenarioInputs:** có tổng16/25/38 và đọc assumptions/decision, nhưng chưa giải thích/tái tạo từng nhóm seed, lot generation, risk200/800/1400, penalty, CO₂, β/K/ε từ producer TV1. Đây là khoảng trống hướng dẫn của gói thứ14, không yêu cầu tạo thêm notebook.
- **F — PASS:** payload cuối, prechecks, lineage và176event ledger được nối rõ; giữ actual nguồnMISSING.
- **G — NEEDS_EXECUTION:**18check lưu. Cell16 output ghi **`ROOT_PRODUCER_BLOCKED: Recovery package mismatch: acquisition.json`**: chỉ prepare/ledger trên source view đúng hash qua, **full sources/exporter/CLI không qua root**. Cần giữ hai trạng thái riêng, không báo full pipeline PASS.
- **H — PASS:** synthetic assumptions không thành giá/lịch/bookings thật; capacity dư/two trips và phạm vi solver độc lập nói rõ.

### N14 — 14_Source_and_Coordinate_Ledger — PARTIAL

- **A — PASS:** đầu mối tra50URL/coreledger,12điểm và nguồn ứng viên mới.
- **B — PARTIAL:** header/unit/nguồn có trong CSV và links; `H=next(...)` chỉ tìm3candidate theo CWD, không ancestor search. Mở từ `E:/DATTSM/notebooks` sẽ không tìm thấy `notebooks/tv2_research_workflow/source_ledger`, dẫn StopIteration; từ repo root hoặc thư mục workflow có thể tìm được trên nhánh có bộ file.
- **C — PARTIAL:** có URL/accessed_at/quote/hash/live/visual evidence và ghi mới chỉ là ứng viên. Nhưng notebook đọc **các kết quả recheck đã lưu**, không tự thực hiện web/visual QA. Cần làm rõ thời điểm/phạm vi từng tầng và nguồn khoa học mới ở mục10 chưa nằm trong50URL core; câu “không có nguồn học thuật” phải giới hạn cho coreledger.
- **D — PASS phạm vi trình bày:** đọc/bổ sung nhãn tier/filter/so cờ đã lưu, không sửa registry gốc hoặc tọa độ.
- **E — PARTIAL:** tier không thay thế applicability. Cần gắn view workspace khácSHA với recovered_originals đã chứng minh được byte, tránh hiểu4HTMLdrift là không có bản phục hồi hợp lệ.
- **F — PASS:** map tọa độ/table source/gaps/research additions đầy đủ; không cần thêm chart trang trí. Nguồn mới trong live_evidence không tự nâng approved_for_model của gói cũ.
- **G — PARTIAL:**7assert và count1–10 lưu nhưng không gắn executionlog/digest với QA13notebook. Assertion số quoteFAIL đúng2 dễ giòn khi ledger phiên bản khác; bảng SHA/livestatus chỉ được đọc, chưa đối chiếu hash của chính CSV/retrieval ledger đang dùng trong notebook.
- **H — PARTIAL:** có hạn chế rõ và flags PENDING/false; cần kết luận riêng về core vs additions, unresolved gaps và handoff. Hướng dẫn mục9 chạy build/live/check_binaries là **writer/network**, không được áp dụng cho lần nghiệm thu chỉ-đọc này.

## 4. Technical Quality

### T01 — Thiếu bộ source trên nhánh hiện tại — P0 / FAIL

Không có `workflow_support.py`, requirements và14ipynb ở working tree; 01–13 đều import helper đó. Không thể dùng cached bytecode để khẳng định tái lập. Git objects có đủ để **đọc và audit**, không phải quyền tự chuyển nhánh/khôi phục vào `main`. Cần người phụ trách chốt revision/bộ bàn giao trong tác vụ riêng.

### T02 — Error output và PASS output trộn lẫn — P0 / FAIL

| Notebook | Cell lỗi / execution_count | Cell sau lỗi có countnull nhưng output vẫn lưu |
|---|---|---|
| N02 | cell12/id02-11/count5; ModuleNotFoundError pyproj | 15,19,22; validation PASS6 tại22 |
| N03 | cell9/id03-08/count4; cùng lỗi | 12,15,19,22; validation PASS4 tại22 |
| N04 | cell9/id04-08/count4; cùng lỗi | 12,16,19; validation PASS4 tại19 |

`qa/verification.json`, `qa/execution.partial.json`, `qa/final_review.json` và QA_REPORT ở commit đọc đều mô tả **13notebook/96codecells/86checks PASS** của29/11. Metadata02–04 hiện3.13.5 và error output mới không phù hợp bằng chứng QA3.11.17 ấy. Điều này không phủ nhận đã từng có một lần chạy thành công, nhưng **không chứng minh revision hiện lưu hoàn tất**. N14 không nằm trong QA13 này. Không xóa error hoặc cập nhật PASS trong audit.

### T03 — Dependency và môi trường — P0 cho02–04; P1 cho bộ

- Requirements của workflow đã ghi pandas3.1.1, matplotlib3.11.2, nbformat5.11.1, nbclient0.11.0, ipykernel7.4.0, jsonschema4.26.0, pydantic2.14.4, bs44.15.0, numpy2.4.6, **pyproj3.7.2, networkx3.6.1**. Vì vậy thiếu pyproj trong output **không phải bằng chứng requirements chưa khai báo**; cần xác định kernel nào thực chạy. Không tự cài package trong audit.
- Helper dùng `hashlib.file_digest`, đòi Python≥3.11. README tổng hợp nói≥3.10 và gợi ý3.13 không mô tả đủ workflow hoặc compatibility.
- Môi trường `services/optimizer/.venv` được đọc package metadata trong audit có pandas3.0.6/numpy2.4.6/pydantic2.14.1, nhưng thiếu matplotlib/nbformat/nbclient/ipykernel/jsonschema/pyproj/networkx. Đây là **interpreter dùng kiểm tĩnh**, không tự coi là kernel notebook hoặc môi trường dự án duy nhất.
- N12/N13 phụ thuộc worktree F5 và source files đúng hash; môi trường không cần gọi solver nhưng vẫn cần Pydantic/schema. Các artifact Python/worktree không có thì phải ghi rõ điều kiện bàn giao.

### T04 — Path và hardcode — P1

- Không thấy hardcoded `E:/...` trong code notebook đã đọc; đường dẫn absolute trong **saved stdout** của N0 không phải hardcoded code.
- N0 và N01–13 dò root theo CWD/ancestors; không bảo đảm mở từ một CWD hoàn toàn ngoài repo. N01–13 thiếu root sẽ StopIteration; N0 có assert directory.
- N14 không dò ancestors, có failure mode cụ thể nêu ở detailed review. Đề xuất hỗ trợ repo root/notebooks/workflow/workingdir khác trong plan kiểm tương lai.
- Hardcode **tham số khoa học** là vấn đề khác absolutepath: N0 phí/time/profile/range phải nối nguồn hoặc gắn nhãn minh họa, không dùng như kết quả tái tính.

### T05 — Code order, biến và state — NEEDS_EXECUTION

AST tất cả code cells parse được, không cell rỗng. Các biến chính của01–13 được định nghĩa theo thứ tự trên fresh kernel; helper cung cấp globals `CHECKS`, `READS`, `BASE`, aliases. Không có bằng chứng đủ để khẳng định mọi NameError/dynamicimport đều không thể xảy ra.

`CHECKS.clear()`/`READS.clear()` không reset global `FROZEN`/`PACKAGE_AUDIT` của module đã import; chạy nhiều notebook trong cùng kernel có thể kế thừa source cache/audit state. Cần fresh kernel mỗi notebook theo README. Việc `display` ở N14 không import trực tiếp không tự là NameError trong IPython, nhưng nên làm rõ dependency notebook kernel, không hứa chạy như Python script thường.

### T06 — Biểu đồ capacity sai nhãn — P0 / FAIL (N0 cell25)

Source `capacity_scenarios.csv` có thứ tự dòng LOW,BASE,HIGH. `scenarios=df_cap.scenario.unique()` giữ thứ tự đó; `groupby('scenario').first()` sort mặc định BASE,HIGH,LOW. `bar(scenarios,teu_vals)` dùng vị trí, không align index Series theo nhãn. Kết quả code gán LOW48/BASE72/HIGH24, grossLOW1000/BASE1600/HIGH400t, trong khi nguồnLOW24/BASE48/HIGH72 và400/1000/1600t. Sửa đề xuất là reindex cùng danh sách trước vẽ và assert cặp nhãn–giá trị; **chưa sửa**.

### T07 — Filter/giá trị tham khảo thiếu scope — P0–P1 (N0 cell13/16)

- Phí filter rỗng đã hiện trong saved `text/plain` là bằng chứng trực tiếp, không cần chạy lại để xác định lỗi logic. Source48rows đều cargoLOADED_DRY, không có các eventLIFT_* trong filter.
- `reference_prices.csv` có24rows,22LINEHAUL/2SURCHARGE và nhiều đơn vị. Code `.groupby(['provider','container_ft']).mean()` không giữscope; dòngHL_SHORT_40=1.200.000 là feeder minh họa, khác TTL kéo cảng. Nó được đưa vào mean40ft so với MSC, nên cột không thể đọc là cước KCN→HICT cùng OD. Không nội suy báo giá từ mean.
- Bảng hardcode ICDnet và HICTgross không trực tiếp so khả năng tiết kiệm nếu chưa chuẩn hóaVAT/phạm vi và bên trả.

### T08 — Time/profile/vessel/methodology không nhất quán — P0–P1 (N0)

- Cell22 ROADcomponents2+3,5+1,5+1=8h trùng **tổng**BASE nhưng không đúng thành phần nguồn factory1/road_run4/queue1/drop1/buffer1. MULTIMODAL hardcode3,5+6+15+10+12=46,5h khác BASEEARLY_STANDARD47h; nguồn barge_runBASE14h, không phải10h. Không được gắn hình hardcode vào ledger thực.
- Cell23 “ROAD4,5–8h” bỏ HIGHplanned15h; bảng stored cell22 cũng hiển thịHIGH15. “39–47h BASE” trộnfixture/phương án; phải chọn rõ scenario/ready/fixture, không gộp mean các ca thiếu chuyến rồi dùng làm transit chung.
- Cell27 mô tả profile20ft3trục18–24t/profile40ft30–40t cao4,2–4,5m, trong khi `vehicle_profiles.json` có gross/height/width/length/axle/time/permission **null** cho cả hai. Không tự điền thông số này để diễn giải an toàn đường.
- Cell24 gộp NamDương54/98 cùng DWT1689t; source report/CSV chỉ54 có1689,6t,98MISSING. Không được chuyển thông số giữa tàu. DWT cũng không phải bookable gross.
- Gross của CAPACITY là kiểm ngoài F5; source contract khẳng định MILP hiện chưa có ràng buộc kgR2. Cần giữ giới hạn này trong tổng hợp.

### T09 — Validation false assurance — P1

N08 cần status/value asserts thay checkshape. N09 cần thực sự tái gọi checker cho capacity_result, gross, incomplete và time combination thay vì chỉ show source/đếmTEU. N12 cần mapping set equality/coverage thay unique-only và kiểm hash bảnmapping đọc `archived=False`. N14 nên có policy/path và pin revision/hash ledger QA, không chỉ assume số lỗi cố định.

### T10 — Internet/API/writer và output side effects

- Không phát hiện notebook cell trực tiếp gọi HTTP/API/solver hoặc ghi/xóa CSV/JSON nguồn. 01–13 dùng helper read và các producer hàm tính trong bộ nhớ; writers nằm trong main/CLI gốc không được gọi trong các cell đã đọc.
- `subprocess` trong helper chỉ dùng `git show` để lấy historical blob, không phải network. Điều kiện là Git/object lịch sử cần còn tồn tại.
- N14 **Markdown** đề nghị chạy build_source_ledger/live_recheck/check_binaries; đây là tác vụ khác có ghi output/thu mạng. Không chạy các lệnh đó dưới danh nghĩa replay read-only.
- `nbconvert --execute --inplace` trong README tổng hợp sẽ ghi notebook/output. Không áp dụng cho audit này hoặc nghiệm thu trên bản gốc chưa được cho phép.
- Matplotlib/Jupyter/import có thể tạo cache/kernel artifacts khi chạy; phương án chạy sau này phải cô lập output/cache và mount nguồn read-only, không dựa vào lời hứa “chỉ đọc” của từng cell.

## 5. Research Consistency — đối chiếu 14 gói

| Gói | Notebook chi tiết trong Git | Mức bao phủ nội dung | Lưu ý/đối chiếu |
|---|---|---|---|
| Source Collection | N01 + N14 | Có; cần nối lịch sử/recheck | N01 tập nguồn gốc; N14 là QA ledger/new candidates, không trùng tác vụ hoàn toàn |
| Logistics Identity | N02 + N14 | Có | N02 tái chuẩn hóa/lựa chọn; N14 chỉ tra tọa độ; cả hai phải giữ PENDING, không xác minh cổng thật |
| Road Routing | N03 | Có giới hạn rõ | Kiểm proof, không chạy lại Dijkstra/snap; không yêu cầu nhúng GraphML |
| Road Access | N04 | Có giới hạn rõ | ContextUNKNOWN và per-profile; N0 tự gán profiles là sai khác cần sửa |
| Road Price | N05 | Có | 32MISSING đúng; N0 meanref không thay eligibility |
| Handling Price | N06 | Có |48fees/VAT/event mapping; N0filter cần sửa, không phải producer mất dữ liệu |
| Barge Price | N07 + N14 | Có; giải thích phiên bản chưa liền mạch | Giá70/100USD có điều kiện; PDFlive mới không tự nâng flags bộgốc |
| Cost Model | N10 | Có | Decimal sensitivity/G/K/U; không có actual totals vì thiếugiáxe |
| Schedule & Time | N08 | Có, validationPARTIAL |288case/16OD;N0hardcode không phản ánh BASE |
| Capacity | N09 | Có, validationPARTIAL |24/48/72TEU và400/1000/1600t theo chuyến;N0chart/câuDWT sai |
| Provenance Recovery | N11 | Có |56archive members; root và recovered views khác nhau phải được ghi rõ |
| Data Contract | N12 | Có, coverageguardPARTIAL |53F5leaf/225sourcecolumns; schemaactual không đổi |
| Research Dataset | N13 | Có | phân biệt templateBLOCKED/approvedBASE và rootloaderBLOCKED |
| TV1 Scenario Inputs | Gộp ở N13 | **PARTIAL**, không có notebook riêng | Có proposal/signoff/decision nhưng chưa giải thích seed/risk/CO₂/policy từng nhóm đầy đủ |

**Không có gói nào hoàn toàn không được nhắc tới khi xét cả snapshot Git**. Có13nhóm có notebook tác vụ chính, nhómTV1ScenarioInputs mới phản ánh một phần qua N13; không cần tạo thêm notebook để đạt yêu cầu. **Trên checkout main**, bộ tác vụ chi tiết của cả14gói chưa có, notebook tổng hợp chỉ là lớp đọc tổng quan, không thay thế chức năng tái lập.

Các đối chiếu đúng nên bảo toàn:12nodesRESEARCH_APPROVED/PENDING/false;32roadpricesMISSING; MSCUSD70/100 không tự thành charter; BASE16lô/25container/38TEU, hai chuyến synthetic; schema f5-offline.1. Notebook tổng hợp đọc signoff cũ có EXPORTBLOCKED nhưng phần cuối nói handover đã sẵn sàng: cần dẫn đúng decision/preparation của approvedrun, không sửa signoff lịch sử cho đồng nhất giả tạo.

Không dùng ngày04/12 để tự cập nhật effective/as_of của các gói tháng11. Việc kiểm đúng lịch sử và việc có giá/lịch hiện hành là hai câu hỏi khác nhau. Không tìm thêm nguồn ngoài repo trong audit này.

## 6. Missing Items — danh sách cụ thể

1. **Checkout/handoff**: 14 ipynb, `workflow_support.py`, README/requirements và các file ledger đi kèm chưa ở main. Chốt revision bàn giao trước khi kết luận “đủ 15”.
2. **Execution evidence cùng revision**: chưa có bằng chứng replay sạch cho 15 bản đang xét; QA chỉ gồm 13 file và không nhất quán với error outputs của 02–04. N14 chưa có trong cùng execution index.
3. **N0 code**: filter đúng event/cargo và assert không rỗng; lấy fees/FX/time từ nguồn; căn chỉnh capacity theo nhãn; lọc giá đúng scope/đơn vị; thêm kiểm hash và kết quả.
4. **N0 giải thích**: nguồn/năm của tỷ lệ bối cảnh; tọa độ pending không phải kiểm định thực địa; profile xe UNKNOWN; gross precheck ngoài MILP; DWT của Nam Dương98 còn MISSING; feasibility chỉ trong synthetic. Không yêu cầu phỏng vấn/báo giá như điều kiện nghiên cứu trái quyết định 19/10.
5. **N01/N07 metadata as-of**: liên kết N14/lớp PDF mới, nêu rõ nguồn gốc và bằng chứng bổ sung; không xóa giới hạn provenance cũ hoặc nâng source flags.
6. **N08**: kiểm cột status/value của actual road time và actual schedule, thay vì chỉ kiểm 16 dòng.
7. **N09**: tái tính `check_trip`, gross, incomplete và combined time cho từng case/chuyến; nối `lot_reconciliation` với kiểm không đếm trùng.
8. **N12**: đối chiếu toàn bộ 53 field paths và 225 source columns với schema/mapping, kiểm bytes của mapping thực đang đọc; unique-only chưa đủ.
9. **N13**: giải thích TV1 Scenario Inputs theo nhóm seed/lô/deadline/cước/risk/CO₂/policy và nguồn giả định; thêm danh sách input BASE vào bảng đầu; phân biệt pure prepare PASS với root exporter BLOCKED.
10. **N14**: tìm dữ liệu theo repo root/ancestors, pin ledger/version QA, tổng kết riêng core/additions/visual/recovered view. Không dùng output cache hoặc recheck lịch sử để tuyên bố live access hiện tại PASS.
11. **Documentation**: README/QA/execution index phải khớp 14 file chi tiết + 1 tổng hợp, kernel và digest của đúng revision. Không gắn lại hash/manifest cũ chỉ để báo xanh.

## 7. Remediation Plan — đề xuất, chưa thực hiện

### P0 — trước khi gửi bộ nghiệm thu

| File/phạm vi | Việc cần làm trong tác vụ được giao sau | Tiêu chí chấp nhận |
|---|---|---|
| Bộ `tv2_research_workflow` và nhánh bàn giao | Chốt commit/source package và cách đưa đủ file vào đúng nhánh; **audit không tự switch/merge/restore** | Người nhận có 15 notebook và helper/companions đúng revision |
| N02/N03/N04 + environment | Chọn đúng kernel pinned; xử lý thiếu pyproj; fresh-run trên bản sao, không sửa thuật toán chỉ vì ImportError | Không error; mọi cell thực chạy; bảng PASS không đến từ cell count null; QA cùng digest |
| N0 cell13/16/22/25 | Sửa filter/chart/time/scope từ nguồn; thêm assert tương ứng | Bảng phí không rỗng ngoài ý định; label–value đúng; time components đúng scenario; không trộn scope giá |
| N0 Markdown và README/QA | Đính chính giả định/profile/DWT/synthetic và tình trạng code/output | Không còn overclaim; metadata và QA mô tả đúng revision |

### P1 — trước khi kết luận chất lượng hoàn chỉnh

| Notebook/file | Cải thiện giới hạn, không viết lại phần tốt |
|---|---|
| N08 | Thêm guard MISSING/value/time cho actual road và schedule; giữ evaluate/ledger đang có |
| N09 | Gọi checker thật để so từng capacity_result/gross/failure/time; giữ derive_available và đồ thị |
| N12 | Full field coverage/schema↔mapping, source column coverage, pin mapping; giữ JSON Schema/Pydantic guard |
| N14 + helper policy | Tìm root ổn định, pin ledger/QA và không mặc định đúng 2 quote FAIL nếu khác snapshot; giữ giới hạn source flags |
| N01/N07/N13/N14 | Cùng N0 tạo 5 trọng điểm giải thích ở mục6; nối chứng cứ lịch sử và mới, không làm lại pipeline |
| README/QA_REPORT/verify_notebooks | Hỗ trợ inventory 14+1, tách static audit/fresh replay/legacy tests, kiểm error/count null/stale outputs; không dùng PASS quá khứ cho revision hiện đang lỗi |

**5 notebook cần thay/bổ sung code tối thiểu:** N0, N08, N09, N12, N14. **3 notebook có error môi trường:** N02–04, ưu tiên dependency/kernel; chưa có bằng chứng buộc sửa logic notebook của ba file này. **5 notebook cần giải thích trọng điểm:** N0, N01, N07, N13, N14. Các nhóm giao nhau, không cộng thành tổng số file.

### P2 — cải thiện trải nghiệm và duy trì

- Làm rõ caption/cỡ/unit/net-gross và groupby mean; thêm trực quan chỉ khi giúp trả lời câu hỏi logistics. Bảng có thể tốt hơn chart.
- Có snapshot IDs/hashes/ngày kiểm ở đầu/cuối notebook, phân biệt timestamp chạy với accessed_at web.
- Cân nhắc reset source cache/audit state của helper hoặc enforce fresh kernel; tránh kế thừa state khi đọc nhiều notebook liên tiếp.
- Hướng dẫn đọc tuần tự 01→14 và mục nào dùng bàn giao TV1/TV5; không dùng raw pending CSV để seed production như dữ liệu VERIFIED.

### Kế hoạch thực thi an toàn — **chưa chạy**

1. Người phụ trách duyệt revision và phạm vi replay; không dùng audit này như lệnh chạy. Ưu tiên môi trường riêng đúng pins/Python≥3.11; không sửa venv của worktree khác.
2. Tạo bản sao cô lập trong tác vụ được cho phép; source/research/recovery/worktree F5 và Git objects read-only. Tách output/cache/kernel/tmp; ghi hash nguồn trước/sau vào **bằng chứng mới**, giữ nguyên expected historical hashes.
3. Review imports/producer helpers để chỉ gọi hàm tính trong bộ nhớ. Không gọi `main`, build writers, fetch/live_recheck/check_binaries, solver hoặc graph search. Không dùng `--inplace` vào 15 notebook gốc.
4. Fresh kernel từng notebook, thử các CWD repo root/notebooks/workflow; chặn network và source writes; lưu bản đã chạy vào output directory mới.
5. Kiểm errors/count/outputs/coverage/semantics/chart↔table/đơn vị; đối chiếu 12 nodes, 32 MISSING, 288 time cases, capacity per trip và mapping 53/225 từ nguồn đúng hash.
6. Chỉ chuyển NEEDS_EXECUTION→PASS khi output mới gắn đúng source/code/hash và không sửa nguồn. Nếu root producer bị guard chặn thì tách PASS pure prepare/ledger với FAIL/BLOCKED full pipeline, không sửa guard/hash.

## 8. Acceptance Matrix

Tên rút gọn đối chiếu inventory. Có thêm Data Collection để không bỏ tiêu chí C dù mẫu bảng chỉ liệt kê 7 nhóm nội dung. Final Status là chất lượng của bản đã đọc, **không** ghi đè gate availability của 14 bản Git-only và điều kiện replay 15/15.

| Notebook | Objective A | Input B | Data Collection C | Processing D | Methodology E | Output F | Validation G | Conclusion H | Final Status |
|---|---|---|---|---|---|---|---|---|---|
| N0 Tổng hợp | PASS | PARTIAL | PARTIAL | FAIL | PARTIAL | FAIL | FAIL | PARTIAL | **FAIL** |
| N01 Source Collection | PASS | PASS | PARTIAL | PASS | PASS | PASS | NEEDS_EXECUTION | PASS | **NEEDS_EXECUTION** |
| N02 Locations | PASS | PASS | PASS | PASS | PASS | PARTIAL | FAIL | PASS | **FAIL** |
| N03 Routing | PASS | PASS | PASS | PASS | PASS | PARTIAL | FAIL | PASS | **FAIL** |
| N04 Access | PASS | PASS | PASS | PASS | PASS | PARTIAL | FAIL | PASS | **FAIL** |
| N05 Road Price | PASS | PASS | PASS | PASS | PASS | PASS | NEEDS_EXECUTION | PASS | **NEEDS_EXECUTION** |
| N06 Handling | PASS | PASS | PASS | PASS | PASS | PASS | NEEDS_EXECUTION | PASS | **NEEDS_EXECUTION** |
| N07 Barge Price | PASS | PASS | PARTIAL | PASS | PASS | PASS | NEEDS_EXECUTION | PASS | **NEEDS_EXECUTION** |
| N08 Schedule | PASS | PASS | PASS | PASS | PASS | PASS | PARTIAL | PASS | **PARTIAL** |
| N09 Capacity | PASS | PASS | PASS | PASS | PASS | PASS | PARTIAL | PASS | **PARTIAL** |
| N10 Cost Model | PASS | PASS | PASS | PASS | PASS | PASS | NEEDS_EXECUTION | PASS | **NEEDS_EXECUTION** |
| N11 Provenance | PASS | PASS | PASS | PASS | PASS | PASS | NEEDS_EXECUTION | PASS | **NEEDS_EXECUTION** |
| N12 Contract | PASS | PASS | PASS | PASS | PASS | PASS | PARTIAL | PASS | **PARTIAL** |
| N13 Dataset + Scenario | PASS | PASS | PASS | PASS | PARTIAL | PASS | NEEDS_EXECUTION | PASS | **NEEDS_EXECUTION** |
| N14 Source Ledger | PASS | PARTIAL | PARTIAL | PASS | PARTIAL | PASS | PARTIAL | PARTIAL | **PARTIAL** |

Không dùng NOT_APPLICABLE cho cả A–H của những notebook đã viết: chúng đều cần các thành phần này. Các phép **tái thu web/tái search graph/solver** là NOT_APPLICABLE với lần nghiệm thu offline đề xuất và chưa thực hiện; không ép thêm chúng để biến notebook thành pipeline ghi đè.

### Trả lời 8 câu hỏi nghiệm thu

1. **Có đủ 15 không?** Không trong checkout main: 1 file. Git có 14 bản chi tiết nên đọc được 15 định danh tổng cộng, công việc cũ không hoàn toàn thất lạc.
2. **Bao nhiêu thật sự hoàn chỉnh?** **0 PASS nghiệm thu hiện tại**, không đồng nghĩa 15 file đều cần viết lại. Có 7 file cốt lõi tốt, cần fresh replay và các điều kiện chung; 4 FAIL/4 PARTIAL có lỗi/gap cụ thể.
3. **Bao nhiêu cần giải thích thêm?** **5 trọng điểm:** N0, N01, N07, N13, N14.
4. **Bao nhiêu cần sửa code?** **5 tối thiểu:** N0, N08, N09, N12, N14; 02–04 cần xác định môi trường trước, không mặc định sửa thuật toán.
5. **Bao nhiêu cần thực thi lại?** **15 trước nghiệm thu**, trong tác vụ safe replay riêng; **0 được chạy trong audit này**.
6. **Gói nào chưa notebook hóa?** Không gói nào hoàn toàn vắng nếu xét Git snapshot; TV1 Scenario Inputs chỉ PARTIAL ở N13, không có notebook tác vụ riêng. Trên main thiếu 14 notebook chi tiết.
7. **Có không nhất quán?** Có: QA13 PASS so với 3 notebook lưu error; filter phí rỗng; capacity chart lệch nhãn; time hardcode; profile UNKNOWN bị tự gán số; DWT98; số gói/phiên bản as-of/approved run. Chi tiết ở mục3–5.
8. **Cần sửa file nào?** Trước nghiệm thu xem N0, N02–04 kernel/output, N08, N09, N12, N14, helper/requirements/README/QA và N01/N07/N13 documentation; **chưa sửa bất kỳ file nào trong số đó**. Không yêu cầu làm lại producer hoặc sửa nguồn dữ liệu.

### Dấu vết đọc và giới hạn kiểm toán

Các nhận định có locator cell, tênfile/cột và bảngđốichiếu ởtrên; đều dựa vào localfile/Gitblob đãđọc, khônglấyPASS từ lời mô tả. Python dùng đọcJSON/CSV/AST/package metadata, **không `exec`/`eval` sourcecell, không import helper/producer**, không chạy notebook/kernel/tests/pipeline. Không tạo notebook/scriptaudit phụ, không cài dependency hoặc gọi web.

SHA256 notebooktổnghợp trước audit: `ca3d4afcbc786c6c9a050954dca4d18c321f63660912b6713ebb33488e6f912a`. Bản W là35cells/833991bytes. Bản G được định danh táiđọc bằng `git show 47dbb401d2aea2d2c60374c15da26a995a5a87a5:notebooks/tv2_research_workflow/<filename>`; chỉ đọc object, khôngghi expectedhash/manifest mới. Digest nội dung đãđọc:

| Notebook G | SHA256 |
|---|---|
| 01 | `883cf0f7bbfb1dfac585e41d85ea238e8b755a66c5c3ac7efb5ee2cff0e9c3cf` |
| 02 | `e936cc44c444cae37ea45e065516a4f8401c1d8588322f35f419db0216f996b5` |
| 03 | `2b7ea2064642aa3c91964c38b5ed86106b59e100f417ff1ddadd5fbad5ed47fb` |
| 04 | `110b8a44722c7a27e7ae25e1858b4fd8018e095a1f941089cf271c7df41fb3f9` |
| 05 | `65aab5719fd23f976f168d6c10b6c2da20475eb087d69ca7619e739c5a44b4b6` |
| 06 | `ff6537e680eee15e756f2fd79e835be262131cf5f58c5d855ce97f0f99faa9fd` |
| 07 | `b2519e7ccdd5c3745ffaf8e03a2790e25df5c8462a5f44812b6e970a3c03e5dd` |
| 08 | `21da8cca701007bf1b4af21c30b658367c7e0380a4e53e357877e4f9ab45668f` |
| 09 | `25e445728b456b0f70eabf7747c95e7abf792657bb06c8a398908a25ac5693d7` |
| 10 | `8de741c2088a1a98130aea91b10684d89153e96e0bf91b2c047864c0180fc8a0` |
| 11 | `dd52a94d20aa327bec79ca693492359900d9b9c65e13b832977417ac06889729` |
| 12 | `64b49fe992688f5e9b39de8bf09fd5088424ac7c99dea37ea91fa5b19ffc2287` |
| 13 | `b599e93adad2fd06ee317c4be66b295994a289357b6ba60ef85a5655a555677e` |
| 14 | `e28a6dd04f62a6588c3119ac541e957a18653b76fee97949489e3b9f3973e4ac` |

Đây là digest mô tả bằng chứng audit, **không sửa SHA256 kỳvọng hay manifest nguồn**. Không chỉnh PROJECT_MEMORY/AGENTS vì outputđượcgiới hạn ở báo cáoAUDITONLY; các nhật ký lịch sử chỉđượcđọc, không tự nâng trạngthái. Không commit/push/chuyểnbranch/sửa stash hoặc worktreekhác.
