# Interop: Python F5 HTTP ↔ Backend `F5HttpAdapter` thật

Kiểm thử này chạy **service Python thật** (uvicorn, loopback) và gọi nó bằng **`F5HttpAdapter` thật
của Backend** (`apps/backend/src/integrations/f5-http.adapter.ts`, không sửa). Chỉ có lớp
transport (Node `fetch`) do `f5_backend_client.ts` cung cấp — đó là điểm tiêm của chính adapter
(`F5_HTTP_TRANSPORT`). Không phụ thuộc scratchpad hay worktree khác; mọi đường dẫn tương đối repo.

## Yêu cầu một lần

| Thành phần | Cách có |
|---|---|
| Python 3.11 + gói optimizer | `cd services/optimizer && python -m pip install -e ".[dev]"` |
| Node.js ≥ 20 | cài Node (đã thử với 24) |
| Phụ thuộc Backend (cung cấp `tsx`, `canonicalize`, `@nestjs/*`) | `cd apps/backend && npm ci --ignore-scripts` |

`--ignore-scripts` bỏ qua postinstall/`prisma generate`: adapter không cần Prisma client.
`node_modules/` đã nằm trong `.gitignore`.

## Chạy

```bash
cd services/optimizer
pytest tests/test_f5_backend_interop.py -v        # chỉ bộ interop
pytest -m "not interop"                            # toàn bộ trừ interop
F5_INTEROP_REQUIRED=1 pytest tests/test_f5_backend_interop.py   # thiếu Node/deps => FAIL, không SKIP
```

Thiếu Node hoặc `apps/backend/node_modules` thì test **SKIP** kèm lý do chính xác (không báo PASS
giả). Đặt `F5_INTEROP_REQUIRED=1` (ví dụ trong CI) để biến SKIP thành FAIL.

Chạy tay client với một server đang chạy:

```bash
cd apps/backend
node_modules/.bin/tsx --tsconfig tsconfig.json ../../services/optimizer/tests/interop/f5_backend_client.ts http://127.0.0.1:8001 base
# scenario: base | infeasible | padded
```
(Server cần `OPTIMIZER_ALLOW_SYNTHETIC=true` vì dữ liệu BASE là synthetic.)

## Phủ

| Test | Kiểm |
|---|---|
| `test_base_optimal_with_correlation_echo` | BASE → OPTIMAL, 152.556.800 VND, 16 phân bổ, echo request/plan/key |
| `test_infeasible_...` | `emission_cap=0` → INFEASIBLE hợp lệ (không phải lỗi) |
| `test_overload_429_then_backend_retry_succeeds[...]` | 429 → Backend chờ `Retry-After` 5 s → request_id mới → 200. Cả khi `busy_parse_gate` đã cạn (hồi quy TV1-06E) |
| `test_overload_retry_exhausted_...` | 429 hai lần → `F5RetryableNotAcceptedError`, solver Python không chạy cho request bị từ chối |
| `test_residual_null_echo_429_...` | Giới hạn còn lại: id nằm ngoài cửa sổ tiền tố + hết gate parse → 429 echo null → Backend `F5UnsupportedContractVersionError` (phân loại sai nhưng fail closed, không retry) |

Mỗi test overload mất ~5–12 s (Backend thật chờ đúng `Retry-After`).
