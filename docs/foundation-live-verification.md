# Foundation — kiểm thử lại trên môi trường thật, 16/10/2026

Kết luận: cấu trúc và chức năng Foundation đang hoạt động; lint, typecheck, unit/integration/browser tests và build cục bộ đã pass. Dependency audit vẫn FAIL như bảng dưới. Không reset DB, không xóa dữ liệu/volume, không tạo lại scaffold và không triển khai nghiệp vụ W2–W8. Chưa đóng toàn bộ gate W1 vì audit dependency và xác nhận CI/nhóm vẫn còn việc phải làm.

## Môi trường và dữ liệu được giữ nguyên

- Node 24.15.0; Python 3.11.17; Docker Engine 29.1.2; browser E2E dùng Chrome headless có sẵn.
- `DATABASE_URL` local: host `localhost`, port `5433`, database `bargelink`. Trong backend container: host `db`, port `5432`, cùng database. Không đưa thông tin xác thực vào báo cáo.
- Volume vẫn là `dattsm_postgres_data`, tạo lúc `2026-10-15T17:41:31Z`. DB OID trước và sau test là `16384`; `_prisma_migrations` giữ 1 bản ghi, `spatial_ref_sys` giữ 8500 bản ghi. Các kiểm tra DB chỉ SELECT.
- Schema không có bảng domain. Migration `20261015000000_enable_postgis` chỉ `CREATE EXTENSION IF NOT EXISTS postgis`; đã áp dụng, checksum khớp tệp SQL, không có migration pending. Không chạy thêm migration vì không cần.
- `prisma:seed` hiện là no-op và đã chạy thành công; không tạo dữ liệu domain. Đây là chủ ý của Foundation, không phải seed nghiệp vụ đã hoàn tất.

## Kết quả

Các lệnh chạy trong thư mục module tương ứng; Python dùng executable trong `.venv/Scripts/`.

| Thành phần | Kiểm tra/lệnh | Trạng thái | Evidence |
|---|---|---|---|
| DATABASE_URL / Prisma / PostGIS | Prisma `$queryRaw` qua adapter pg | PASS | Đúng DB; PostgreSQL 16; PostGIS 3; tính hình học read-only trả `POINT(106 21)` |
| Prisma schema | `npx prisma validate` | PASS | Schema hợp lệ, không thêm model domain |
| Migrations | `npx prisma migrate status` và test checksum | PASS | 1 migration, đã đồng bộ, không cần migrate/reset |
| Seed | `npm run prisma:seed` | PASS | No-op; số đếm DB trước/sau giữ nguyên |
| NestJS | lint, typecheck, unit, e2e, build | PASS | 6 unit tests; 1 Jest e2e dùng mock dependency; build thành công |
| HTTP nội bộ | Fetch từ container backend tới optimizer/ocr `/health` | PASS | Cả hai HTTP 200, `status=ok`, không publish Python ra host |
| Live integration | `cd tests`, `npm run test:integration` | PASS | 6 test, không mock DB/API |
| React / NestJS trên Chrome | `cd tests`, `npm run test:e2e` | PASS | 3 browser tests; đọc API thật, hiển thị health, refresh, loading/error/retry/degraded |
| Frontend | `npm run lint`, `npm run typecheck`, `npm test`, `npm run build` | PASS | ESLint, TS strict, 3 unit tests với Vitest và Vite build thành công |
| Optimizer | `ruff check .`, `ruff format --check .`, `python -m mypy`, `pytest` | PASS | 8 source files qua mypy, 2 pytest pass |
| OCR nhẹ | `ruff check .`, `ruff format --check .`, `python -m mypy`, `pytest` | PASS | 3 source files qua mypy, 14 pytest pass |
| Python package build | `python -m pip wheel --no-deps --no-build-isolation --wheel-dir ../../.tools/foundation-wheels .` | PASS | Wheel cho cả hai service, không cài extra OCR nặng |
| Python dependencies | `python -m pip check` | PASS | Không broken requirements trong cả hai venv |
| Test tooling | `npm ci`, `npm run lint`, `npm run wait`, `npm test` trong tests | PASS | Lockfile riêng; readiness gate trước test; audit khi cài: 0 vulnerabilities |
| Docker Compose config | `docker compose config --quiet` | PASS | Cấu hình/env hợp lệ, DB healthy, 5 container chạy |
| Compose startup hiện có | `docker compose up -d --no-build` | PASS | Idempotent, không recreate DB; health tiếp tục ok |
| Compose rebuild | `docker compose up --build -d` | PASS | Build thành công sau cập nhật config dev Python; DB/volume giữ nguyên |
| Frontend image cập nhật | `docker compose up --build -d frontend` | PASS | Build từ lockfile có Vitest; đã chạy lại cả 6 integration và 3 Chrome E2E sau khi image chạy |
| CI YAML | Parse bằng js-yaml, kiểm tra job và mypy step | PASS | Có job `foundation-live`, paths gồm tests, Python job chạy mypy |
| Hosted GitHub Actions | Push/PR | TODO | Chưa push hoặc chạy workflow trên GitHub, không tuyên bố CI xanh |
| Backend dependency audit | `npm audit --json` | FAIL | 25 advisory entries: 21 moderate, 4 high; chưa sửa dependency trong lượt kiểm thử này |

