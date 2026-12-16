# TV1-W4 — F5 HTTP Service v1

Trạng thái: service Python triển khai HTTP baseline Backend
`planning-optimizer-http.v1` với input `f5-offline.1`, chỉ cho phép approved
synthetic scenario `TV1_BASE_CONTROL_APPROVED_20261124`. Approval này không phải
production hoặc service security approval.

## Endpoint và xử lý

- `GET /health` giữ response `{"status":"ok"}`; health không xác minh solver.
- `POST /internal/v1/f5/solve` nhận đúng envelope của
  [Backend F5 HTTP contract](../../docs/api/f5-http-integration-contract-v1.md).
- Request validation kiểm exact keys, contract/schema versions, UUID correlation,
  idempotency key, cheapest objective, integer budget 1..60s, research provenance,
  schema, boundary sidecar evidence và JCS digest.
- `rfc8785==0.1.4` canonicalizes đúng RFC 8785; HTTP input hash kiểm trên riêng
  `f5_input` bytes. Approved BASE vector:
  `090ff43bc98f7feb8903035f46f37ed62e48d37d41c53414bb1350c25721c036`.
  Reordering JSON object keys không đổi hash. Float/non-safe integer bị schema/core
  validation từ chối; request object không bị mutate.
- Trước admission, service so payload canonical với source pin đã kiểm manifest/
  artifact hashes, rồi validate `f5-offline.1` và external road/gross/ICD prechecks.
  Package hiện chỉ cấu hình sidecar của đúng BASE CONTROL. Contract envelope hiện
  không mang các sidecar precheck mà core cần; vì vậy service không giả định hoặc
  nhận payload khác bằng cách bịa sidecar.
- Solver chạy đồng bộ qua threadpool; không tạo background jobs. Semaphore mặc định
  giới hạn một solve/process. Full capacity trả HTTP503, code `OPTIMIZER_UNAVAILABLE`,
  `retryable=true`, `Retry-After: 1` trước admission. Sau admission, lỗi trả500
  `SOLVER_INTERNAL_ERROR`, `retryable=false`; không tự retry. Service stateless:
  request lặp lại tính lại, không hứa exactly-once execution.
- Request budget mặc định adapter là45s, max60s; adapter deadline budget+15s. Native
  SCIP được giới hạn bởi remaining solver budget sau validation. HTTP disconnect
  không thể ngắt an toàn thread/native solve đã chạy; work có thể tiếp tục đến khi
  SCIP hết budget. Request sau marker có thể có outcome ambiguous cho Backend.

## Mapping result/error

| Core status | HTTP response | termination reason | assignment/metrics |
|---|---:|---|---|
| OPTIMAL | 200 | OPTIMALITY_PROVEN | nghiệm đầy đủ đã validate |
| FEASIBLE | 200 | TIME_LIMIT | incumbent đầy đủ đã validate |
| INFEASIBLE | 200 | NO_FEASIBLE_SOLUTION | arrays rỗng, metrics null |
| TIMEOUT | 200 | TIME_LIMIT | arrays rỗng, metrics null; không trả incumbent một phần |
| lỗi sau admission | 500 | SOLVER_INTERNAL_ERROR | sanitized error envelope; retryable false |

Response echo versions, request/plan/key/hash, solver version, assignments, fixed
trip costs, exact metrics và diagnostics theo adapter. Invalid JSON/envelope/input/hash
trả400 với error envelope; objective/provenance/unsupported feature trả422.
Không dùng FastAPI default error body cho endpoint.

## Chạy và kiểm tra

Python 3.11, OR-Tools9.15.6755 với SCIP10.0.0/SoPlex8.0.0; RFC8785 library nêu trên.
Local chỉ bind loopback:

```sh
python -m pip install -e '.[dev]'
F5_RESEARCH_ROOT=/path/to/repo python -m uvicorn bargelink_optimizer.app:app --host 127.0.0.1 --port 8001
ruff check .
ruff format --check .
pytest -q
```

Test happy path dùng HTTP TestClient nhưng gọi SCIP thật trên approved BASE. TCP solve
evidence riêng ở `evidence/base-control-http-v1.json`. Một lượt gọi qua NestJS
`F5HttpAdapter` thật đạt `OPTIMAL/succeeded`, 16 assignments, 152556800 VND và
3000 kgCO₂e; không gọi Worker, PostgreSQL hoặc ghi allocations.

Chưa có TLS/mTLS trong service này, auth service-to-service, network policy, process
supervisor limit hoặc production deployment config. Uvicorn process count phải được
giữ phù hợp với giới hạn tài nguyên; semaphore chỉ giới hạn concurrency trong một
process. Không đặt cổng public. Python dependency/lockfile chưa pin toàn bộ transitive
graph; version OR-Tools/SCIP và RFC8785 library được pin trực tiếp.

Để nhận scenario khác, cần update contract/approval/source-sidecar delivery and review.
BASE synthetic solve không chứng minh cước, season, booking, weight, emissions calibration
hay production logistics truth. Planning POST/production worker vẫn bị gate riêng.
