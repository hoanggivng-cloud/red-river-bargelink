# BASE_CONTROL — phê duyệt nghiên cứu và xuất F5 — 24/11/2026

**APPROVED_RESEARCH_ONLY — đã xuất f5_input.json qua pipeline TV2 hiện có.** Người phụ trách TV1+TV2 đã chỉ thị chốt BASE nếu kiểm tra đạt; nguồn thẩm quyền là yêu cầu hiện tại, không tự phê duyệt thay người dùng. Quyết định mới trong decision.json, không sửa proposal/sign-off/manifest lịch sử. Giữ `logistics_ready=false`, payload `data_status=synthetic`. Chưa chạy solver, chưa có nghiệm tối ưu hoặc chứng nhận vận hành.

Scenario mới `TV1_BASE_CONTROL_APPROVED_20261124`, seed20261124; giữ nguyên mọi hệ số số học của proposal: **16lô =25container =38TEU**, hai trip synthetic SYN_J1/J2, mỗi trip48TEU, fixed0/chartered=false; risk200/800/1400bps, β1000bps=10%, K0, ε3024kgCO₂e. Metadata generation_method/decision và jointscenario được cập nhật đồng nhất, không thay shipments/deadlines/cost/time/gross/emissions. Cờ research_approved chỉ true trong cấu hình mới `tv1_input.approved.json`; proposal cũ vẫn false.

## Phạm vi chi phí được chốt cho nghiên cứu

Gross cash-cost so sánh theo mỗi container; không phải báo giá doanh nghiệp hoặc tổng hóa đơn door-to-door. Đối chiếu176event COST_MODEL BASE (16lô×11event), kiểm VAT/net/gross, FX, bundle và từng component trong16ROAD/32MULTIMODALrecords. Không tìm thấy mâu thuẫn ảnh hưởng tổng. Có component/tổng/bundle khác nguồn BASE thì exporter dừng trước khi ghi đầu vào được duyệt.

| VND/container | 20ft | 40ft | Xử lý |
|---|---:|---:|---|
| Xe trực tiếp | 4.500.000 | 5.000.000 | Giả định gross TV1, không sửa ROAD_PRICE |
| HICT nhận xe | 1.242.000 | 1.728.000 | Tính riêng một lần, giữ gross cột8% |
| HICT nhiên liệu bãi–xe | 108.000 | 151.200 | Giá nguồn chưa VAT ×1,08 giả định, chỉ ROAD |
| **ROAD** | **5.850.000** | **6.879.200** | Tổng3khoản trên |
| Xe feeder | 2.000.000 | 3.200.000 | Giả định gross TV1 |
| ICD nhận xe | 820.800 | 1.209.600 | Ngoài gói MSC trong BASE, VAT8% giả định |
| MSC 70/100USD | 1.820.000 | 2.600.000 | FX26000VND/USD giả định; tax-inclusive, không cộng VAT lần nữa |
| **MULTIMODAL** | **4.640.800** | **7.009.600** | Tổng3khoản trên |

Chốt giả định nghiên cứu sau, không nâng status nguồn:

- Xe gross đã bao gồm linehaul, VAT/phí đường bộ/nhiên liệu/phụ phí thông thường và tác nghiệp vỏ/depot trong boundary giả định; **không bao gồm** các event terminal đang tính riêng. Nếu báo giá all-in sau này bao gồm các event đó phải đối chiếu lại, không cộng chồng.
- BASE giả định **ICD xếp sà lan + HICT dỡ từ sà lan nằm trong MSC**; không cộng riêng507.600/giá40ft hoặc461.160/giá40ft tương ứng. Ledger giữ giá tham khảo và incremental0 với lý do đã trong gói, không ghi là dịch vụ miễn phí. Đây chưa phải phạm vi MSC được nhà cung cấp xác nhận.
- ICD nhận xe tách riêng khỏi MSC; dùng luồng qua bãi giả định, không đồng thời cộng luồng truck-to-barge khác. Phụ phí HF2 chỉ bãi–xe ROAD, không cộng sang barge-yard.
- VAT8% trên khoản chưa VAT và cột HICT8% là lựa chọn kịch bản, không phải xác minh thuế pháp lý tại ngày xuất. MSC inclusive-tax không tách thuế suất chưa biết và không cộng thuế lần hai; xe gross không cộng VAT lần hai. Không tính khấu trừ VAT.
- THC/xếp tàu biển, phí hạ tầng, seal/chứng từ/cước biển và các khoản chung **chưa có số** bị loại đối xứng theo giả định bằng nhau. Không gán giá thực tế0, không dùng ưu đãi đường thủy tự suy. Chênh lệch U=0 của storage/cân/kiểm hóa/chuyển bãi chưa xác định chỉ là giả thuyết BASE, không kết luận không phát sinh phí. Có chênh thực tế phải tạo scenario khác.
- Penalty TV1 1,5triệu/container là phần mở rộng risk của mô hình, không nằm trong tổng vận tải TV2: F5 tự cộng n×π×p_bps/10000 đúng một lần. Không coi risk/CO₂ là khoản terminal. fixed0/K0 do mua slot, không thuê riêng tàu và không cộng trùng cước MSC với charter.

Nguồn MSC vẫn là giá có điều kiện, flags approved_for_model không đổi. 32giáROAD_PRICE vẫn MISSING, không dùng giá tham khảo khác OD làm báo giá đúng OD. `source_catalog.json` giữ nguyên SOURCE_DATA của9bộ; `assumptions.csv` và `cost_reconciliation.csv` mô tả phần RESEARCH_SCENARIO riêng.

