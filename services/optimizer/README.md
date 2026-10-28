# optimizer — HTTP nội bộ

Owner: TV1. Python 3.11; chỉ `GET /health` được triển khai.
NestJS là bên gọi; không publish port service này cho frontend.

Setup từ thư mục này: tạo venv Python 3.11, `python -m pip install -e ".[dev]"`.
Chạy `python -m uvicorn bargelink_optimizer.app:app --port 8001`.
Kiểm tra: `ruff check .`, `ruff format --check .`, `mypy`, `pytest`. Mypy phân tích `src/` và kiểm tra cả thân hàm chưa khai báo kiểu; chưa bật strict toàn bộ vì interface nghiệp vụ vẫn là draft.
F4 hòa vốn: lõi tính toán `breakeven.py` đã có (hàm thuần, test bằng dữ liệu synthetic trong `tests/fixtures/`), chưa có route HTTP — chờ TV5 duyệt hợp đồng; xem [đặc tả F4](../../docs/model/f4-breakeven-spec.md). MILP, validator, mô phỏng, phát thải vẫn là stub.
Xem [hướng dẫn chung](../../CONTRIBUTING.md) và [kết quả kiểm tra](../../docs/verification.md).
