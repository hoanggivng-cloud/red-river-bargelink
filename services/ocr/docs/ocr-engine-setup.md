# Engine OCR cho ảnh/PDF scan (extra `[ocr]`) – cấu hình đang chạy

Cập nhật 08/12/2026, khớp với code trên nhánh `feature/ocr-review-r3`. Bản trước (Paddle runtime, bộ phân loại hướng, lọc median) đã bỏ; lịch sử xem `verification-ocr.md` và `review-round2.md`.

PDF có lớp chữ đọc bằng **pdfplumber** và luôn có sẵn. Ảnh và PDF scan cần extra `[ocr]`; thiếu extra hoặc không nạp được model thì `/v1/extract` trả 503 `OCR_ENGINE_UNAVAILABLE`, không trả kết quả giả. Không huấn luyện hay tinh chỉnh mô hình.

## Model và runtime

| Thành phần | Giá trị |
|---|---|
| Tìm vùng chữ | `PP-OCRv6_medium_det` (bản ONNX chính thức), ảnh đưa vào ≤736 px cạnh dài |
| Đọc chữ | `PP-OCRv6_medium_rec` (bản ONNX chính thức), từng dòng đã nắn thẳng |
| Runtime | ONNX Runtime 1.32.0, 8 luồng (`BARGELINK_OCR_THREADS`); `BARGELINK_OCR_RUNTIME=paddle` để so sánh |
| Không dùng | bộ phân loại hướng tài liệu, unwarping, textline-orientation, VietOCR, model `mobile` (chỉ giữ để so sánh) |
| Nạp model | một lần khi service khởi động (warm-up), không nạp lại mỗi request |

Phiên bản ghim trong `pyproject.toml`: `paddleocr==3.7.0`, `paddlex==3.7.2`, `paddlepaddle==3.3.1`, `onnxruntime==1.32.0`, `opencv-contrib-python==4.10.0.84`, `numpy==2.3.5`. Chỉ có **một** bản OpenCV: `opencv-contrib-python` là bản PaddleX bắt buộc (`paddlex[ocr-core]`). Trước 08/12 còn ghim thêm `opencv-python-headless`; hai gói ghi đè cùng thư mục `cv2`, nên đã bỏ. CI kiểm tra trong image chỉ còn một gói OpenCV.

## Xử lý một trang

1. Tiền xử lý OpenCV: chỉnh nghiêng ±15°, cắt vùng nội dung, đưa cạnh dài về 1600 px. Không lọc nhiễu: lọc median 3×3 từng làm mất nét chữ mảnh và là nguyên nhân chính của số container đọc sai.
2. Tìm vùng chữ một lần cho cả trang.
3. Hướng trang: phần lớn dòng đứng thì xoay 90°. Đọc thử 5 dòng đầu, không thấy nhãn thì thử hướng lật 180°. Nếu cả hai hướng đều không rõ (trang nhiễu), đọc toàn trang cả hai hướng rồi chọn.
4. Đọc **toàn trang** (mặc định từ 07/12). Lối tắt chỉ đọc vài dòng theo bố cục mẫu (`config/roi.json`) nay chỉ bật khi đặt `BARGELINK_OCR_ROI=1`, vì nó bỏ sót dòng khi bố cục khác.
5. Số container sai: đọc lại riêng dòng đó với nhị phân hóa và tăng tương phản; chỉ nhận khi ra đúng một số hợp lệ (`SECOND_PASS_READ`).

## Đã kiểm

- 369 test qua (Python 3.13.3), gồm test engine thật; bộ ghim đã chạy toàn bộ test trên Python 3.11.18.
- Image Docker Python 3.11 build và smoke test trên CI GitHub, kể cả khi **không có mạng** và khi **cố ý thiếu model** (`.github/workflows/ocr-docker.yml`).
- Số đo độ chính xác và tốc độ: [review-round3.md](review-round3.md).

## Chưa làm / giới hạn

- Không có EIR thật; mọi số đo trên phiếu synthetic do nhóm tự thiết kế (chữ không dấu). VietOCR không tích hợp vì không đánh giá được.
- Một engine phục vụ một trang mỗi lúc (khoảng 17 phiếu/phút trên máy dev). Nhiều yêu cầu cùng lúc thì phải xếp hàng.
- Thiếu model và không có mạng thì service mất ~46 s mới sẵn sàng (bước warm-up thử tải model trước khi bỏ cuộc).
