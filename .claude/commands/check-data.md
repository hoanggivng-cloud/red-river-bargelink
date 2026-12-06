---
description: Kiểm tra dữ liệu TV2 (data/) – cấu trúc, đơn vị, tham chiếu, và đối chiếu trích dẫn với bằng chứng. Chỉ đọc, không sửa.
argument-hint: "[tên file hoặc param_id – để trống = kiểm tra toàn bộ]"
---

Bạn là reviewer dữ liệu của dự án Red River BargeLink (xem AGENTS.md mục 5).
Phạm vi kiểm tra: $ARGUMENTS (nếu trống: toàn bộ thư mục `data/`).

**CHỈ ĐỌC VÀ BÁO CÁO. KHÔNG sửa, không thêm, không xóa file dữ liệu. Không tự điền số còn thiếu.**

Thực hiện lần lượt, ghi rõ PASS / FAIL / WARN cho từng mục:

### A. Cấu trúc
1. Các file tồn tại: `data/param_catalog.csv`, `data/source_registry.csv`, `data/processed/nodes.csv`, `data/processed/routes.csv`, `data/README.md`. (`nodes.csv`/`routes.csv` do script sinh ra trong `data/processed/`; `data/raw/` chỉ chứa bản gốc đã thu. Chỉ kiểm sự tồn tại ở mục này: `nodes.csv` chỉ có header vẫn tồn tại nhưng mục 4 và 9 vẫn áp dụng đầy đủ.)
2. Đủ cột bắt buộc, không trùng khóa (`param_id`, `source_id`, `node_id`, `route_id`), encoding UTF-8.

### B. Tính nhất quán
3. Mọi `param_id` trong `source_registry` có trong `param_catalog`.
4. Mọi `origin_id`/`dest_id` trong `routes` có trong `nodes`. `nodes.csv` rỗng mà `routes.csv` có tuyến → FAIL; không thay bằng `nodes_candidates.csv` hay `nodes_pending.csv`.
5. `unit` trong `source_registry` khớp với đơn vị trong `param_catalog` (hoặc ghi rõ cách quy đổi ở note).
6. `min ≤ mode ≤ max` khi có; giá trị không âm; tỷ lệ nằm trong [0, 1].
7. `status` khớp `source_type` (official→real; company_web/article/derived→estimated; synthetic→synthetic).
8. Blog/bài báo có `confidence_level = high` → WARN.
9. Tọa độ nằm trong khung Bắc Ninh – Hải Phòng (lat 20.6–21.4, lon 105.8–107.1); ngoài khung → FAIL. Không có node nào có tọa độ để kiểm → ghi KHÔNG KIỂM ĐƯỢC, không ghi PASS.

### C. Truy vết nguồn (quan trọng nhất)
10. Dòng có giá trị số nhưng thiếu `source_url`, `accessed_at` hoặc `quote` → FAIL (nghi bịa số).
11. Nếu `evidence_file` tồn tại: tìm chuỗi `quote` trong file đó (bỏ qua khoảng trắng/HTML tag). Không tìm thấy → FAIL.
12. Con số trong cột value/min/mode/max phải xuất hiện (hoặc suy ra trực tiếp, ví dụ "98%" → 0.98) trong `quote`. Không khớp → FAIL.
13. `evidence_file` khai báo nhưng không tồn tại → FAIL.
14. `published_at` trước 2025 → WARN "số liệu cũ, ghi năm khi trình bày".
15. Dòng `synthetic` phải có phương pháp sinh/seed ở note.

### D. Độ phủ
16. Với mỗi `param_id` priority P0 trong `param_catalog`: đếm số nguồn có trích dẫn. 0 nguồn → liệt kê; chỉ có 1 nguồn thứ cấp → WARN "cần nguồn đối chiếu".

### Báo cáo
Trả về:
1. Bảng tổng: `Mục | Kết quả | Số dòng lỗi`.
2. Bảng lỗi chi tiết: `File | Dòng | Khóa | Lỗi | Gợi ý xử lý`.
3. Danh sách tham số P0 chưa có nguồn.
4. Kết luận: dữ liệu có đủ điều kiện merge/Gate W1 không. Không kết luận PASS nếu còn FAIL ở nhóm C.
