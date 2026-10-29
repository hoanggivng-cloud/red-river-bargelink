# Các thiếu hụt cần duyệt

- `AGENTS.md` và `.claude/rules/data.md` không có trong working tree main: đã đọc bản `stash@{0}` bằng `git show`, không restore hoặc thay đổi stash.
- `data/source_registry.csv` và `data/param_catalog.csv` không có trên main. Kết quả thử nghiệm được đăng ký riêng trong thư mục này; chưa được nhập vào bộ dữ liệu chính thức.
- Các JSON bằng chứng tuyến do `data/processed/routes.csv` tham chiếu không có trong workspace. Không thể so chuỗi cạnh gốc, chỉ tái lập baseline từ GraphML và endpoint đã lưu.
- Không có PBF gốc/cấu hình xuất graph để xác định tag không hiện diện thực sự vắng trong OSM hay bị bỏ trong pipeline. Không tự truy cập mạng để thay graph bằng snapshot khác.
- Chưa có giờ khởi hành, quyền giao hàng/điểm đến, giấy phép vào đường tư nhân, khối lượng và kích thước xe để giải điều kiện hoặc xác nhận quyền tiếp cận.
- Tọa độ đại diện/cổng, barrier, tiếp cận đường công cộng và quan hệ cấm rẽ chưa được xác minh. Khoảng snapping không đại diện cho đường nối được phép đi.
- `data/processed/nodes.csv` chỉ có header. Audit snapping đọc tọa độ từ bảng ứng viên và chi tiết logistics hiện có, không đưa vào nodes chính thức.
