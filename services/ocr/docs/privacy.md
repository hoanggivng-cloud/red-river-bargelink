# Quyền riêng tư và bảo mật upload (TV3)

Phạm vi: chỉ `services/ocr`. Việc lưu file gốc, che biển số **trên ảnh gốc**, retention, mã hóa tên khách hàng là việc của TV5 (xem mục "Việc cần TV5").

## Những gì service OCR làm

| Biện pháp | Chi tiết | Kiểm chứng |
|---|---|---|
| Không có trường dữ liệu cá nhân | `ExtractedFields` không có biển số, tên tài xế, tên khách hàng; model từ chối trường lạ (`extra=forbid`) nên `/v1/validate` và `/v1/travel-times` không nhận được chúng | `test_schema_has_no_personal_data_fields`, `test_unknown_field_is_rejected_so_plates_cannot_be_sent`, `test_endpoint_rejects_unknown_status_and_extra_fields` |
| Che trước khi trích | `redaction.py` thay biển số (định dạng VN), tên `SYN-…`, và giá trị của các dòng có nhãn nhạy cảm (biển số, tài xế, khách hàng, người nhận/gửi…) bằng `[REDACTED]` **trước** khi extractor chạy; chỉ phân loại xe/sà lan giữ lại | `tests/test_redaction.py`, `test_response_has_no_plate_driver_or_customer` |
| Không log nội dung | Code của service không log văn bản phiếu; logger bên thứ ba (`pdfminer`, `pdfplumber`, `PIL`…) bị ghim mức WARNING vì pdfminer log nguyên văn nội dung PDF ở DEBUG | `test_logs_have_no_secrets` (đã bắt được lỗi này trong lúc viết test và đã sửa ở `logging_setup.py`) |
| Lỗi không phản chiếu input | Thông điệp lỗi cố định; lỗi validate không trả lại giá trị gửi lên; lỗi engine không lộ chi tiết | `test_error_bodies_do_not_echo_input`, `test_engine_exception_becomes_422` |
| Không lưu file | Đọc vào bộ nhớ, xử lý, trả kết quả; tên file client gửi không bao giờ được dùng để ghi đĩa | `test_filename_is_never_used_for_storage` |
| Giới hạn upload | 10 MB, PDF ≤10 trang, ảnh ≤25 triệu điểm ảnh (kiểm bằng header, không giải mã trước), loại file xác định theo nội dung (magic bytes) | `tests/test_upload_security.py`, `tests/test_detect.py` |
| `file_id` | chỉ `[A-Za-z0-9._-]{1,128}`, không coi là đường dẫn | `test_file_id_is_not_trusted_as_a_path` |
| Dữ liệu trong repo | `datasets/`, `tests/fixtures/`, `contract/` được quét: không có chuỗi giống biển số; dữ liệu đều synthetic và có dấu "SYNTHETIC" | `test_repo_data_has_no_plate_like_strings`, `tests/test_dataset_manifest.py` |

## Giới hạn (nói rõ, không che giấu)

- Che biển số là **khớp mẫu**; biển số định dạng lạ (xe nước ngoài, biển đặc biệt) hoặc nằm trong dòng không có nhãn nhạy cảm và không đúng mẫu có thể lọt qua. Không đảm bảo ẩn danh tuyệt đối.
- Tên doanh nghiệp/khách hàng chỉ bị che khi nằm ở dòng có nhãn nhạy cảm; tên xuất hiện tự do trong văn bản không được nhận diện. Vì extractor chỉ lấy 6 trường theo nhãn nên tên đó không đi vào response, nhưng văn bản thô vẫn nằm trong bộ nhớ lúc xử lý.
- Engine OCR thật đã chạy trên fixture synthetic (ảnh, PDF scan, ảnh xoay). Test riêng tư về nội dung/log dùng PDF có text và mẫu giả; chưa kiểm chứng ẩn danh trên phiếu thật hoặc mọi cách Paddle/native runtime ghi log.
- Chưa đánh giá pháp lý theo Nghị định 13/2023/NĐ-CP; đây là biện pháp kỹ thuật, không phải tư vấn pháp lý.
- Dữ liệu kiểm thử là synthetic nên các test trên dùng biển số/tên **giả** viết trong mã test (`99Z-000.00`, `NGUYEN VAN TEST`).

## Việc cần TV5 (phụ thuộc, không thuộc TV3)

1. Nếu lưu ảnh/PDF gốc: che hoặc xóa biển số, xác định thời hạn lưu (retention), kiểm soát quyền truy cập.
2. Mã hóa/ẩn tên khách hàng nếu hệ thống có lưu (OCR không trả trường này).
3. Không ghi nội dung phản hồi `/v1/extract` vào log truy cập của NestJS.
4. Nếu cần che trên ảnh, nhờ TV3 bổ sung `redaction_boxes` vào contract (chưa làm).

## Lưu ảnh đã che (vòng review 2)

Đặt `BARGELINK_OCR_STORAGE_DIR` để bật. Service chỉ ghi PNG đã bôi đen các dòng biển số/tài xế/khách hàng/phương tiện (theo bbox dòng, đến mép phải trang), tên `<sha256>-p<trang>.png`; không ghi file gốc; trang không xác định được dòng nhạy cảm thì không lưu. Upload được giữ trong bộ nhớ, không ghi tệp tạm. Kiểm bằng `tests/test_masking_storage.py`. Giới hạn: dựa trên nhãn/mẫu trong chữ OCR đọc được, nên không đảm bảo che được mọi bố cục.
