---
paths:
  - "data/**"
  - "tools/**"
---
# Quy tắc khi làm việc với dữ liệu

- Không thêm, sửa giá trị số nào nếu không có nguồn trong `data/source_registry.csv` (link + accessed_at + quote nguyên văn + evidence_file).
- Không tự "điền cho đủ" ô trống. Thiếu nguồn → thêm dòng vào `data_gaps`, không đoán số.
- Không chỉnh tay file trong `data/processed/`; file đó phải sinh ra từ script.
- Giá trị giả lập: `status = synthetic`, `source_type = synthetic`, ghi phương pháp sinh và seed ở cột note.
- Khoảng giá trị: điền đủ min/mode/max khi nguồn có; không lấy trung bình rồi bỏ khoảng.
- Trước khi thu thập tự động: kiểm tra robots.txt; trang chặn bot thì báo lại để thu thủ công.
- Sau mọi thay đổi trong `data/`, chạy `/check-data` và đính kèm kết quả vào PR.
