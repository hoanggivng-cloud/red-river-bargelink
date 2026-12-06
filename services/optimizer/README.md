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

## TV1-06H — tích hợp F4/F7 trên nền `main`

F5 chuẩn là **core dict của `main`** (`f5_input.py`, `milp.py`, `validator.py`, service
HTTP trong `app.py`). Không có lõi F5 thứ hai: F4 và F7 chỉ bổ sung quanh nó.

| Phần | Nơi | Ghi chú |
|---|---|---|
| F4 hòa vốn | `breakeven.py`, `breakeven_api.py`, `POST /v1/breakeven` ([contract f4.1](../../docs/api/optimizer-contract.md)) | Cần `OPTIMIZER_ALLOW_SYNTHETIC=true` cho dữ liệu synthetic; không đụng F5 |
| F7 baseline/benchmark | `f7_baselines.py`, `f7_benchmark.py`, `f7_charts.py`, `scripts/run_f7.py` | Gọi `milp.solve_plan` và `validate_plan` của `main`; xem bên dưới |
| Giới hạn tài nguyên (**PROPOSED**) | `app.py` | Body > 4 MiB → 400 `INVALID_ENVELOPE`; > 120 lô hoặc > 50 chuyến → 422 `UNSUPPORTED_F5_FEATURE`; không dùng HTTP 413. Env `F5_MAX_BODY_BYTES`, `F5_MAX_SHIPMENTS`, `F5_MAX_TRIPS`. **Chưa được TV5 xác nhận.** |
| Interop Backend | `tests/test_f5_backend_interop.py`, `tests/interop/` | Xem [tests/interop/README.md](tests/interop/README.md) |

### F7

```sh
python scripts/run_f7.py --out-dir .cache/f7                       # đủ 4 cỡ × (5 + 10) seed
python scripts/run_f7.py --sizes 10 30 --validation-seeds 20270101 --out-dir .cache/f7
```

Kết quả mặc định ghi vào `.cache/` (đã ignore), **không commit artifact**. Dữ liệu 100%
synthetic; saving phản ánh hệ số bịa của generator, không phải kinh tế thực.
Generator `f7-gen.2` khác bản nhánh feature (`f7-gen.1`) chỉ ở những điểm core của `main`
bắt buộc: lô đồng kích cỡ (core từ chối lô 20ft+40ft), mọi chuyến khởi hành sau khi mọi lô
sẵn sàng (điều kiện bằng chứng ICD), và sidecar precheck synthetic *không ràng buộc*
(road time, tổng trọng lượng, bằng chứng ICD) sinh kèm mỗi instance. Digest vàng mới nằm
trong `tests/test_f7.py` (tự ghim generator, không phải bằng chứng ngoài). Thông số vẫn là
`SYN_F7_*` trong file provenance cạnh kết quả; **không** thêm vào `data/source_registry.csv`.
`--time-limit-ms` được thay bằng `--time-budget-s` (số nguyên 1..60, đúng chữ ký `solve_plan`);
suite "fixtures" của nhánh feature không được mang sang (nó phụ thuộc fixture SYN_F5).
INFEASIBLE thật qua HTTP chưa kiểm được vì service pin BASE; F7 kiểm INFEASIBLE trực tiếp
trên core.

### Kiểm tra

```sh
ruff check . && ruff format --check . && mypy      # mypy chỉ phủ các module F7
pytest                                             # interop bị deselect mặc định
F5_INTEROP_REQUIRED=1 pytest -m interop            # cần Node + `npm ci --ignore-scripts` ở apps/backend
```

### Docker

`docker build` mặc định (context `services/optimizer`, như `docker-compose.yml`) **không**
chứa gói BASE nên service khởi động nhưng mọi solve trả 503 `OPTIMIZER_UNAVAILABLE` (fail
closed). Để đóng gói đúng 8 file BASE đã pin (cần BuildKit):

```sh
python scripts/stage_research_context.py --repo-root ../.. --out ../../.cache/research-stage
docker build --build-context research=../../.cache/research-stage -t bargelink-optimizer .
```

Hoặc mount cây đó read-only và đặt `F5_RESEARCH_ROOT`. Không dùng `docker-compose.yml`
này để chạy solve cho tới khi TV5 chọn cách triển khai. Phần staging/tải BASE được test không
cần Docker; **bản build Docker chưa được kiểm** (daemon tắt trong phiên này).
