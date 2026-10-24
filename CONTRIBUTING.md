# Đóng góp

## Setup
Node 24 LTS theo `.nvmrc`, Python 3.11, Docker Desktop Linux engine, Git. Windows: `py -3.11`; macOS/Linux: `python3.11`. Xem [verification](docs/verification.md) để biết lệnh nào đã kiểm chứng; các lệnh khởi chạy/Docker chưa kiểm được là TODO.

Backend (PowerShell; dùng `cd` và `cp` thay Set-Location/Copy-Item trên macOS/Linux):
```powershell
Set-Location apps/backend
Copy-Item .env.example .env
npm ci
npm run lint
npm run typecheck
npm test
npm run test:e2e
npm run build
# TODO: cần DB/PostGIS đang chạy để migrate
npm run prisma:migrate
npm run prisma:seed
# TODO: khởi chạy development
npm run start:dev
```

Frontend (từ repo root):
```powershell
Set-Location apps/frontend
Copy-Item .env.example .env
npm ci
npm run lint
npm run typecheck
npm test
npm run build
# TODO: dev server
npm run dev -- --host 0.0.0.0
```
Chạy hai app trong hai terminal. VITE_API_BASE_URL phải trỏ NestJS `/api/v1`, không trỏ Python.

Python — lặp cho `services/optimizer` và `services/ocr`, mỗi service venv riêng.
Windows PowerShell (không cần activate, tránh ExecutionPolicy):
```powershell
py -3.11 -m venv .venv
.venv\Scripts\python.exe -m pip install -e ".[dev]"
.venv\Scripts\ruff.exe check .
.venv\Scripts\ruff.exe format --check .
.venv\Scripts\python.exe -m mypy
.venv\Scripts\python.exe -m pytest
# TODO: dev HTTP, optimizer 8001, OCR dùng 8002
.venv\Scripts\python.exe -m uvicorn bargelink_optimizer.app:app --port 8001
```
cmd dùng cùng đường dẫn ` .venv\Scripts\...` nhưng bỏ khoảng trắng đầu nếu sao chép; chuyển thư mục bằng `cd`. macOS/Linux:
```sh
python3.11 -m venv .venv
.venv/bin/python -m pip install -e ".[dev]"
.venv/bin/ruff check .
.venv/bin/ruff format --check .
.venv/bin/python -m mypy
.venv/bin/python -m pytest
# TODO: dev HTTP
.venv/bin/python -m uvicorn bargelink_optimizer.app:app --port 8001
```
OCR thay module bằng `bargelink_ocr.app:app`, port 8002. OCR nặng là extra opt-in `python -m pip install -e ".[dev,ocr]"`, chưa kiểm pipeline/model. Docker mặc định không cài extra; TODO bật bằng `docker compose build --build-arg INSTALL_OCR=true ocr`. Chạy Compose từ repo root theo README; init SQL chỉ chạy với volume DB mới. Không xóa volume để áp dụng migration.

## Integration và browser E2E

Khi stack Compose và migration sẵn sàng, từ `tests/` chạy `npm ci`, `npm run lint`, `npm run wait`, `npm test`. Backend local cần build để integration test nạp Prisma Client. Các test chỉ đọc DB, không reset/seed hoặc dừng container. Xem [hướng dẫn](tests/README.md) và [báo cáo thực tế](docs/foundation-live-verification.md). GitHub CI có job `foundation-live`; trạng thái hosted chưa được xác minh tới khi push/PR.

## GitHub Flow
`main` ổn định, không push trực tiếp sau bootstrap. Branch: `feature/<module>-<task>`, `fix/<module>-<task>`, `docs/<task>`, `test/<module>-<task>`, `chore/<task>`; ví dụ `feature/optimizer-milp`.
Conventional Commits với scope `backend|frontend|optimizer|ocr|data|docs|infra|ci`, ví dụ `feat(optimizer): add solver interface`.
PR có ≥1 reviewer khác tác giả, CI xanh trước merge, squash merge và xóa branch. TV1 review core/kiến trúc, TV5 review backend, TV4 kiểm acceptance.

Repo private trên tài khoản cá nhân GitHub Free không cưỡng chế được branch protection/rulesets, CODEOWNERS không tự request review: đây là **cam kết nhóm**, không phải bảo vệ kỹ thuật. Xem [GitHub protected branches](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/about-protected-branches) và [CODEOWNERS](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/customizing-your-repository/about-code-owners); TV1 xác nhận lại theo gói tài khoản khi tạo repo.

## Definition of Done
Code đã lưu trong repo; có cách chạy và evidence; lint/typecheck/test phù hợp pass; PR đã review; không còn blocker; cập nhật docs/API/DB khi thay đổi. “Code xong trên máy cá nhân” không phải Done.

## Dữ liệu
Mỗi tham số có nguồn, ngày lấy, ngày hiệu lực, đơn vị, `real|estimated|synthetic`; EIR mô phỏng gắn synthetic. Không commit dữ liệu cá nhân/biển số xe (Nghị định 13/2023/NĐ-CP; cần rà quy định hiện hành trước xử lý dữ liệu thực). TEU/VND/giờ/km/kgCO₂e; lưu UTC, hiển thị Asia/Ho_Chi_Minh. Không commit secret hoặc `.env`; xem [data rules](data/README.md).
