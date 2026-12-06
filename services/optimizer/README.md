# optimizer — HTTP nội bộ

Owner: TV1. Python 3.11; có `GET /health`, F4 HTTP f4.1 (`POST /v1/breakeven`) và F5 offline synthetic (chưa có API F5).
NestJS là bên gọi; không publish port service này cho frontend.

Setup từ thư mục này: tạo venv Python 3.11, `python -m pip install -e ".[dev]"`.
Chạy `python -m uvicorn bargelink_optimizer.app:app --port 8001`.
Kiểm tra: `ruff check .`, `ruff format --check .`, `pytest`.
F4: `breakeven.py` và `breakeven_api.py` theo [contract f4.1](../../docs/api/optimizer-contract.md). Monte Carlo (`simulation.py`) và CO₂e (`emissions.py`) vẫn là stub.

F5: `milp.solve_plan()` dùng OR-Tools/SCIP; `validator.validate_plan()` kiểm độc lập R1–R7 và chi phí. Chỉ chạy offline trên synthetic, chưa có API F5. Xem [phạm vi, giả định và cách chạy](../../docs/model/f5-offline-spec.md).

```powershell
python scripts/run_f5.py --input tests/fixtures/f5/mixed.json --output .cache/f5-mixed.json
python scripts/run_f5.py --input tests/fixtures/f5/mixed.json --validate-plan .cache/f5-mixed.json
python scripts/gen_f5_fixtures.py --check
python -m pytest tests/test_f5_offline.py tests/test_f5_cli.py
```

Ngân sách solver mặc định 60 giây; INFEASIBLE/TIMEOUT không có plan. Tiền kỳ vọng trả chuỗi hữu tỉ chính xác; mọi ví dụ và hệ số R7 là synthetic.

F7: `f7_baselines.py` (ALL_ROAD / ALL_MULTIMODAL / GREEDY), `f7_benchmark.py`, `f7_charts.py`; chạy `python scripts/run_f7.py --out-dir <thư mục>` (mặc định ghi đè `benchmarks/f7/` – bộ synthetic cũ `f7-gen.1`, 272 dòng, khác bộ stress 480 ca). Test: `python -m pytest tests/test_f7.py`. Chỉ synthetic, không suy ra tiết kiệm thực.
Xem [hướng dẫn chung](../../CONTRIBUTING.md) và [kết quả kiểm tra](../../docs/verification.md).
