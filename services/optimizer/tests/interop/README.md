# Interop: Python F5 HTTP ↔ Backend `F5HttpAdapter` thật

Kiểm thử này chạy **service Python thật của `main`** (uvicorn, loopback) và gọi nó bằng
**`F5HttpAdapter` thật của Backend** (`apps/backend/src/integrations/f5-http.adapter.ts`,
không sửa). Chỉ lớp transport (Node `fetch`) do `f5_backend_client.ts` cung cấp, đó là
điểm tiêm của chính adapter. Mọi đường dẫn tương đối repo; không phụ thuộc scratchpad hay
worktree khác. Chưa phải tích hợp Backend hoàn chỉnh: chỉ chứng minh hai phía nói đúng
contract `planning-optimizer-http.v1`.

## Yêu cầu một lần

| Thành phần | Cách có |
|---|---|
| Python 3.11 + gói optimizer | `cd services/optimizer && python -m pip install -e ".[dev]"` |
| Node.js ≥ 20 (`.nvmrc`) | cài Node |
| Phụ thuộc Backend (cung cấp `tsx`) | `cd apps/backend && npm ci --ignore-scripts` |

## Chạy

```bash
cd services/optimizer
pytest                                   # mặc định: interop bị DESELECT (addopts -m "not interop")
pytest -m interop -v                     # chạy bộ interop; thiếu Node/deps => SKIP có lý do
F5_INTEROP_REQUIRED=1 pytest -m interop  # thiếu Node/deps => FAIL (CI dùng chế độ này)
```

`.github/workflows/optimizer-interop.yml` là workflow riêng (không sửa `ci.yml`) chạy
`F5_INTEROP_REQUIRED=1 pytest -m interop`; không có Node hay `tsx` thì job đỏ, không xanh giả.

Chạy tay client với server đang chạy (scenario `base | nonbase | provenance`):

```bash
cd apps/backend
node_modules/.bin/tsx --tsconfig tsconfig.json ../../services/optimizer/tests/interop/f5_backend_client.ts http://127.0.0.1:8001 base
```

## Phủ (10 kiểm tra)

| # | Kiểm | Kết quả quan sát được |
|---|---|---|
| 01 | BASE thật qua Backend | OPTIMAL, 152.556.800 VND, 3000 kgCO₂e, 16 phân bổ, echo request/plan/key |
| 02 | Digest | JCS của Backend = digest pin của service `090ff43b…c036`, 1 lần gọi 200 |
| 03 | Input khác BASE (`emission_cap=0`) | 422 `UNSUPPORTED_F5_FEATURE` → `F5HttpNonRetryableError`; **không** phải INFEASIBLE (service pin BASE; quyết định D2 chờ TV1/TV5) |
| 04 | INFEASIBLE (solver giả lập trạng thái) | HTTP 200 → kết quả `infeasible`, 0 phân bổ, không phải lỗi |
| 05 | TIMEOUT (giả lập) | kết quả `timed_out`, không retry |
| 06 | Solver crash sau admission | 500, đúng 1 lần gọi solver, không retry |
| 07 | Quá tải 503 + `Retry-After: 1` | Backend retry 1 lần, request_id mới, rồi 200 OPTIMAL |
| 08 | Quá tải hai lần | `F5RetryableNotAcceptedError`, solver không chạy |
| 09 | provenance không được phép | Backend từ chối trước khi gọi HTTP (0 attempt) |
| 10 | Thiếu gói research (image sai) | 503 một lần, không retry, solver không chạy (fail closed) |

Giả lập chỉ dùng cho 04, 05, 06, 10 (thay `solve_plan`); 01–03, 07–09 dùng SCIP thật.
**Giới hạn:** INFEASIBLE thật qua HTTP chưa chứng minh được vì service pin BASE; mục 04
chỉ chứng minh ánh xạ trạng thái. Mỗi test overload ~2–5 s.
