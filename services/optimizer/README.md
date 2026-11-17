# optimizer — HTTP nội bộ

Owner: TV1. Python 3.11; có `GET /health`, F4 HTTP f4.1 và F5 offline synthetic.
NestJS là bên gọi; không publish port service này cho frontend.

Setup từ thư mục này: tạo venv Python 3.11, `python -m pip install -e ".[dev]"`.
Chạy `python -m uvicorn bargelink_optimizer.app:app --port 8001`.
Kiểm tra: `ruff check .`, `ruff format --check .`, `mypy`, `pytest`. Mypy phân tích `src/` và kiểm tra cả thân hàm chưa khai báo kiểu; chưa bật strict toàn bộ vì interface nghiệp vụ vẫn là draft.
F4: `breakeven.py` và `POST /v1/breakeven` theo [contract f4.1](../../docs/api/optimizer-contract.md); không thay đổi trong tác vụ F5.

F5: `milp.solve_plan()` dùng lại OR-Tools/SCIP của toy; `validator.validate_plan()` kiểm độc lập R1–R7 và chi phí. Chỉ chạy offline trên synthetic, chưa có API F5. Xem [phạm vi, giả định và cách chạy](../../docs/model/f5-offline-spec.md).

```powershell
python scripts/run_f5.py --input tests/fixtures/f5/mixed.json --output .cache/f5-mixed.json
python scripts/run_f5.py --input tests/fixtures/f5/mixed.json --validate-plan .cache/f5-mixed.json
python scripts/gen_f5_fixtures.py --check
python -m pytest tests/test_f5_offline.py tests/test_f5_cli.py
```

Ngân sách solver mặc định 60 giây; INFEASIBLE/TIMEOUT không có plan. Tiền kỳ vọng trả chuỗi hữu tỉ chính xác; mọi ví dụ và hệ số R7 là synthetic. `simulation.py` và `emissions.py` vẫn là stub; không triển khai Monte Carlo, mô hình CO2e hoặc F7 trong luồng này.
Xem [hướng dẫn chung](../../CONTRIBUTING.md) và [kết quả kiểm tra](../../docs/verification.md).
