# optimizer — HTTP nội bộ

Owner: TV1. Python 3.11; có `GET /health` và F4 HTTP f4.1 (`POST /v1/breakeven`).
NestJS là bên gọi; không publish port service này cho frontend.

Setup từ thư mục này: tạo venv Python 3.11, `python -m pip install -e ".[dev]"`.
Chạy `python -m uvicorn bargelink_optimizer.app:app --port 8001`.
Kiểm tra: `ruff check .`, `ruff format --check .`, `pytest`.
F4: `breakeven.py` và `breakeven_api.py` theo [contract f4.1](../../docs/api/optimizer-contract.md). F5 (`milp.py`), Monte Carlo (`simulation.py`) và CO₂e (`emissions.py`) vẫn là stub.
Xem [hướng dẫn chung](../../CONTRIBUTING.md) và [kết quả kiểm tra](../../docs/verification.md).
