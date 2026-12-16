# fix(ocr): reject invalid travel input and harden OCR handoff

Ngày UTC đúng hình dạng nhưng không tồn tại từng làm API lỗi 500; ID trùng bị bỏ im lặng và ngưỡng thời gian đảo ngược vẫn được nhận. Thay đổi này từ chối các đầu vào đó bằng 422, giữ đối chiếu số lượng bản ghi và định dạng JSON hiện tại. Bổ sung khóa nạp predictor, lỗi khởi tạo/raster riêng tư, giới hạn raster PDF 25 MP và confidence theo dòng chứa trường.

Bộ đánh giá kiểm hash phiếu, lưu từng kết quả và kiểm cả thời gian tối đa bên cạnh p95. Module chấp nhận Python 3.11–3.13 theo yêu cầu Hoàng; đã kiểm trên 3.13.3. Có OpenAPI offline, dependency snapshot base/dev cài mới và tài liệu bàn giao cập nhật. Dependency VietOCR không dùng đã được bỏ; không tuyên bố đã tích hợp VietOCR.

Validation: ruff, format, mypy PASS; 293 tests PASS có OCR thật; 277 PASS + 2 SKIP ở venv base/dev mới; pip check PASS cả hai. Luồng HTTP mô phỏng backend PASS. JUnit và báo cáo PDF-text mới nằm trong `services/ocr/eval/reports/2026-11-15-hardening-*`.

Chưa được coi là nghiệm thu toàn hệ thống: scan/ảnh chưa đạt 5 s; Docker chưa build; contract còn proposed; chưa có luồng NestJS/UI thật hoặc phê duyệt từ reviewer. Số 95% trên 120 synthetic là báo cáo trước hardening, không phải kết quả đánh giá toàn tập vừa chạy lại. Mục tiêu PR là sửa lỗi và bàn giao để tích hợp; không đóng các gate đang mở.

API cần TV5 review: trùng `record_id` trả 422 thay cho giữ bản đầu; kiểm ngày lịch thật, min/max hữu hạn; confidence theo dòng. Không có thay đổi DB. Review và merge theo CONTRIBUTING, không push trực tiếp main.
