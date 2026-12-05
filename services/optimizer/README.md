# optimizer — HTTP nội bộ

Owner: TV1. Python 3.11; `GET /health` và
`POST /internal/v1/f5/solve` được triển khai cho research BASE CONTROL.
NestJS là bên gọi; không publish port service này cho frontend.

Setup từ thư mục này: tạo venv Python 3.11, `python -m pip install -e ".[dev]"`.
Chạy từ root repository:
`python -m uvicorn bargelink_optimizer.app:app --host 127.0.0.1 --port 8001`.
Kiểm tra: `ruff check .`, `ruff format --check .`, `pytest`.
F5 core `solve_plan()` đã có binary MILP research-only bằng OR-Tools/SCIP.
Simulation/emissions vẫn là stub, core chỉ dùng
coefficients đã cấp và kiểm tra, không tự tạo probability/emission factors.
Xem [hướng dẫn chung](../../CONTRIBUTING.md) và [kết quả kiểm tra](../../docs/verification.md).

## TV1-W3 — F5 MILP core

Chi tiết mô hình, phạm vi số học, bằng chứng và giới hạn nằm trong
[F5 core v1](F5_CORE_V1.md). Chạy BASE thật từ thư mục `services/optimizer`:

```sh
python -m bargelink_optimizer.research_base --repo-root ../..
```

Runner chỉ đọc bộ BASE được pin approval/manifest/hash. JSON trên stdout là output
solver vừa thực thi; không sửa TV2 artifacts. Thêm `--solver-log` nếu muốn native SCIP
log (stdout lúc đó chứa cả log và JSON). Không gọi Backend/DB/HTTP.

Memory TV1-W3, 04/12/2026, branch `feature/optimizer-f5-milp-core`:
BASE đạt OPTIMAL, objective 152556800 VND, emissions 3000 kgCO₂e; 7 lô multimodal,
9 lô ROAD, 0 violations. Python 39 tests PASS, Ruff check/format PASS, pip check PASS.
Evidence đã lưu riêng trong `evidence/base-control-milp-v1.json`; không nâng research
approval thành production approval.

## TV1-W4 — F5 HTTP service

Contract/request/response, JCS vector, test results và vận hành được mô tả tại
[F5 HTTP Service v1](F5_HTTP_SERVICE_V1.md). Endpoint hiện chỉ nhận đúng payload BASE
được pin và approval research; artifacts cần thiết phải có tại repository root hoặc
được mount và chỉ định bằng `F5_RESEARCH_ROOT`. Service từ chối payload khác dù hợp lệ
theo schema cho tới có source-sidecar contract cho chúng.

Local-only:

```sh
python -m uvicorn bargelink_optimizer.app:app --host 127.0.0.1 --port 8001
pytest -q tests/test_f5_http.py
```

`F5_MAX_CONCURRENT_SOLVES` mặc định 1, từ chối admission quá tải bằng 503
`OPTIMIZER_UNAVAILABLE`, `retryable=true`, `Retry-After: 1` trước khi solve bắt đầu.
Sau khi đã admit, lỗi là non-retryable và service không chạy solver nền. HTTP client
disconnect không hủy được native SCIP đang chạy; SCIP có budget nội bộ tối đa 60 giây.
Local loopback chưa bật TLS/mTLS. Không expose service lên public/network chưa bảo vệ.