`GET http://localhost:3000/api/v1/health` trên môi trường thật:

```json
{"status":"ok","db":"up","optimizer":"up","ocr":"up"}
```

Frontend http://localhost:5173 gọi NestJS http://localhost:3000/api/v1; Swagger http://localhost:3000/api/docs. Browser test ghi nhận mọi fetch/XHR của trang chỉ tới health NestJS. Integration xác minh CORS, lỗi 404 theo envelope chuẩn và OpenAPI có `/api/v1/health`.

Hai test nhánh lỗi UI dùng network interception trong browser: không chứng minh failure/recovery của service thật và không dừng container. Test happy path và lần retry sau network error thực sự gọi stack đang chạy. Đây là kiểm thử Foundation, không phải end-to-end luồng logistics.

Mypy đã được thêm vào dev extra và CI cho cả hai Python service; cấu hình phân tích `src/`, `check_untyped_defs=true`, chưa strict toàn bộ. Python tests vẫn có cảnh báo deprecation từ Starlette TestClient/httpx; không test fail.

## Thay đổi trong lượt này

- Thêm `tests/` package và lockfile, 6 test integration read-only, 3 browser E2E, readiness gate và ESLint.
- Thêm mypy vào dev dependencies/cấu hình Python; bỏ cache/build artifact khỏi git/Docker context.
- Thêm 3 unit test cho frontend API client bằng Vitest (dữ liệu trả về/cancellation signal, HTTP lỗi, lỗi mạng), chạy trong CI frontend. Không thay source runtime frontend.
- CI có job `foundation-live`: dựng stack riêng trên runner, dùng `prisma migrate deploy` an toàn, đợi health rồi chạy integration/browser E2E. Cấu hình đã kiểm cú pháp; việc chạy hosted còn TODO.
- Cập nhật README, CONTRIBUTING và hướng dẫn test. Không đổi source nghiệp vụ, schema, SQL migration, domain seed hoặc kiến trúc.

## Hoạt động thực tế và TODO

Đã hoạt động: PostgreSQL/PostGIS, Prisma kết nối, theo dõi migration, health aggregation có timeout, HTTP NestJS → Python nội bộ, Swagger, lỗi chuẩn/CORS, trang React health và retry, hằng số TEU, tính/kiểm tra check digit ISO 6346.

Skeleton/TODO ngoài Foundation: MILP, Monte Carlo, CO₂e và validator (TV1); OCR pipeline/model/EIR upload/xác nhận (TV3 + TV5); chín bảng domain, CRUD/API và seed nghiệp vụ (TV5); tám màn hình nghiệp vụ (TV6). Không triển khai các phần đó trong lượt này.

Để đóng Foundation/W1:

1. TV1 + TV5 rà và xử lý/ghi quyết định về cảnh báo dependency còn lại; không dùng `audit fix --force` hoặc downgrade major tự động.
2. TV1 push/PR theo quy trình nhóm, xác nhận toàn bộ GitHub CI gồm job live trên runner; bổ sung username CODEOWNERS khi có thông tin thật.
3. TV2 xác nhận nguồn dữ liệu/data feasibility W1; TV4 xác nhận checklist acceptance/backlog; TV1 + TV5 chốt các draft contract trước triển khai W2. Các mục này chưa thể suy ra là hoàn tất từ test kỹ thuật.

Hướng dẫn chạy lại: [tests/README.md](../tests/README.md). Báo cáo bootstrap ban đầu: [verification.md](verification.md).
