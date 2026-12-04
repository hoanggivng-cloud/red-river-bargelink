# ocr — HTTP nội bộ (TV3)

Dịch vụ số hóa phiếu giao nhận container (EIR). Owner: TV3. NestJS là bên gọi duy nhất; không publish port này cho frontend. Service không truy cập DB.

Nguyên tắc: OCR chỉ **đề xuất** (`status` luôn `pending`, không tự sửa giá trị); `can_confirm` chỉ `true` sau khi người dùng xác nhận giờ sự kiện và không còn lỗi chặn; container ngoài danh sách kế hoạch phải soát; chỉ bản ghi `confirmed` được tính thời gian vận chuyển; không trả/ghi log biển số hay tên khách hàng; chỉ lưu ảnh đã che; dữ liệu mô phỏng luôn gắn `SYNTHETIC`.

Bằng chứng và trạng thái mới nhất: [docs/review-round2.md](docs/review-round2.md). Contract: [docs/api/ocr-contract.md](../../docs/api/ocr-contract.md) (**v0.3-proposed, chưa TV5 duyệt**), OpenAPI [contract/openapi.json](contract/openapi.json).

## Có gì

| Thành phần | Mô tả |
|---|---|
| `GET /health` | `{"status":"ok"}` |
| `POST /v1/extract` | PDF có lớp chữ (pdfplumber); ảnh/PDF scan: PaddleOCR `medium` chạy bằng ONNX Runtime (extra `[ocr]`) |
| `POST /v1/validate` | kiểm tra lại trường người dùng đã sửa và xác nhận giờ |
| `POST /v1/travel-times` | ghép phiếu và thống kê phân bố (F10) |
| `config/`, `fixtures/` | node, enum, ngưỡng, ROI, danh sách container kế hoạch |
| `tools/synth_eir/` | bộ sinh phiếu synthetic tái lập theo seed |
| `eval/` | đánh giá (`run_eval`) và đo thời gian (`bench`) |
| `demo/`, `scripts/` | ca demo, mô phỏng backend, smoke test |

## Cài đặt và chạy

Python 3.11–3.13 (đã chạy toàn bộ test trên 3.11.18 và 3.13.3).

```powershell
cd services/ocr
python -m venv .venv
.venv\Scripts\python.exe -m pip install -e ".[dev]"        # PDF có lớp chữ
.venv\Scripts\python.exe -m pip install -e ".[dev,ocr]"    # thêm ảnh/PDF scan (phiên bản đã ghim)
.venv\Scripts\python.exe -m uvicorn bargelink_ocr.app:app --port 8002
```

Model nạp một lần khi service khởi động (lần đầu tải về `~/.paddlex`). Thiếu extra thì ảnh/scan trả 503, không trả kết quả giả. Kiểm tra: `ruff check .`, `ruff format --check .`, `mypy src tools eval`, `pytest`.

| Biến môi trường | Mặc định | Ý nghĩa |
|---|---|---|
| `BARGELINK_OCR_RUNTIME` | `onnxruntime` | hoặc `paddle` (chậm hơn ~10 lần) |
| `BARGELINK_OCR_PROFILE` | `medium` | model chuẩn; `mobile` chỉ để so sánh |
| `BARGELINK_OCR_THREADS` | `min(8, số CPU)` | số luồng ONNX Runtime |
| `BARGELINK_OCR_STORAGE_DIR` | không đặt (không lưu gì) | lưu **ảnh đã che** |
| `BARGELINK_OCR_CONFIG_DIR` | `config/` | thư mục cấu hình |
| `BARGELINK_OCR_PLANNED_FILE` | `fixtures/planned_containers.json` | danh sách container kế hoạch |
| `BARGELINK_OCR_WARMUP` | `1` | `0` để bỏ khởi động model |

Docker: `docker build --build-arg INSTALL_OCR=true -t ocr services/ocr`; CI [.github/workflows/ocr-docker.yml](../../.github/workflows/ocr-docker.yml) build image trên Python 3.11 và smoke test 5 phiếu.

## Giới hạn (đọc trước khi dùng số liệu)

- **Không có EIR thật.** Mọi phép đo là trên phiếu synthetic do nhóm tự thiết kế (một bố cục, chữ không dấu); ROI và tiền xử lý đã được chỉnh theo bố cục này. Không suy ra được độ chính xác trên phiếu thật.
- Che biển số là khớp theo nhãn/mẫu trên chữ OCR đọc được; không đảm bảo che được mọi bố cục.
- VietOCR không được tích hợp. NestJS/UI cho EIR chưa có nên luồng qua backend thật chưa kiểm chứng.

## Tích hợp (cho TV5 / TV6)

- Gọi `/v1/validate` với `event_time_confirmed=true` sau khi người dùng tick; không xác nhận bản ghi `can_confirm=false`.
- UI hiển thị `review_reasons` (đặc biệt `NOT_IN_PLAN`) và `suggestions` dạng nút người dùng tự bấm.
- Đặt timeout riêng cho `/v1/extract` (đề xuất 30 s); không ghi nội dung phản hồi vào log; chống trùng bằng `content_sha256`.

Chạy thử (service ở cổng 8002): `python scripts/simulate_backend_flow.py`, `python scripts/smoke_test.py`, `python -m demo.run_demo`.

## Dữ liệu và đánh giá

```powershell
.venv\Scripts\python.exe -m tools.synth_eir --seed 20261114 --count 120 --out datasets --registry
.venv\Scripts\python.exe -m eval.run_eval --manifest datasets/manifest.csv --out eval/reports/<tên>
.venv\Scripts\python.exe -m eval.bench    --manifest datasets/manifest.csv --per-kind 20 --out eval/reports/<tên>
```

Tài liệu khác: [ánh xạ trường](docs/eir-field-mapping.md), [kế hoạch kiểm thử](docs/ocr-test-plan.md), [quyền riêng tư](docs/privacy.md), [chương báo cáo](docs/report-ocr-chapter.md). `docs/progress-tv3.md`, `docs/handoff-tv3.md`, `docs/verification-ocr.md` và `docs/ocr-engine-setup.md` ghi giai đoạn trước vòng review 2. Xem thêm [hướng dẫn chung](../../CONTRIBUTING.md).
