# Engine OCR cho ảnh/PDF scan (extra `[ocr]`) – cài đặt và giới hạn

Đường chính của service là **pdfplumber** (PDF có lớp chữ), luôn có. Ảnh và PDF scan cần extra `[ocr]`; thiếu extra thì `/v1/extract` trả 503 `OCR_ENGINE_UNAVAILABLE`, không trả kết quả giả. Không huấn luyện hay tinh chỉnh mô hình: chỉ dùng mô hình PaddleOCR công bố sẵn.

## Đã cài và chạy thật (máy dev Windows 11, Python 3.13.3, CPU, 12 luồng)

```powershell
cd services/ocr
python -m venv .venv
.venv\Scripts\python.exe -m pip install -e ".[dev,ocr]"
```

Module chấp nhận Python 3.11–3.13; bản kiểm chứng là 3.13.3. Hoàng đã bỏ yêu cầu riêng Python 3.11 ngày 15/11/2026. Không dùng `--ignore-requires-python`.

Phiên bản thực tế: paddleocr 3.7.0, paddlepaddle 3.3.1, opencv-python-headless 4.14.0.94, numpy 2.3.5. Mô hình tải lần đầu về `~/.paddlex` (PP-OCRv6 medium detection + recognition, cộng bộ phân loại hướng tài liệu); cần Internet lần đầu.

Lệnh kiểm tra: `pytest tests/test_engine_optional.py tests/test_preprocess.py -q` (tự `skip` khi chưa cài extra).

## Quyết định kỹ thuật và lý do

| Điểm | Quyết định | Lý do |
|---|---|---|
| `enable_mkldnn=False` | bắt buộc trên máy này | bật oneDNN làm paddlepaddle 3.3.1 sập: `ConvertPirAttribute2RuntimeAttribute not support ...` |
| Model chỉ định tên rõ ràng | medium: `PP-OCRv6_medium_det/rec`; mobile: `PP-OCRv5_mobile_det`, `en_PP-OCRv5_mobile_rec` | không để model mặc định của thư viện thay đổi ngầm; bộ synthetic chỉ có ASCII |
| Phân loại hướng tài liệu | bật | ảnh xoay 90/180/270° đọc đúng (3 test) |
| Tiền xử lý OpenCV | median 3×3, chỉnh nghiêng ±15°, cắt vùng nội dung, thu nhỏ cạnh >2000 px | `tests/test_preprocess.py` (deskew ±1.5°/±3° còn dư ≤0,5°) |
| Một predictor + khóa | các request OCR xếp hàng | predictor Paddle không an toàn đa luồng chưa kiểm chứng |
| Trích trường chịu lỗi OCR | bỏ phụ thuộc dấu `:`, chấp nhận I/L/1/`(`, O/0, nhãn hơi sai | OCR thật trả `Transaction HA BAl (GATE-(N)` và `lssuer.`; xem `REAL_OCR_TEXT` trong `tests/test_extract_fields.py` |

## Chưa làm / chưa đạt (ghi rõ)

- **VietOCR không được tích hợp** và chưa cài (kéo theo PyTorch, mô hình tải riêng). Bộ synthetic không có dấu tiếng Việt nên không thể đánh giá trung thực lợi ích của nó. Extra `[ocr]` chỉ cài stack PaddleOCR/OpenCV đang dùng; đã bỏ dependency VietOCR không sử dụng. Nhóm cần chốt phạm vi nếu bắt buộc cả PaddleOCR và VietOCR theo đề xuất gốc.
- **Tốc độ chưa đạt ≤5 s/phiếu**: đo thật 25–50 s/ảnh trên CPU này (xem T13 trong `verification-ocr.md`).
- **Docker `INSTALL_OCR=true` CHƯA được build**: máy này không có Docker. `Dockerfile` đã sửa (thêm `libgomp1`, thư mục home cho user không phải root, tải trước mô hình lúc build vì mạng runtime là `internal`) nhưng **chưa kiểm chứng**; xem bảng kiểm tra.
- Chưa thử phiếu thật; chưa thử ảnh chụp mờ/lóa thật (chỉ ảnh synthetic bị làm xấu bằng mã).
- Lần chạy test đầu tiên của ca xoay 90° mất ~45 phút (có thể do tải mô hình phân loại hướng qua mạng chậm; không tái hiện được ở các lần sau, nguyên nhân chưa xác định).
