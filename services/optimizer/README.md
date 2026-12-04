# optimizer — HTTP nội bộ

Owner: TV1. Python 3.11; chỉ `GET /health` được triển khai.
NestJS là bên gọi; không publish port service này cho frontend.

Setup từ thư mục này: tạo venv Python 3.11, `python -m pip install -e ".[dev]"`.
Chạy `python -m uvicorn bargelink_optimizer.app:app --port 8001`.
Kiểm tra: `ruff check .`, `ruff format --check .`, `pytest`.
F5 core `solve_plan()` đã có binary MILP research-only bằng OR-Tools/SCIP.
Chưa có HTTP solve endpoint; simulation/emissions vẫn là stub, core chỉ dùng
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
approval thành production approval. Không cập nhật root memory trong milestone giới
hạn chỉ Python Optimizer.
