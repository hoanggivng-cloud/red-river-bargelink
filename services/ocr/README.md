# OCR EIR — TV3

Python service số hóa phiếu giao nhận container cho Red River BargeLink. NestJS gọi nội bộ; OCR không truy cập DB và không tự xác nhận dữ liệu.

| API | Xử lý |
|---|---|
| `GET /health` | Kiểm tra service |
| `POST /v1/extract` | Đọc PDF có lớp chữ bằng pdfplumber; ảnh/scan dùng PaddleOCR khi cài extra OCR |
| `POST /v1/validate` | Kiểm trường đã sửa, ISO 6346 và tín hiệu người dùng xác nhận giờ sự kiện |
| `POST /v1/travel-times` | Ghép GATE_OUT/GATE_IN hợp lệ, loại bản ghi kèm lý do, thống kê thời gian F10 |

Extract chỉ trả đề xuất `pending`; `can_confirm=true` không tự đổi thành confirmed. NestJS đã có [workflow local](../../docs/api/tv5-eir-workflow-api-v1.md) upload–persist–validate–confirm/reject. Workflow có guard riêng, chưa phải API browser/production hoàn chỉnh. Baseline `0.3-proposed` được TV5 chọn cho MVP, chưa đồng nghĩa TV3/TV4 phê duyệt chính thức.

## Cài đặt và chạy

Từ `services/ocr`, dùng Python 3.11–3.13 (theo `pyproject.toml`):

```powershell
py -3.11 -m venv .venv
.venv\Scripts\python.exe -m pip install -e ".[dev]"
# Chỉ cần thêm dòng này khi xử lý ảnh/PDF scan:
.venv\Scripts\python.exe -m pip install -e ".[dev,ocr]"
.venv\Scripts\python.exe -m uvicorn bargelink_ocr.app:app --host 127.0.0.1 --port 8002
```

Model có thể được tải lần đầu; thiếu engine thì ảnh/scan trả lỗi, không sinh kết quả giả. Khi build Docker ([Dockerfile](Dockerfile)), `ARG INSTALL_OCR` mặc định là `false` (chỉ đọc PDF có lớp chữ); muốn chạy OCR ảnh/PDF scan trong container phải truyền `--build-arg INSTALL_OCR=true` (lưu ý `docker-compose.yml` ở root hiện chưa truyền tham số này). Chạy kiểm tra trong venv: `ruff check .`, `ruff format --check .`, `mypy src tools eval`, `pytest`.

| Cấu hình | Mặc định / vai trò |
|---|---|
| `BARGELINK_OCR_RUNTIME` | `onnxruntime`; có lựa chọn `paddle` |
| `BARGELINK_OCR_PROFILE` | `medium`; `mobile` dùng đối chiếu |
| `BARGELINK_OCR_THREADS` | `min(8, số CPU)` |
| `BARGELINK_OCR_STORAGE_DIR` | Không đặt thì không lưu; nếu bật, chỉ lưu ảnh đã che |
| `BARGELINK_OCR_CONFIG_DIR` | `config/` |
| `BARGELINK_OCR_PLANNED_FILE` | `fixtures/planned_containers.json` |
| `BARGELINK_OCR_WARMUP` | `1`; `0` bỏ warmup |

## Giới hạn và tích hợp

- Phiếu đánh giá là synthetic; chưa suy ra độ đúng trên EIR thật. Mục tiêu OCR ≤5 giây và đúng số container ≥95% chưa được coi là nghiệm thu.
- Không trả/log biển số, tên khách hàng hoặc tài xế. Che ảnh theo nhãn/mẫu OCR có giới hạn bố cục.
- Suggestions chỉ để người dùng chọn; không ghi đè OCR gốc. VietOCR chưa được tích hợp.
- F10 chỉ dùng bản ghi confirmed, không trộn dữ liệu thật với synthetic; thiếu timestamp/mẫu thì nêu thiếu, không suy thời gian từ khoảng cách.
- Timeout thuộc cấu hình caller, khác mục tiêu hiệu năng. Không tự retry OCR; SHA-256 không bảo đảm dedup/exactly-once: local MVP cho upload tường minh cùng byte tạo document mới.

## Tài liệu và công cụ

- [Contract](../../docs/api/ocr-contract.md), [OpenAPI](contract/openapi.json), [F3 MVP](../../docs/ba/f3-mvp-contract-v1.md).
- [Review OCR theo phiên](docs/review-round2.md), [ánh xạ trường](docs/eir-field-mapping.md), [test plan](docs/ocr-test-plan.md), [quyền riêng tư](docs/privacy.md).
- `tools/synth_eir/`: sinh phiếu có seed; `eval/`: đánh giá và benchmark; `scripts/`, `demo/`: harness/demo. Đọc hướng dẫn từng công cụ trước khi sinh file.

Các báo cáo tiến độ cũ không thay trạng thái tích hợp hiện tại; kiểm riêng code, dữ liệu, kiểm thử và phê duyệt.

Luồng EIR local-demo và giới hạn audit/storage: xem [hướng dẫn an toàn](../../docs/api/eir-local-demo-safety-v1.md). Local-demo bắt buộc dùng kho synthetic cô lập và không thay thế xác thực F14.
