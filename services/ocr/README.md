# ocr — HTTP nội bộ (TV3)

Dịch vụ số hóa phiếu giao nhận container (EIR). Owner: TV3. NestJS là bên gọi duy nhất; không publish port này cho frontend. Service **không** truy cập DB và không lưu file.

Nguyên tắc: OCR chỉ **đề xuất** (`status` luôn `pending`, không tự sửa giá trị); số container sai ISO 6346 thì `can_confirm=false`; chỉ bản ghi `confirmed` mới được tính thời gian vận chuyển; không trả/ghi log biển số hay tên khách hàng; dữ liệu mô phỏng luôn gắn `synthetic`.

Trạng thái bàn giao mới nhất: [docs/handoff-tv3.md](docs/handoff-tv3.md). Schema offline: [contract/openapi.json](contract/openapi.json); phiên bản base/dev kiểm bằng cài mới: [requirements-dev.lock.txt](requirements-dev.lock.txt). Các giới hạn tốc độ, Docker và tích hợp phía dưới vẫn còn mở.

## Có gì

| Thành phần | Mô tả |
|---|---|
| `GET /health` | `{"status":"ok"}` |
| `POST /v1/extract` | PDF có lớp chữ (pdfplumber, đường chính); ảnh/PDF scan qua OpenCV + PaddleOCR (extra `[ocr]`) |
| `POST /v1/validate` | kiểm tra lại trường người dùng đã sửa |
| `POST /v1/travel-times` | ghép phiếu ICD → cảng và thống kê phân bố (F10) |
| `tools/synth_eir/` | bộ sinh phiếu **synthetic** tái lập theo seed |
| `eval/` | đánh giá (`run_eval`) và đo thời gian (`bench`); báo cáo sinh từ lệnh |
| `demo/`, `scripts/` | ca demo và script đóng vai NestJS |

## Cài đặt và chạy

Python 3.11–3.13; bản đã kiểm chứng thực tế: **Python 3.13.3**. Theo yêu cầu Hoàng ngày 15/11/2026, không bắt buộc dùng riêng Python 3.11. Dependency của extra OCR còn phụ thuộc wheel theo hệ điều hành/phiên bản Python.

```powershell
cd services/ocr
python -m venv .venv
.venv\Scripts\python.exe -m pip install -e ".[dev]"
.venv\Scripts\python.exe -m uvicorn bargelink_ocr.app:app --port 8002
```

macOS/Linux: `python3 -m venv .venv`, `.venv/bin/python ...`. Kiểm tra: `ruff check .`, `ruff format --check .`, `mypy src tools eval`, `pytest` (bốn lệnh này gọi là **[CHUẨN]** trong tài liệu TV3).

### Ảnh và PDF scan (extra `[ocr]`)

```powershell
.venv\Scripts\python.exe -m pip install -e ".[dev,ocr]"
$env:PADDLE_PDX_DISABLE_MODEL_SOURCE_CHECK="True"   # bỏ bước kiểm tra kết nối; mô hình tải lần đầu về ~/.paddlex
$env:BARGELINK_OCR_PROFILE="medium"                 # hoặc mobile (nhanh hơn ~2x, đọc sai nhiều hơn)
```

Thiếu extra thì ảnh/PDF scan trả HTTP 503 `OCR_ENGINE_UNAVAILABLE`, **không** trả kết quả giả. Chi tiết, quyết định và giới hạn: [docs/ocr-engine-setup.md](docs/ocr-engine-setup.md). Phiên bản đã kiểm: [requirements-ocr.lock.txt](requirements-ocr.lock.txt). Docker: `docker compose build --build-arg INSTALL_OCR=true ocr` — **chưa được build/kiểm chứng** (máy phát triển không có Docker).

## Giới hạn quan trọng (đọc trước khi dùng số liệu)

- **Không có EIR thật.** Mọi phép đo trên 120 phiếu do chính nhóm sinh ra với bố cục tự thiết kế (nhãn không dấu); kết quả **không suy ra** được độ chính xác trên phiếu thật hay trên tiếng Việt có dấu.
- **Tốc độ:** PDF có lớp chữ ~0,04–0,1 s; ảnh/PDF scan **chưa đạt ≤5 s** (hàng chục giây trên CPU, từng thấy hàng trăm giây). Xem [docs/verification-ocr.md](docs/verification-ocr.md) mục T13.
- VietOCR **không** được tích hợp. Contract OCR **chưa được TV5 duyệt** (`v0.2-proposed`). NestJS/UI cho EIR (TV5/TV6) chưa có nên luồng qua backend thật chưa kiểm chứng.

## Tích hợp (cho TV5 / TV6)

Contract: [docs/api/ocr-contract.md](../../docs/api/ocr-contract.md) (**v0.2-proposed, chưa TV5 duyệt**). Ví dụ JSON khớp schema: `contract/examples/` (có test). Model pydantic: `src/bargelink_ocr/schemas.py`.

| Endpoint | Việc |
|---|---|
| `POST /v1/extract` (multipart `file`, `file_id`) | trả bản ghi `pending` mỗi trang, kèm lỗi, gợi ý, `can_confirm` |
| `POST /v1/validate` | kiểm tra lại trường người dùng đã sửa; **gọi trước khi chuyển `confirmed`** |
| `POST /v1/travel-times` | ghép phiếu và thống kê; chỉ nhận `confirmed` vào cặp |

Quy tắc cho bên gọi: không xác nhận bản ghi có `can_confirm=false`; đặt timeout riêng cho `/v1/extract` (ảnh/PDF scan có thể mất **hàng chục giây**, có lần hàng trăm giây — xem `docs/verification-ocr.md` T13); không ghi nội dung phản hồi vào log; dùng `content_sha256` để chống xử lý trùng. UI nên hiển thị `suggestions` như nút người dùng tự bấm, không tự điền.

Chạy thử không cần NestJS/UI (service chạy ở cổng 8002): `python scripts/call_extract.py tests/fixtures/icd_valid_barge.pdf`; `python scripts/simulate_backend_flow.py` (đóng vai backend: tải lên → pending → chặn số sai → người dùng sửa → xác nhận → ghép phiếu); `python -m demo.run_demo` (6–7 ca, không cần server). **Đây chỉ là mô phỏng**, không chứng minh NestJS/UI hoạt động.

## Dữ liệu và đánh giá

```powershell
# Sinh lại 120 phiếu synthetic (samples/ không nằm trong git, ~36 MB)
.venv\Scripts\python.exe -m tools.synth_eir --seed 20261114 --count 120 --out datasets --registry
# Đánh giá: sinh report.json + report.md (mọi con số trong báo cáo đến từ lệnh này)
.venv\Scripts\python.exe -m eval.run_eval --manifest datasets/manifest.csv --out eval/reports/<tên>
.venv\Scripts\python.exe -m eval.bench    --manifest datasets/manifest.csv --per-kind 4 --out eval/reports/<tên>
```

Tài liệu: [ánh xạ trường EIR](docs/eir-field-mapping.md), [kế hoạch kiểm thử](docs/ocr-test-plan.md), [quyền riêng tư](docs/privacy.md), [bằng chứng kiểm tra](docs/verification-ocr.md), [tiến độ và việc còn lại](docs/progress-tv3.md), [chương báo cáo](docs/report-ocr-chapter.md).
Xem thêm [hướng dẫn chung](../../CONTRIBUTING.md).