## Validation và provenance

Schema thực F5Input `f5-offline.1` PASS; đủ53trường trong `tv1_parameters.approved.csv`. Pipeline chuẩn `research_dataset.artifacts()` đọc lại Snapshot/provenance rồi sinh source catalog, source_lock, fixture compatibility, preparation, F5input và run_manifest. Đã xác nhận payload xuất đúng cấu hình được duyệt và numeric_paths không đổi so với proposal. DATA CONTRACT kiểm source versions/rowkeys/scenario bindings, routepolicy, accounting event bijection và các prechecks. Không sửa validator/schema/MILP để đạt PASS.

16ROADdeadline PASS; gross2trip PASS (308.000kg eligible/trip <1.000.000kg giả định); ICD receipt/cutoff/loading PASS32lô–trip (16lô×2chuyến), gồm giờ mở ICD, close/cutoff và thời gian loading trước ETD từ SCHEDULE BASE. Đây là kiểm tra ngoài MILP, không phải current terminal cutoff thực tế.

Allowlist32candidate/profile chỉ có hiệu lực **synthetic**; giữ UNKNOWN/NEEDS_VERIFICATION, không cho phép OSM_RESTRICTED, không coi đường chưa thấy hạn chế là giấy phép xecontainer. Pipeline chặn SOURCE_DATA và cấm thay classification nguồn. Không dùng grosscontainer18/26t làm gross tổ hợp xe.

Snapshot kiểm56ZIPmembers và manifest phục hồi; nguồn ngoài ZIP phải khớp hash, ROAD ACCESS có manifest riêng. `decision_source_lock.json` bổ sung hash breakdown/config đã dùng khi ký duyệt; `source_lock.json` là lock do pipeline xuất. `run_manifest.json` do pipeline tạo, `manifest.json` riêng của run mới khóa thêm quyết định, assumptions, tests và báo cáo. `f5_input.sha256` chứa SHA256 file input. Không tự ghi accessed_at web vì không truy cập lại web trong tác vụ này.

Kết quả tests thực và kiểm tra tái lập ở tests.log/verification.json. Các suite giới hạn DATA CONTRACT, RESEARCH DATASET, TV1inputs, sign-off và export; không gọi solver trong bất kỳ suite nào này. Không tuyên bố đây là toàn bộ regression của repository. Các manifest lịch sử và520file bảo vệ giữ nguyên.

## Đọc và tái lập

Từ root E:/DATTSM, dùng interpreter đã có Pydantic:

```powershell
services/optimizer/.venv/Scripts/python.exe data/research/research-dataset-v1-2026-11-24/runs/base-control-approved-v1-2026-11-24/export_base.py --check
services/optimizer/.venv/Scripts/python.exe data/research_dataset.py --input data/research/research-dataset-v1-2026-11-24/runs/base-control-approved-v1-2026-11-24/tv1_input.approved.json --output data/research/research-dataset-v1-2026-11-24/runs/base-control-approved-v1-2026-11-24 --check
```

Lệnh đầu kiểm cả quyết định/phí/prechecks và so byte của output mới; lệnh sau kiểm lại đúng CLI pipeline gốc. Không dùng --output mặc định vì thư mục staging lịch sử vẫn BLOCKED theo template cũ; bản lịch sử đó được giữ nguyên. Dùng `preparation.json` của **run này** để đánh giá bản đã duyệt.

AGENTS.md/PROJECT_MEMORY.md root hiện thiếu; đã đọc reference-main trong pre-contract audit và các báo cáo hợp đồng/sign-off, không tự khôi phục root. Nhánh giữ feat/tv2-logistics-data HEAD6a98e5e; worktreeF5 feature/optimizer-f4 tại b192e68; stash d8dcb7c0a1b5d724b8a8fb6d11642a08fae91218 không đổi. Không commit/push hoặc sửa nguồn lịch sử/F4/F5. Interpreter thực lần này là **Windows/Python3.11.17/Pydantic2.14.1**, xác nhận qua sys.version và log runtime mới; không kế thừa mô tả Python3.13.5 từ báo cáo cũ. Chưa xác nhận Linux/CI.

## Trước khi chạy MILP

Không còn blocker dữ liệu bắt buộc đối với **BASE nghiên cứu đã duyệt**. Task chạy solver là bước riêng chưa thực hiện. Đầu vào đủ để thử trade-off cost/risk/CO₂, không chứng minh mô hình vận hành thực. Capacity48 lớn hơn38TEU toàn bộ và21TEU eligible/trip, gross dư; không có chartered/locks nên R5/R6 không có tác động. Hai trip đối xứng có thể cho nhiều allocation cùng mục tiêu; so invariants/chi phí thay vì kỳ vọng một kế hoạch duy nhất. Cần fixture riêng để test capacity binding/infeasible/locks/charter, không sửa BASE/sourcebinding48. Khi chạyMILP sau này phải kiểm R1–R7 độc lập, deadlineROAD/ICD/gross và báo trạng thái solver thực; không lấy PASSschema thành OPTIMAL.

Các thiếu hụt vận hành vẫn còn: báo giá đúng32OD-size, scopeMSC/thuế/phí thực, lịch và cutoff hiện hành/booking/chỗkhảdụng/VGM, quyềnxe/hạnchếrẽ, số đo thời gian và hệ số risk/CO₂. Giữ logistics_ready=false.
