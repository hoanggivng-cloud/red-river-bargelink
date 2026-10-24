# ocr — HTTP nội bộ

Owner: TV3. Python 3.11; chỉ `GET /health` được triển khai.
NestJS là bên gọi; không publish port service này cho frontend.

Setup từ thư mục này: tạo venv Python 3.11, `python -m pip install -e ".[dev]"`.
Chạy `python -m uvicorn bargelink_ocr.app:app --port 8002`.
Kiểm tra: `ruff check .`, `ruff format --check .`, `mypy`, `pytest`. Mypy phân tích `src/` và kiểm tra cả thân hàm chưa khai báo kiểu; chưa bật strict toàn bộ vì interface nghiệp vụ vẫn là draft.
OCR nặng: pip install -e ".[dev,ocr]"; Docker: docker compose build --build-arg INSTALL_OCR=true ocr. Mặc định không tải model và không cài extra OCR.
Xem [hướng dẫn chung](../../CONTRIBUTING.md) và [kết quả kiểm tra](../../docs/verification.md).
