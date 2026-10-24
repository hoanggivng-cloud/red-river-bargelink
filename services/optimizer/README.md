# optimizer — HTTP nội bộ

Owner: TV1. Python 3.11; chỉ `GET /health` được triển khai.
NestJS là bên gọi; không publish port service này cho frontend.

Setup từ thư mục này: tạo venv Python 3.11, `python -m pip install -e ".[dev]"`.
Chạy `python -m uvicorn bargelink_optimizer.app:app --port 8001`.
Kiểm tra: `ruff check .`, `ruff format --check .`, `mypy`, `pytest`. Mypy phân tích `src/` và kiểm tra cả thân hàm chưa khai báo kiểu; chưa bật strict toàn bộ vì interface nghiệp vụ vẫn là draft.
Các thuật toán là stub, chưa giải bài toán hoặc mô phỏng.
Xem [hướng dẫn chung](../../CONTRIBUTING.md) và [kết quả kiểm tra](../../docs/verification.md).
