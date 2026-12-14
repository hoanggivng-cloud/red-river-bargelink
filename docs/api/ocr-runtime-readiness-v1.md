# Sẵn sàng runtime OCR v1

Trạng thái D9: **IMPLEMENTER_DECIDED**, author **ntruonghuynh**, ngày **15/12/2026** (Asia/Ho_Chi_Minh), theo [decision record](../decisions/f14-mvp-implementer-decisions-v1.md). Không phải OWNER_APPROVED hoặc team-wide approval. Quyết định MVP: giữ readiness OCR tách khỏi auth; không thêm endpoint L2, không đổi Dockerfile/Compose hoặc mặc định INSTALL_OCR trong M2. Bật auth không chứng minh OCR engine/workflow đã hoạt động.

Tài liệu chỉ sửa contract/runbook, không triển khai runtime. Mọi thay đổi endpoint/packaging OCR ngoài baseline này vẫn cần review TV3/TV5/Infra theo phạm vi. Gate implementation F14: record/contract vào main trước khi tạo branch M2; không tự merge PR #71.

## 1. Ba mức "OCR chạy được"

| Mức | Ý nghĩa | Cách kiểm hiện có | Giới hạn |
|---|---|---|---|
| L1. Tiến trình sống | Uvicorn nhận HTTP | `GET /health` → `{"status":"ok"}` | Luôn trả `ok`, kể cả khi thiếu `cv2`/`paddleocr`. Không chứng minh OCR ảnh chạy. |
| L2. Engine khởi tạo | Import được PaddleOCR/OpenCV, model đã tải | Không có endpoint. Khi `BARGELINK_OCR_WARMUP=1`, log khởi động có `OCR engine warm-up failed` nếu engine lỗi. | Với `BARGELINK_OCR_WARMUP=0` thì không có tín hiệu nào. |
| L3. Xử lý tài liệu thật | Trích xuất đúng trên phiếu synthetic đã biết đáp án | `python scripts/smoke_test.py --url <OCR_URL>` (5 phiếu fixture, sai định dạng, ảnh cụt, timeout phía gọi) | Chỉ dùng fixture synthetic trong `services/ocr/tests/fixtures`. |

Chỉ L3 mới đủ để nói OCR ảnh hoạt động. Khi thiếu engine, ảnh và PDF scan nhận `503 OCR_ENGINE_UNAVAILABLE`; PDF có lớp chữ vẫn chạy qua `pdfplumber`.

## 2. Đóng gói hiện tại

- `pyproject.toml`: phụ thuộc gốc chỉ gồm `fastapi`, `uvicorn`, `pdfplumber`, `python-multipart`. OCR ảnh nằm ở extra `ocr`, ghim cố định: `paddleocr==3.7.0`, `paddlex==3.7.2`, `paddlepaddle==3.3.1`, `onnxruntime==1.32.0`, `opencv-contrib-python==4.10.0.84`, `numpy==2.3.5`. `requirements-ocr.lock.txt` là pip freeze đã kiểm trên Windows 11, Python 3.13.3.
- Model mặc định (profile `medium`): `PP-OCRv6_medium_det`, `PP-OCRv6_medium_rec`, chạy trên onnxruntime. Lần chạy đầu tải model về `PADDLE_PDX_CACHE_HOME` (mặc định `~/.paddlex`), nên cần Internet một lần hoặc thư mục cache có sẵn.
- `Dockerfile`: `ARG INSTALL_OCR=false`. Chỉ khi `INSTALL_OCR=true` mới cài `libgomp1 libglib2.0-0 libgl1`, extra `ocr` và tải model lúc build (runtime chạy mạng nội bộ, không Internet).
- `docker-compose.yml`: service `ocr` chỉ có `build: ./services/ocr`, **không truyền `INSTALL_OCR`**. Ảnh Compose mặc định vì vậy không có engine OCR ảnh.
- CI `ocr-docker.yml` build với `INSTALL_OCR=true` và chạy `smoke_test.py` ở chế độ offline và model-missing. Bản ghi kiểm chứng trước đây ngày 11/12/2026 báo thành công; đây không phải trạng thái CI mới nhất hoặc chứng minh image Compose hiện đang có engine.

