# Quy tắc dữ liệu — TV2

`raw/`: bản gốc được phép chia sẻ; `processed/`: dữ liệu làm sạch có truy vết; `scenarios/`: kịch bản có seed; `samples/`: mẫu minh họa synthetic. `raw/private/` bị gitignore, không dùng gitignore như cơ chế ẩn danh.

Mỗi tham số/tệp cần metadata: nguồn/URL hoặc tài liệu, ngày lấy, ngày hiệu lực, đơn vị, phương pháp chuyển đổi, nhãn `real|estimated|synthetic`, người phụ trách TV và giới hạn sử dụng. Không thêm số liệu khách hàng thật. EIR mô phỏng phải ghi rõ synthetic.
Không commit dữ liệu cá nhân/biển số xe; rà nghĩa vụ bảo vệ dữ liệu theo Nghị định 13/2023/NĐ-CP và quy định hiện hành trước khi thu thập dữ liệu thực. Foundation không thu thập dữ liệu thực.
Đơn vị: TEU, VND, giờ, km, kgCO₂e. Thời gian lưu UTC, hiển thị Asia/Ho_Chi_Minh. TODO W1 TV2: kiểm chứng số liệu bối cảnh, nguồn phí/thời gian/hệ số phát thải và data feasibility.
