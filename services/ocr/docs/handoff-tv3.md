# Bàn giao TV3 — Hoàng / OCR

Cập nhật 15/11/2026. Đây là trạng thái hiện tại sau hardening; bảng T00–T16 trong `progress-tv3.md` và số test trong chương báo cáo là lịch sử. **Chưa nghiệm thu 100% toàn bộ F3**: tốc độ scan/ảnh, Docker, tích hợp NestJS/UI và review còn mở. Không đánh đồng test module với nghiệm thu hệ thống.

## Phần đã hoàn thiện trong đợt này

- Ngày lịch không tồn tại bị schema từ chối bằng 422; vẫn giữ định dạng chuỗi UTC trong contract. Offset múi giờ sai và chuyển UTC vượt miền datetime bị xử lý an toàn.
- Ngưỡng thời gian phải hữu hạn và có thứ tự; trùng `record_id` bị từ chối toàn request, không âm thầm bỏ phiếu. Các ID khác nhau của cùng phiếu vẫn được loại bằng `DUPLICATE`.
- Chỉ một predictor được tạo khi có nhiều request đầu tiên đồng thời. Nạp model lỗi trả 503 không lộ đường dẫn/nội dung lỗi; lần sau được phép thử lại.
- Confidence dùng dòng OCR hỗ trợ từng trường (điểm nhỏ nhất của các box cùng dòng), không gán trung bình cả trang cho mọi trường. Điểm không phải xác suất đã hiệu chỉnh; PDF-text dùng 1.0, engine không có điểm dòng dùng fallback trang.
- Chặn trang PDF raster >25 MP trước cấp phát; lỗi raster trả 422 riêng tư.
- Bộ đánh giá kiểm sha256 file trước chạy, lưu kết quả từng phiếu, có cả verdict p95 và verdict **mọi phiếu ≤5 s** để không che outlier.
- Python khai báo 3.11–3.13, đã kiểm 3.13.3 theo yêu cầu Hoàng không bắt buộc 3.11. Bỏ dependency VietOCR không sử dụng khỏi extra đang chạy; VietOCR vẫn chưa được tích hợp.
- Chỉ định tên model medium/mobile cụ thể; không áp dụng cấu hình thử nhanh nhưng đọc sai. Docker mặc định dùng Python 3.13, cho phép đổi `PYTHON_VERSION`; build chưa được kiểm chứng.
- Đưa log pip cũ vào `.cache/` không track; thêm ignore log/cache; thu gọn build context Docker. Không thay backend/UI/optimizer/data.

## Bằng chứng

| Kiểm tra | Kết quả / nguồn |
|---|---|
| Lint / format / mypy | PASS; `ruff check .`, `ruff format --check .`, `mypy src tools eval` |
| Test venv OCR | **293 passed**, 194.43 s; `eval/reports/2026-11-15-hardening-checks/pytest-engine.xml` |
| Test cài mới base/dev | **277 passed, 2 skipped** (không cài OpenCV/PaddleOCR); `pytest-clean.xml`; một warning Starlette/httpx deprecated |
| Cài mới | venv riêng `.cache/clean-venv`, `pip install -e ".[dev]"`, import app PASS; `pip check` PASS ở cả hai môi trường |
| HTTP localhost | script mô phỏng backend PASS: upload, ISO sai bị chặn, sửa rồi validate, ghép một cặp 18 giờ; pending bị loại; server tạm đã tắt |
| Dataset | 120 synthetic, đủ 120 ground truth; 120/120 file hash khớp manifest trong phiên audit trước sửa |
| Đánh giá mới base-only | `eval/reports/2026-11-15-hardening-clean/`: 48 PDF-text được đánh giá, đúng 100% trường, p95 ~62 ms, max ~77 ms; **72 ảnh/scan không được đánh giá** do môi trường này không cài engine |
| Đánh giá OCR 120 phiếu trước hardening | medium 114/120 = 95%; riêng scan/ảnh 91.7%; không được xem báo cáo base-only mới là xác nhận lại số đo này |
| GitHub | đọc remote thành công; main `33a134d...`, chưa có nhánh `feature/ocr-tv3-all`; chưa push/PR trong đợt này |

Kết quả thử tốc độ và các lần test thất bại được giữ tại đầu `verification-ocr.md`. Tốc độ ảnh/scan vẫn chưa đạt yêu cầu; không dùng cấu hình mobile hạ độ phân giải để tuyên bố đạt vì nó đọc sai ngay trên fixture. PaddlePaddle 3.2.2 được cài thử riêng trong `.cache/`, có chạy oneDNN nhưng medium vẫn mất 23–40 s/fixture; môi trường chính giữ 3.3.1.

## Cách nhận và kiểm tra

Từ `services/ocr`, Python đã kiểm là 3.13.3:

```powershell
python -m venv .venv
.venv\Scripts\python.exe -m pip install -e ".[dev]"
.venv\Scripts\python.exe -m ruff check .
.venv\Scripts\python.exe -m ruff format --check .
.venv\Scripts\python.exe -m mypy src tools eval
.venv\Scripts\python.exe -m pytest
```

`requirements-dev.lock.txt` là snapshot base/dev từ venv mới trên Windows; `requirements-ocr.lock.txt` là snapshot môi trường có engine đã chạy trước đây. Không dùng snapshot Windows để cam kết Docker/Linux đã chạy. Để tái tạo bản base/dev đã kiểm, cài `-r requirements-dev.lock.txt` rồi `pip install --no-deps -e .`; ảnh/scan cần extra `[ocr]` và model theo README.

Schema API có thể đọc offline tại `contract/openapi.json`, ví dụ trong `contract/examples/`. Khi chạy service: `/docs` và `/openapi.json`. Contract chung ở `docs/api/ocr-contract.md` vẫn là **proposed**, chưa tự nhận đã được TV5 duyệt.

## Những điều phải đóng để nghiệm thu 100%

| Việc còn mở | Người phối hợp | Điều kiện đóng |
|---|---|---|
| OCR scan/ảnh ≤5 s/phiếu | TV3 + TV1/TV4 | Đo đạt trên cấu hình ghi rõ, đồng thời giữ độ chính xác; hoặc nhóm chính thức điều chỉnh tiêu chí. Async không tự làm giảm thời gian inference |
| Docker có engine | TV3 + TV5 | Build với `INSTALL_OCR=true`, chạy container không Internet, kiểm PDF-text/scan/ảnh và cache model bằng user không phải root |
| F3 qua web | TV5/TV6 + TV3 | Upload → OCR pending → sửa → validate → confirm → lưu; chặn ISO sai, không submit trùng; ghép/thống kê chỉ confirmed |
| Contract và thống kê | TV5 + TV1/TV2 | Duyệt API, danh mục nơi phát, mùa/ngưỡng, định dạng summary; không dùng giờ synthetic làm dữ liệu vận hành cho Monte Carlo |
| Phạm vi OCR tiếng Việt | TV1/TV4 | Chốt PaddleOCR đủ cho scope hay bắt buộc thêm VietOCR; hiện chưa đánh giá chữ có dấu trên ảnh thật |
| Review và phát hành | TV1/TV4 + reviewer | Review field mapping/test plan; người nhận kiểm lại; push nhánh → PR → CI xanh → reviewer khác tác giả approve |

Không cần xin EIR thật để hoàn thành phương án synthetic được phân công cho phép, nhưng không được khẳng định độ chính xác thực địa. Không tự ký thay các thành viên. Ba file `phan_cong.md`, `Project chính.md`, `docs/plans/` là tài liệu local untracked có sẵn, chưa đưa vào gói commit của đợt này.
