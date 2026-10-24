# Kiểm tra Foundation — 16/10/2026

Đây là báo cáo bootstrap ban đầu. Kiểm tra tiếp nối có test integration/browser E2E lưu trong repo và typecheck Python: [báo cáo môi trường thật](foundation-live-verification.md).

Máy dựng: Windows PowerShell, Node 24.15.0, npm 11.12.1, Python 3.11.17 (cài cục bộ trong workspace bằng uv), Docker Engine 29.1.2. Các venv/cache/công cụ tạm không đưa vào git. Chưa chạy CI trên GitHub vì chưa push.

| Hạng mục | Lệnh | Kết quả | Ghi chú |
|---|---|---|---|
| Scaffold backend | Nest CLI 11, `nest new apps/backend --package-manager npm --skip-git --skip-install --strict` | PASS | Sau đó thay hello world bằng health |
| Scaffold frontend | `create-vite apps/frontend --template react-ts` | PASS | Thay lint mặc định của template bằng ESLint theo yêu cầu |
| Backend install | `npm ci` | PASS | Lockfile riêng, postinstall generate Prisma 7.10.0 |
| Backend lint | `npm run lint` | PASS | Đã sửa lỗi lint ban đầu; không lint generated code |
| Backend types | `npm run typecheck` | PASS | TypeScript strict |
| Backend unit | `npm test` | PASS | 3 suites, 6 tests |
| Backend e2e | `npm run test:e2e` | PASS | 1 test; mock dependency để không cần DB trên CI |
| Backend build | `npm run build` | PASS | Output `dist/main.js`, khớp Docker CMD |
| Prisma schema | `npx prisma validate` | PASS | Không có model domain hoặc model kỹ thuật |
| Prisma empty-schema generate | `prisma generate` với schema không model | PASS | Đã kiểm chứng trước khi bỏ model kỹ thuật |
| Seed | `npm run prisma:seed` | PASS | No-op, không chèn dữ liệu |
| Frontend install | `npm ci` | PASS | Lockfile riêng |
| Frontend lint | `npm run lint` | PASS | ESLint |
| Frontend types | `npm run typecheck` | PASS | Strict |
| Frontend build | `npm run build` | PASS | Vite 8.3.4; sandbox lần đầu chặn subprocess, chạy lại ngoài sandbox thành công |
| Python environment | `uv venv --python 3.11` cho từng service, `python -m ensurepip` | PASS | Hai venv riêng; Windows sandbox chặn temp của ensurepip nên chạy ngoài sandbox |
| Optimizer install | `python -m pip install -e ".[dev]"` | PASS | Lần đầu timeout mạng; thử lại timeout 120 giây thành công |
| Optimizer lint | `ruff check .` | PASS | Trong venv service |
| Optimizer format | `ruff format --check .` | PASS | 11 files |
| Optimizer tests | `pytest` | PASS | 2 tests: health, TEU |
| OCR install | `python -m pip install -e ".[dev]"` | PASS | Không cài extra `[ocr]` |
| OCR lint | `ruff check .` | PASS | Trong venv service |
| OCR format | `ruff format --check .` | PASS | 6 files |
| OCR tests | `pytest` | PASS | 14 tests, gồm syntax/checksum sai và số dư 10 → digit 0 |
| Python deps | `python -m pip check` mỗi venv | PASS | Không broken requirements |
| Local HTTP smoke | Khởi chạy hai uvicorn và `node dist/main.js`, gọi health / OpenAPI / 404 | PASS | Python up + DB chưa chạy: degraded/down/up/up; dừng Python: degraded/down/down/down. Swagger có health path; 404 đủ 5 trường lỗi |
| Compose schema | `docker compose config --quiet` | PASS | Không cần `.env` thật; defaults khớp `.env.example` |
| DB container | `docker compose up -d db` | PASS | Ban đầu Engine chưa chạy, rồi Docker Hub TLS timeout; khởi động Desktop và thử lại thành công |
| PostgreSQL/PostGIS | `docker compose exec -T db psql -U bargelink -d bargelink -c 'SELECT version(), PostGIS_Version();'` | PASS | PostgreSQL 16.4, PostGIS 3.4 |
| Migration | `npm run prisma:migrate -- --name enable_postgis` | PASS | Migration 20261015000000_enable_postgis áp dụng, schema đồng bộ. Đã sửa DB network để host truy cập port 5433 |
| Full Compose build/start | `docker compose up --build -d` | PASS | Cả 5 container running. Đã sửa metadata incremental TypeScript và import extension Prisma khác nhau giữa Windows/Linux; build có runtime import check |
| Full-stack health | `Invoke-RestMethod http://localhost:3000/api/v1/health` | PASS | `{"status":"ok","db":"up","optimizer":"up","ocr":"up"}` |
| Frontend và Swagger HTTP | `Invoke-WebRequest` tới localhost:5173 và localhost:3000/api/docs | PASS | Cả hai HTTP 200 |
| Python network / OCR extra | `docker compose ps`; `importlib.util.find_spec('paddleocr')` trong OCR container | PASS | Python chỉ port container 8000, không host binding; không cài paddleocr |
| DB domain tables | `docker compose exec -T db psql -U bargelink -d bargelink -c '\dt'` | PASS | Chỉ `_prisma_migrations` và `spatial_ref_sys`, không bảng domain |
| Backend dependency audit | `npm audit`, `npm audit fix`, `npm audit --omit=dev` | FAIL | 25 advisory entries (21 moderate, 4 high); omit dev còn 6 (2 moderate, 4 high). `audit fix` tương thích chưa giải quyết hết; không dùng force/downgrade major |
| Frontend dependency audit | Audit tự động trong `npm ci` | PASS | 0 vulnerabilities tại thời điểm cài |
| Git hygiene | `git status`, `git check-ignore`, `git diff --check` | PASS | Chỉ `.env.example`, không `.env` thật hoặc generated/cache/venv trong file chuẩn bị commit; sẽ rà lại khi stage |
| Hosted GitHub Actions | Push/PR | TODO | TV1 tạo remote và push; agent không push |
| OCR heavy extra/model | Cài `[ocr]`, tải model và chạy pipeline | TODO | TV3 W2–W4; ngoài phạm vi Foundation |

Hai Python test suite có một cảnh báo deprecation từ Starlette TestClient dùng httpx; không có test fail. Backend audit còn dependency `deepmerge-ts`, `mysql2`, `js-yaml`/`sprintf-js` qua Prisma CLI, Swagger và Jest. TV1 + TV5 cần rà bản vá và tương thích trước phát hành; không coi audit là PASS. Các chỉ tiêu nghiệp vụ/performance trong UAT chưa được đo.

Các lỗi môi trường/khởi động ban đầu đã được xử lý: khởi động Docker Desktop, thử lại Docker Hub sau TLS timeout, cho DB tham gia network có host port, loại TypeScript build metadata khỏi context/tắt incremental production, cố định Prisma bare imports. Lệnh Compose có exit code 0 chưa đủ kết luận backend sẵn sàng; kết quả PASS cuối dựa trên health HTTP thực tế sau khi sửa các lỗi runtime.

Lệnh Python trong bảng dùng executable từ `.venv/Scripts/` trên Windows hoặc `.venv/bin/` trên macOS/Linux; venv cài bằng uv tương đương Python 3.11 nhưng lệnh `py -3.11 -m venv` chưa chạy trên máy này vì Python 3.11 không đăng ký vào launcher hệ thống. Chi tiết setup nằm trong CONTRIBUTING.
