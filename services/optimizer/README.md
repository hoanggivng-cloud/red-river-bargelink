# optimizer — HTTP nội bộ

Owner: TV1. Python 3.11; `GET /health` và
`POST /internal/v1/f5/solve` được triển khai cho research BASE CONTROL.
NestJS là bên gọi; không publish port service này cho frontend.

Setup từ thư mục này: tạo venv Python 3.11, `python -m pip install -e ".[dev]"`.
Chạy từ root repository:
`python -m uvicorn bargelink_optimizer.app:app --host 127.0.0.1 --port 8001`.
Kiểm tra: `ruff check .`, `ruff format --check .`, `pytest`.
F5 core `solve_plan()` có binary MILP research-only bằng OR-Tools/SCIP. Risk
simulation và emission accounting có implementation nghiên cứu; HTTP F5 v2 hiện chỉ
chấp nhận precomputed risk vì chưa có time model được phê duyệt. Các core chỉ dùng
coefficients đã cấp, không tự tạo probability hoặc emission factors.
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

## TV1 F4 and F5 v2 HTTP integration

This service also mounts the TV1 `f4.1` break-even router at `POST
/v1/breakeven` and the `planning-optimizer-http.v2` route at `POST
/internal/v2/f5/solve`. The existing `planning-optimizer-http.v1` route remains
mounted at `POST /internal/v1/f5/solve`; it retains its own envelope and calls
`solve_plan()` in cheapest mode. The v2 route reuses the original MILP through
multi-stage epsilon constraints; it is not AUGMECON. It accepts `cheapest`,
`balanced` with explicit `epsilon_kgco2e`, and `green` with explicit `delta_vnd`.

All F5 solves are pinned to the approved synthetic BASE CONTROL research package.
Balanced/green parameters remain explicit proposed research inputs, not an approved
operational policy. Monte Carlo requests fail closed while the approved time-model
registry is empty. F4 synthetic input is rejected unless `OPTIMIZER_ALLOW_SYNTHETIC=true`.
No TV2 pending source values are mapped into either optimizer contract.

### Reproducible local run

From the repository root:

```sh
cd services/optimizer
uv venv .venv --python 3.11
uv pip install --python .venv/bin/python -e '.[dev]'
F5_RESEARCH_ROOT=../.. OPTIMIZER_ALLOW_SYNTHETIC=true \
  .venv/bin/uvicorn bargelink_optimizer.app:app --host 127.0.0.1 --port 8001
```

With that loopback service running, the real NestJS adapters can be exercised with:

```sh
cd apps/backend
OPTIMIZER_URL=http://127.0.0.1:8001 \
OPTIMIZER_ALLOW_INSECURE_LOOPBACK=true \
F4_OPTIMIZER_INTEGRATION_TEST=1 \
F5_V2_OPTIMIZER_INTEGRATION_TEST=1 \
F5_V2_OPTIMIZER_TIMEOUT_MS=60000 \
npm test -- --runInBand --runTestsByPath \
  src/integrations/breakeven-optimizer.client.integration.spec.ts \
  src/integrations/f5-v2-optimizer.client.integration.spec.ts
```

The Python F4 and F5 v2 contract tests use HTTP TestClient with the actual exact
arithmetic and SCIP solver. Run `pytest -q` for the default Python suite and
`pytest -o addopts='' -m interop -q` for the separately marked real Backend-to-Python
interoperability test. See [F5 HTTP v2](F5_HTTP_SERVICE_V2.md),
[multiobjective semantics](MULTIOBJECTIVE_V1.md), and
[Monte Carlo limits](MONTE_CARLO_V1.md) for the wire and research boundaries.
