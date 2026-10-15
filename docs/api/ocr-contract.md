# OCR contract

**DRAFT v0.1 – TV3 + TV5 chốt**. HTTP nội bộ, chưa có upload/extract endpoint; W1 chỉ GET /health.

| Field | Ý nghĩa |
|---|---|
| file_id | ID file do backend quản lý, không đường dẫn tùy ý từ client |
| extracted_fields | Các trường EIR trích xuất; danh mục/kiểu/nullability TODO |
| confidence_by_field | Điểm tin cậy theo trường, scale/threshold TODO |
| validation_errors | Lỗi theo trường, gồm sai ISO 6346 |
| status | pending / confirmed / rejected |

Upload ảnh/PDF → OCR → hiển thị tài liệu song song → người dùng xác nhận/sửa → lưu. Sai check digit phải chặn xác nhận cho tới khi sửa; checksum đúng không chứng minh container đăng ký thật. Không tự sửa OCR thành confirmed. NestJS chịu trách nhiệm trạng thái/xác nhận; OCR chỉ đề xuất kết quả pending. TODO TV3 + TV5: transport multipart/file reference, dung lượng/loại file, timeout, mã lỗi, retention và trường thời gian UTC. Tài liệu synthetic cần nhãn, không dữ liệu cá nhân/biển số xe trong repo.