## 3. Quan sát lịch sử: vì sao OCR trên cổng 8002 từng thiếu phụ thuộc

Quan sát ngày 14/12/2026, chỉ đọc, không gửi tài liệu vào tiến trình này. Đây là ảnh chụp môi trường cũ, không khẳng định tiến trình/path này vẫn tồn tại ngày 15/12/2026. Lần đồng bộ chỉ đối chiếu source, không restart hoặc gửi OCR document vào demo:

- Lệnh: Python 3.11 của Homebrew, `-m uvicorn bargelink_ocr.app:app --host 127.0.0.1 --port 8002`, `PYTHONPATH=src`, `BARGELINK_OCR_WARMUP=0`. Tiến trình cha là một phiên agent khác, khởi động ngày 12/12/2026.
- Thư viện được nạp từ `/private/tmp/bargelink-ocr-f3-real-http-venv`: chỉ có `fastapi`, `uvicorn`, `pdfplumber` và các phụ thuộc gốc. Không có `numpy`, `cv2`, `paddle*`, `onnxruntime`, không có `pyvenv.cfg`.
- `~/.paddlex` rỗng, nên không có model sẵn.

Kết luận: môi trường này được dựng cho bài kiểm tra F3 real-HTTP chỉ dùng PDF có lớp chữ, không cài extra `ocr` và tắt warmup. `/health` trả `ok` vì đó là L1. Ảnh JPEG/PNG gửi tới sẽ nhận `OCR_ENGINE_UNAVAILABLE`. Môi trường nằm trong `/private/tmp`, có thể bị hệ điều hành dọn. Không sửa hoặc khởi động lại tiến trình này khi chưa có người sở hữu đồng ý.

## 4. Cách khởi động tái lập được

Mọi cách đều chạy trên loopback và chỉ được kiểm bằng tài liệu synthetic. Các kết quả macOS/Windows/Docker dưới đây là bằng chứng lịch sử được giữ nguyên; chưa cài hoặc chạy lại engine trong lần đồng bộ tài liệu 15/12/2026. Chọn port riêng còn trống nếu demo đang dùng 8002, không thay tiến trình của người khác.

### macOS (Apple Silicon, Python 3.11)

Đã kiểm ngày 14/12/2026 với Python 3.11.16: cài đúng extra ghim, `smoke_test.py` báo `smoke test OK`; lô 120 mẫu synthetic (seed 20261114) đọc đúng số container 120/120.

```sh
cd services/ocr
python3.11 -m venv .venv
.venv/bin/python -m pip install -e ".[dev,ocr]"
# Model tải về ~/.paddlex (mặc định). Nếu đổi PADDLE_PDX_CACHE_HOME, đặt ngoài repo: thư mục cache không nằm trong .gitignore.
.venv/bin/python -m uvicorn bargelink_ocr.app:app --host 127.0.0.1 --port 8002
# Terminal khác, kiểm L3:
.venv/bin/python scripts/smoke_test.py --url http://127.0.0.1:8002
```

Giữ `BARGELINK_OCR_WARMUP` mặc định (`1`) để model tải lúc khởi động và lỗi engine hiện trong log.

### Windows (PowerShell)

Theo `services/ocr/README.md`; bộ phụ thuộc đã được nhóm kiểm trên Windows 11 (ghi trong `requirements-ocr.lock.txt`). Chưa chạy lại trong đợt này.

```powershell
cd services\ocr
py -3.11 -m venv .venv
.venv\Scripts\python.exe -m pip install -e ".[dev,ocr]"
.venv\Scripts\python.exe -m uvicorn bargelink_ocr.app:app --host 127.0.0.1 --port 8002
.venv\Scripts\python.exe scripts\smoke_test.py --url http://127.0.0.1:8002
```

### Docker

Đã kiểm trong CI `ocr-docker.yml`; chưa build lại cục bộ trong đợt này.

