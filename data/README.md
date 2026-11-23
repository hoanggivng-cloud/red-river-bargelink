# Quy tắc dữ liệu — TV2

`raw/`: bản gốc được phép chia sẻ; `processed/`: dữ liệu làm sạch có truy vết; `scenarios/`: kịch bản có seed; `samples/`: mẫu minh họa synthetic. `raw/private/` bị gitignore, không dùng gitignore như cơ chế ẩn danh.

Mỗi tham số/tệp cần metadata: nguồn/URL hoặc tài liệu, ngày lấy, ngày hiệu lực, đơn vị, phương pháp chuyển đổi, nhãn `real|estimated|synthetic`, người phụ trách TV và giới hạn sử dụng. Không thêm số liệu khách hàng thật. EIR mô phỏng phải ghi rõ synthetic.
Không commit dữ liệu cá nhân/biển số xe; rà nghĩa vụ bảo vệ dữ liệu theo Nghị định 13/2023/NĐ-CP và quy định hiện hành trước khi thu thập dữ liệu thực. Foundation không thu thập dữ liệu thực.
Đơn vị: TEU, VND, giờ, km, kgCO₂e. Thời gian lưu UTC, hiển thị Asia/Ho_Chi_Minh. TODO W1 TV2: kiểm chứng số liệu bối cảnh, nguồn phí/thời gian/hệ số phát thải và data feasibility.

## Tái lập pipeline offline — TV2

Chạy từ repo root bằng môi trường data đang có trên máy:

```powershell
.tools/road-routing/Scripts/python.exe data/pipeline.py --check
.tools/road-routing/Scripts/python.exe data/pipeline.py --rebuild-missing
.tools/road-routing/Scripts/python.exe -m unittest discover -s data/tests -p 'test_*.py'
.tools/road-routing/Scripts/python.exe -m unittest discover -s data/collection -p 'test_*.py'
```

Môi trường kiểm chứng hiện tại là Python 3.13.5; dependency snapshot nằm ở
`data/road_routing/requirements.lock.txt`. Chưa xác nhận môi trường data này
trên Python 3.11 hoặc hệ điều hành khác.

`--check` sinh lại các view trong workspace tạm rồi đối chiếu schema, thứ tự
bản ghi và giá trị; không ghi vào dataset. `--rebuild-missing` chỉ xuất file
còn thiếu sau khi mọi bước kiểm tra đã đạt. Nếu file đã có khác kết quả sinh,
lệnh dừng để review; không ghi đè. Không chỉnh tay `data/processed/`.

Pipeline thực hiện normalize → build nodes → waterway research audit → checks.
Waterway research chỉ giữ thông tin chưa xác minh và các ô chưa biết rỗng.
Không gọi mạng, không chạy solver, không tính lại tuyến đường bộ, không ghi vào
graph, routing experiments hoặc `processed/routes.csv`.

Đầu vào bắt buộc gồm raw KCN, collection và bằng chứng thủ công, manifest và
11 snapshot geospatial, registry/catalog/gaps cùng baseline routes và 16 proof
JSON. Các thành phần này phải đi cùng mã nguồn khi bàn giao nhánh; CSV đầu ra
đơn lẻ không đủ để tái lập. Nếu thiếu baseline routing, phải khôi phục từ đúng
phiên bản đã duyệt, không dùng pipeline này để tạo khoảng cách thay thế.

Hash snapshot là hash byte gốc, gồm cả CRLF/LF. `.gitattributes` giữ nguyên
byte của các evidence và hai CSV đầu vào có digest lịch sử; không sửa hash để
bỏ qua sai khác. Khi hash không khớp, pipeline dừng trước khi xuất view.

Kết quả PASS kỹ thuật không xác nhận nguồn đầy đủ hoặc quyền tiếp cận xe
container. Các tọa độ hiện vẫn PENDING; Gate dữ liệu còn FAIL do thiếu hồ sơ
nguồn. Xem [báo cáo sửa pipeline](pipeline-repair-report.md).

## Đối chiếu dữ liệu đầu vào F5

Xem [báo cáo chi tiết ngày 22/11/2026](validation/f5-readiness-2026-11-22.md),
[bảng từng trường](validation/f5-readiness-2026-11-22.csv) và
[kế hoạch thu thập](f5_collection_plan.csv). Các tệp này là kế hoạch và kết quả
kiểm kê, không chứa giá/phí/thời gian giả để đưa vào solver.

Tái tạo audit: `.tools/road-routing/Scripts/python.exe data/audit_f5_readiness.py`;
kiểm tra artifact còn khớp input: thêm `--check`. Code F5 được đọc từ worktree
TV1; có thể chỉ định checkout khác qua `--tv1-root`. Audit thành công không có
nghĩa Gate dữ liệu đạt; F5 hiện chỉ nhận synthetic và dữ liệu vận hành còn thiếu.

## Tọa độ và routing nghiên cứu phiên bản mới

Xem [bộ identity-routing-v1-2026-11-22](research/identity-routing-v1-2026-11-22/README.md)
và [báo cáo khoảng cách](research/identity-routing-v1-2026-11-22/report.md).
Đây là bản nghiên cứu riêng từ 12 điểm được lựa chọn, có 16 tuyến graph gốc,
đối chiếu lọc no/private, evidence cạnh và manifest SHA-256. Phê duyệt
RESEARCH_APPROVED tách biệt với PENDING/logistics_ready=false; không thay
baseline hoặc xác nhận quyền lưu thông xe container. KCN005 chỉ thuộc II-C.
