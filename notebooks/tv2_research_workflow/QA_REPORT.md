# Kết quả kiểm tra bộ notebook TV2 — 29/11/2026

Môi trường thực chạy: `3.11.17 (main, Oct 14 2026, 01:04:22) [MSC v.1944 64 bit (AMD64)]`. Execution ghi tại `qa/verification.json`; đây là kiểm mới, không lấy PASS trong report lịch sử. Bộ notebook gồm 13 file; tổng dung lượng 1,653,037 bytes. Tổng 86 assertions trong notebook. Các số là kết quả kiểm chương trình, không phải số liệu vận tải đo thực.

| Notebook | Cells code chạy | Assertions thực thi | Execution | Phạm vi chưa tái lập toàn phần |
|---|---:|---:|---|---|
| [01_Source_Collection](01_Source_Collection.ipynb) | 8 | 4 | PASS | Thu thập mới không chạy |
| [02_Logistics_Locations](02_Logistics_Locations.ipynb) | 8 | 6 | PASS | Kiểm số học/nguồn đã lưu; không xác nhận vận hành |
| [03_Road_Routing](03_Road_Routing.ipynb) | 8 | 4 | PASS | Graph search/snap không chạy lại |
| [04_Road_Access](04_Road_Access.ipynb) | 7 | 4 | PASS | Graph search/snap không chạy lại |
| [05_Road_Price_Eligibility](05_Road_Price_Eligibility.ipynb) | 7 | 3 | PASS | Kiểm số học/nguồn đã lưu; không xác nhận vận hành |
| [06_Handling_Cost](06_Handling_Cost.ipynb) | 7 | 3 | PASS | Kiểm số học/nguồn đã lưu; không xác nhận vận hành |
| [07_Barge_Transportation_Cost](07_Barge_Transportation_Cost.ipynb) | 7 | 3 | PASS | Kiểm số học/nguồn đã lưu; không xác nhận vận hành |
| [08_Schedule_Transit_Time](08_Schedule_Transit_Time.ipynb) | 7 | 4 | PASS | Kiểm số học/nguồn đã lưu; không xác nhận vận hành |
| [09_Barge_Capacity](09_Barge_Capacity.ipynb) | 7 | 8 | PASS | Kiểm số học/nguồn đã lưu; không xác nhận vận hành |
| [10_Cost_Model_Sensitivity](10_Cost_Model_Sensitivity.ipynb) | 8 | 8 | PASS | Kiểm số học/nguồn đã lưu; không xác nhận vận hành |
| [11_Provenance_Validation](11_Provenance_Validation.ipynb) | 7 | 4 | PASS | Kiểm số học/nguồn đã lưu; không xác nhận vận hành |
| [12_F5_Data_Contract](12_F5_Data_Contract.ipynb) | 7 | 17 | PASS | Kiểm số học/nguồn đã lưu; không xác nhận vận hành |
| [13_Approved_Research_Dataset](13_Approved_Research_Dataset.ipynb) | 8 | 18 | PASS | Full root sources/exporter BLOCKED; prepare/ledger trên snapshot |

## Bảo toàn và chất lượng

- Inventory trước tác vụ: 1915 file có sẵn; changed/missing=0, added ngoài phạm vi=0 tại kiểm execution. Hash bảo toàn không đồng nghĩa mọi historical manifest khớp checkout; notebook 11 thể hiện sai khác riêng. Memory được append sau kiểm này và kiểm prefix riêng trong `qa/final_review.json`.
- ipynb schema/JSON và Python syntax được validator kiểm; mọi code cell phải có execution_count; không có error outputs trong notebook giao. Notebook có đủ 11 phần và INPUT→PROCESSING→OUTPUT. Outputs được giữ giới hạn để không nhúng graph hoặc dataset lớn.
- Ba biểu đồ có giá trị phân tích: khoảng cách hai đích, sức chở synthetic mỗi chuyến và độ nhạy FX. Các tác vụ còn lại dùng bảng evidence/điều kiện.
- Các test repository tương ứng được liên kết trong từng notebook. Chạy thêm **40/40 test có sẵn đạt**: 14 thời gian, 16 capacity, 10 staging/precheck; selection và tên bốn bài tái lập toàn gói chưa chạy ghi rõ trong `qa/existing-tests.json`, stdout ở `qa/existing-tests.log`. Đây không phải hồi quy toàn bộ data/backend/frontend/optimizer.

## Bằng chứng và trạng thái còn mở

Đã trình bày đủ chuỗi TV2 đang tồn tại: nguồn/raw → chuẩn hóa → chọn điểm → routing/access → giá/phí → cost/time/capacity → provenance → contract → staging/proposal/signoff → BASE duyệt riêng. Toàn bộ chuỗi được mô tả và có phép kiểm tại từng nhánh; **chưa tái thực thi toàn chuỗi thu thập/graph/exporter root trong một lần**.

Không có notebook chỉ chép CSV lịch sử: mỗi file có kiểm chứng hoặc tái gọi hàm thật; riêng 03/04 không chạy lại toàn router và 01 không thu web mới. 13 tính lại prepare/ledger/payload từ nguồn đúng hash; full CLI giữ BLOCKED do source drift có sẵn. Không đánh đổi tính toàn vẹn để báo PASS.

PENDING: tọa độ/cổng, quyền xe, quan hệ rẽ chưa hỗ trợ, tuyến thủy/booking và hiệu lực thương mại/phạm vi phí. MISSING: 32 giá xe đúng OD, actual schedule/time/capacity, một số raw PDF/QA hình ảnh và nguồn pháp lý đầy đủ. SYNTHETIC: các tham số thí nghiệm và fixture BASE ghi trong assumptions/decision. Giữ approval nghiên cứu tách với logistics_ready=false.

## File cần review để đưa sang nhánh TV2

13 notebook chính, README.md, QA_REPORT.md, workflow_support.py, build_notebooks.py, verify_notebooks.py, run_existing_tests.py, final_review.py, write_documentation.py, requirements.txt và hồ sơ `qa/` mới; phần memory append của phiên này. Không có dữ liệu nguồn, manifests lịch sử, F4/F5/F7 hoặc backend trong thay đổi được đề nghị. Tham khảo README cho bảng INPUT/OUTPUT và bước xử lý từng file. Chưa commit/push.