```sh
docker build --build-arg PYTHON_VERSION=3.11 --build-arg INSTALL_OCR=true -t bargelink-ocr:engine services/ocr
docker run --rm -p 127.0.0.1:8002:8000 bargelink-ocr:engine
python services/ocr/scripts/smoke_test.py --url http://127.0.0.1:8002
```

## 5. D9: Quyết định MVP và phần để sau

Implementer chốt **giữ nguyên runtime contract/packaging hiện tại**: không thêm endpoint L2, không truyền INSTALL_OCR=true vào Compose mặc định, không chạy OCR trong auth readiness. Điều này không phải phê duyệt đóng gói engine hoặc xác nhận L3.

- M2 auth tests có thể hoàn tất khi OCR không chạy; capability/session không được báo image engine ready.
- Trước một demo OCR thật phải chạy L3 synthetic JPEG, text PDF và scanned PDF qua đúng runtime/NestJS/persistence dùng một lần. Các kết quả lịch sử phía trên không thay test này.
- Nếu sau này thêm GET /v1/engine hoặc build arg Compose: đó là thay đổi contract/packaging riêng, cần TV3+TV5 review endpoint và TV3+Infra review build; không tự làm dưới cờ auth.
- Không sửa thuật toán OCR hoặc restart service hiện có trong PR docs/M2. Lỗi thực phải giữ response/error state, không tạo extraction/audit thành công giả.

## 6. Tương thích F14 sau PR #72 và #74

- [PR #72](https://github.com/hoanggivng-cloud/red-river-bargelink/pull/72) đã vào main qua `454e073a21f42d9d7cc09a996c3969aadba274d7`: có NestJS local-demo, OCR attempts, F3 review timeline và F10 travel statistics. Đây là tích hợp workflow, không tự cài extra OCR/model hoặc chứng minh JPEG/text PDF/scanned PDF đã chạy trên mọi môi trường.
- Source hiện tại vẫn có [health L1](../../services/ocr/src/bargelink_ocr/app.py), [Dockerfile](../../services/ocr/Dockerfile) mặc định `INSTALL_OCR=false`, và [Compose](../../docker-compose.yml) chưa truyền build arg đó. CI image build truyền true chỉ kiểm image của CI. Muốn kết luận lỗi HTTP 502/503 hiện tại cần đọc error code/log và kiểm dependency/model/L3 trên chính runtime tương ứng; không quy mọi 502 thành lỗi thuật toán hoặc coi L1=200 là engine ready.
- `GET /api/v1/eirs/local-demo/status` và capability `eirLocalDemo` cho biết profile demo được bật; không phải L2 engine readiness, xác thực người dùng hay quyền F14. Trình duyệt local-demo chỉ synthetic, Origin/peer loopback, file store tách biệt, actor unverified. Không đổi hoặc bỏ các ràng buộc ở [eir-local-demo-safety-v1.md](eir-local-demo-safety-v1.md).
- [PR #74](https://github.com/hoanggivng-cloud/red-river-bargelink/pull/74) tách scenario reads/planning writes, không sửa engine OCR hoặc quyền EIR. F14 phải tách capability, user permission và engine readiness; thiếu một điều kiện thì không báo OCR upload thành công hoặc sẵn sàng giả.
- D9 chuyển từ PENDING_APPROVAL lịch sử sang **IMPLEMENTER_DECIDED** nhờ chỉ thị người dùng 15/12/2026, không nhờ merge #72/#74 hoặc một CI/smoke test. Owner/team approval vẫn chưa có evidence. Author/date/evidence ở decision record; không tạo ngày hoặc tên reviewer giả.
- M6 của [proposal F14](f14-operator-session-auth-proposal-v1.md) phải có test L3 synthetic qua NestJS → OCR → persistence dùng một lần, kiểm riêng JPEG, PDF có lớp chữ và PDF scan, rồi review snapshot/audit actor từ phiên. Không gửi fixture vào DB nghiệm thu; không mở local-demo để thay thế controller có phiên. Lỗi engine phải giữ error/loading state và không tạo review audit thành công giả.
