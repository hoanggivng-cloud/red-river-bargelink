# Sẵn sàng runtime OCR v1

Trạng thái: **đề xuất; D9 `PENDING_APPROVAL`**, kiểm tra ngày 14/12/2026. PR #71 không có review/comment và `AGENTS.md` chưa ghi quyết định D9; không có approval evidence tìm thấy. Tài liệu này không đổi code, Dockerfile hay Compose. Không áp dụng endpoint hoặc thay đổi đóng gói OCR trước các phê duyệt tương ứng.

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
- CI `ocr-docker.yml` build với `INSTALL_OCR=true` và chạy `smoke_test.py` ở chế độ offline và model-missing. Lần chạy gần nhất trên `main` (11/12/2026) thành công.

## 3. Vì sao OCR trên cổng 8002 thiếu phụ thuộc

Quan sát ngày 14/12/2026, chỉ đọc, không gửi tài liệu vào tiến trình này:

- Lệnh: Python 3.11 của Homebrew, `-m uvicorn bargelink_ocr.app:app --host 127.0.0.1 --port 8002`, `PYTHONPATH=src`, `BARGELINK_OCR_WARMUP=0`. Tiến trình cha là một phiên agent khác, khởi động ngày 12/12/2026.
- Thư viện được nạp từ `/private/tmp/bargelink-ocr-f3-real-http-venv`: chỉ có `fastapi`, `uvicorn`, `pdfplumber` và các phụ thuộc gốc. Không có `numpy`, `cv2`, `paddle*`, `onnxruntime`, không có `pyvenv.cfg`.
- `~/.paddlex` rỗng, nên không có model sẵn.

Kết luận: môi trường này được dựng cho bài kiểm tra F3 real-HTTP chỉ dùng PDF có lớp chữ, không cài extra `ocr` và tắt warmup. `/health` trả `ok` vì đó là L1. Ảnh JPEG/PNG gửi tới sẽ nhận `OCR_ENGINE_UNAVAILABLE`. Môi trường nằm trong `/private/tmp`, có thể bị hệ điều hành dọn. Không sửa hoặc khởi động lại tiến trình này khi chưa có người sở hữu đồng ý.

## 4. Cách khởi động tái lập được

Mọi cách đều chạy trên loopback và chỉ được kiểm bằng tài liệu synthetic.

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

## 5. Đề xuất cần duyệt

Không có mục nào dưới đây được phê duyệt trong bằng chứng đã kiểm tra. D9 cần hai quyết định có phạm vi khác nhau: TV3 + TV5 chốt contract endpoint L2; TV3 + Infra chốt thay đổi build/Compose. Việc OCR Docker CI hiện có xanh hoặc một lần smoke test thành công không thay thế phê duyệt contract hay đóng gói. Approval date hiện chưa có.

1. **Compose** (TV3 + Infra; một phần của D9): truyền build arg, mặc định giữ `false` để không đổi môi trường hiện có.

   ```yaml
   ocr:
     build:
       context: ./services/ocr
       args:
         INSTALL_OCR: ${OCR_INSTALL_ENGINE:-false}
   ```

2. **Endpoint mức L2** (TV3 + TV5; một phần của D9): ví dụ `GET /v1/engine` trả `{"pdf_text": true, "image_ocr": true|false, "profile": "medium"}` mà không xử lý tài liệu. NestJS có thể dùng nó để báo năng lực OCR thật cho giao diện thay vì chỉ `/health`.
3. **Runbook demo**: trước buổi demo chạy `smoke_test.py` (L3) với OCR dùng cho demo; không coi `/health` là bằng chứng OCR ảnh hoạt động. Đây là hướng dẫn vận hành, không tự phê duyệt endpoint hoặc engine packaging.
