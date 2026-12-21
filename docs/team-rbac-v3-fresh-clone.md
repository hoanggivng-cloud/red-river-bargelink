# Fresh clone RBAC v3 — thiết lập độc lập cho thành viên mới

Đã kiểm thử thực tế trên macOS từ GitHub main `a0cbf4c0781c6b1581d0c8cf2232b7cee49711b8` ngày 18/12/2026. Windows/PowerShell bên dưới là hướng dẫn tương đương, **chưa chạy trên Windows**. Đây là profile development loopback với dữ liệu synthetic, không phải triển khai production hoặc cutover tài khoản cũ.

## Tiền điều kiện và giới hạn

- Git/GitHub access tới repo private; Docker Desktop + Compose v2; Node **24.15.0** theo `.nvmrc`; Python **3.11**.
- macOS dùng nvm hoặc Node distribution đúng kiến trúc. Windows dùng nvm-windows, PowerShell 7 và Python 3.11.
- Không dùng DB/volume/credentials của người khác. Chọn cổng rảnh; ví dụ dưới dùng FE 5210, BE 3370, PG 55670, Optimizer 18770, OCR 18830.
- Backend và Vite chạy trên host vì guard mutation yêu cầu direct loopback. Compose toàn bộ app mặc định **chưa chuyển đủ biến F14** và Docker NAT không tương đương loopback. Không gỡ guard để chạy qua NAT.
- Root README/runbook 12/12 là snapshot lịch sử; thông tin “demo login”, “browser EIR chỉ đọc” trong các snapshot đó không mô tả profile session/RBAC v3 này. Quyền hiện hành: [RBAC v3](api/f14-rbac-v3-role-ui.md), [BA](ba/BA-TV4.md). ADMIN không có wildcard.
- Baseline SHA trên có Backend 7 HIGH và Frontend 2 CRITICAL. Phần vá handover đã kiểm riêng đưa Backend về **2 HIGH + 34 MODERATE**, Frontend **0 HIGH/CRITICAL + 8 MODERATE**; hai HIGH ExcelJS/unzipper chưa được giải quyết an toàn. Xem [triage và phiên bản cụ thể](security/team-handover-dependency-triage.md). Không chạy `npm audit fix --force`; audit tổng vẫn exit1. Giữ service loopback, Windows chưa được nghiệm thu.

## 1. Clone và chọn phiên bản

```sh
git clone --branch main https://github.com/hoanggivng-cloud/red-river-bargelink.git
cd red-river-bargelink
git rev-parse HEAD
git status --short
nvm install 24.15.0
nvm use 24.15.0
node --version
npm --version
docker compose version
```

Windows: các lệnh Git/nvm tương tự; dùng `py -3.11` thay `python3.11`. Không dùng worktree, clone cũ hoặc các file private từ demo 5197.

## 2. Sinh cấu hình/secret mới

Lưu đoạn Python sau thành `configure_fresh_local.py` **ngoài repo**. Chạy từ root clone mới bằng `python3.11 /duong-dan/configure_fresh_local.py` (macOS) hoặc `py -3.11 C:\duong-dan\configure_fresh_local.py` (Windows). Script từ chối ghi đè `.env`; giữ file credentials bên ngoài Git và chỉ in đường dẫn, không in password.

```python
from pathlib import Path
import base64, json, os, secrets, socket
repo = Path.cwd().resolve()
assert (repo / 'apps/backend/.env.example').is_file(), 'Run at repo root'
files = [repo / '.env', repo / 'apps/backend/.env', repo / 'apps/frontend/.env']
assert not any(p.exists() for p in files), 'Existing env: inspect; never overwrite'
ports = dict(frontend=5210, backend=3370, db=55670, optimizer=18770, ocr=18830)
for port in ports.values():
    with socket.socket() as s:
        s.bind(('127.0.0.1', port))
tag = secrets.token_hex(4)
db = 'bargelink_tv2_live_fresh_' + tag + '_test'
password = secrets.token_urlsafe(24)
url = ('postgresql://fresh_user:' + password
       + '@127.0.0.1:' + str(ports['db']) + '/' + db)
origin = 'http://127.0.0.1:' + str(ports['frontend'])
accounts = {role: dict(username='fresh_' + role.lower(),
                      password=secrets.token_urlsafe(20), roles=[role])
            for role in ['ADMIN', 'PLANNER', 'VIEWER']}
accounts['PLANNER_B'] = dict(username='fresh_planner_review',
    password=secrets.token_urlsafe(20), roles=['PLANNER'])
private = repo.parent / ('.bargelink-fresh-' + tag + '-private.json')
with os.fdopen(os.open(private, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600), 'w') as f:
    json.dump(dict(databaseUrl=url, ports=ports, accounts=accounts), f, indent=2)
os.chmod(private, 0o600)
root = dict(COMPOSE_PROJECT_NAME='bargelink-fresh-' + tag,
            POSTGRES_USER='fresh_user', POSTGRES_PASSWORD=password,
            POSTGRES_DB=db, POSTGRES_PORT=ports['db'])
backend = dict(NODE_ENV='development', PORT=ports['backend'], DATABASE_URL=url,
    FRONTEND_ORIGINS=origin, AUTH_ENABLED='true',
    AUTH_COOKIE_PROFILE='loopback_http', AUTH_PUBLIC_ORIGIN=origin,
    AUTH_CSRF_KEY=base64.b64encode(secrets.token_bytes(32)).decode(),
    AUTH_CSRF_KEY_ID='fresh-local',
    AUTH_THROTTLE_KEY=base64.b64encode(secrets.token_bytes(32)).decode(),
    OPTIMIZER_URL='http://127.0.0.1:' + str(ports['optimizer']),
    OCR_URL='http://127.0.0.1:' + str(ports['ocr']),
    OPTIMIZER_ALLOW_INSECURE_LOOPBACK='true', OPTIMIZER_TIMEOUT_MS=60000,
    OCR_EXTRACT_TIMEOUT_MS=30000, PLANNING_WORKER_ENABLED='false',
    EIR_UPLOAD_ENABLED='false', EIR_REVIEW_MUTATIONS_ENABLED='false',
    EIR_LOCAL_DEMO_ENABLED='false', EIR_LOCAL_STORE_PATH='',
    EIR_BROWSER_READ_ENABLED='false', EIR_SESSION_WORKFLOW_ENABLED='false',
    CATALOG_WRITES_ENABLED='false', RESEARCH_SCENARIO_READ_ENABLED='false',
    RESEARCH_PLANNING_ENABLED='false', OPTIMIZER_RESEARCH_DEMO_ENABLED='false',
    ALL_ROAD_COMPARISON_TEST_ENABLED='false', RESEARCH_DATA_ROOT=str(repo))
frontend = dict(VITE_API_BASE_URL='http://127.0.0.1:' + str(ports['backend']) + '/api/v1',
                VITE_OPTIMIZER_RESEARCH_DEMO_ENABLED='false')
for path, values in zip(files, [root, backend, frontend]):
    with os.fdopen(os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600), 'w') as f:
        f.write(''.join(str(k) + '=' + str(v) + '\n' for k, v in values.items()))
print('Credentials:', private)
print('Compose project:', root['COMPOSE_PROJECT_NAME'])
```

Nếu đổi `ports`, các URL được sinh sẽ đổi tương ứng; đổi cả cổng trong các lệnh chạy/health phía dưới. Script tạo file bằng exclusive create với mode 0600, không ghi đè. Thư mục repo có dấu cách được hỗ trợ bởi dotenv; không source toàn bộ `.env` bằng shell.

Windows: `chmod` không thay thế kiểm tra ACL NTFS; lưu file private trong thư mục chỉ tài khoản Windows của bạn truy cập được. Không gửi file này lên chat/Git/CI. Không dùng secret `change_me` của template.

## 3. DB, cài đặt và migrations

Từ root:

```sh
docker compose up -d --no-deps db
docker compose ps db
```

Chờ healthy; kiểm project, DB name/port và volume là tài nguyên vừa tạo. Chỉ DB mới này được phép migrate. macOS Apple Silicon có thể cảnh báo image PostGIS amd64 chạy qua emulation; lần kiểm thử dùng PostgreSQL 16.4/PostGIS 3.4.3 thành công. Theo dõi tài nguyên, không restart Docker hoặc prune để khắc phục tùy tiện.

```sh
cd apps/backend
npm ci
npx prisma migrate deploy
npm run prisma:seed
npm run typecheck
npm run build
cd ../frontend
npm ci
npm run typecheck
npm run build
cd ../..
```

Lần kiểm chứng áp dụng **16 migrations**. Seed hiện chỉ in `Foundation seed: no domain data inserted.` Không có user mặc định, shipment, EIR hoặc saved plan sau seed.

## 4. Bootstrap tài khoản thật trên Backend

Lưu đoạn sau thành `bootstrap_fresh_local.py` ngoài repo. Chạy từ root clone, truyền đường dẫn file private vừa sinh. Nó gọi **CLI chính thức**, không insert thủ công, không đổi user hiện có. Không chạy trên demo/DB của người khác.

```python
from pathlib import Path
import json, os, subprocess, sys
repo = Path.cwd().resolve()
cfg = json.loads(Path(sys.argv[1]).read_text())
env = dict(os.environ)
for line in (repo / 'apps/backend/.env').read_text().splitlines():
    if line and not line.startswith('#') and '=' in line:
        key, value = line.split('=', 1)
        env[key] = value
assert env['DATABASE_URL'] == cfg['databaseUrl'], 'Target mismatch'
for key, account in cfg['accounts'].items():
    env.update(AUTH_BOOTSTRAP_CONFIRM='CREATE_SYNTHETIC_AUTH_USER',
        AUTH_BOOTSTRAP_USERNAME=account['username'],
        AUTH_BOOTSTRAP_DISPLAY_NAME='Synthetic fresh ' + key,
        AUTH_BOOTSTRAP_ROLES=','.join(account['roles']),
        AUTH_BOOTSTRAP_PASSWORD=account['password'])
    subprocess.run(['npm.cmd' if os.name == 'nt' else 'npm',
                    'run', 'auth:bootstrap'],
                   cwd=repo / 'apps/backend', env=env, check=True)
```

```sh
# macOS
python3.11 /duong-dan/bootstrap_fresh_local.py /duong-dan/file-private.json
```

```powershell
# Windows
py -3.11 C:\duong-dan\bootstrap_fresh_local.py C:\duong-dan\file-private.json
```

Ba role là ADMIN/PLANNER/VIEWER. Tài khoản PLANNER thứ hai chỉ để review EIR của người khác; không phải role thứ tư. Không bootstrap lại với ý định reset password: username trùng bị từ chối.

## 5. Python services độc lập

macOS, hai terminal từ root:

```sh
cd services/optimizer
python3.11 -m venv .venv
.venv/bin/python -m pip install -e .
export F5_RESEARCH_ROOT="$(cd ../.. && pwd)"
export RESEARCH_PLANNING_ENABLED=true
export OPTIMIZER_ALLOW_SYNTHETIC=true
.venv/bin/python -m uvicorn bargelink_optimizer.app:app --host 127.0.0.1 --port 18770
```

```sh
cd services/ocr
python3.11 -m venv .venv
.venv/bin/python -m pip install -e .
.venv/bin/python -m uvicorn bargelink_ocr.app:app --host 127.0.0.1 --port 18830
```

Windows, từ thư mục service tương ứng:

```powershell
py -3.11 -m venv .venv
.venv\Scripts\python.exe -m pip install -e .
# Chỉ cho optimizer:
$env:F5_RESEARCH_ROOT = (Resolve-Path ../..).Path
$env:RESEARCH_PLANNING_ENABLED = 'true'
$env:OPTIMIZER_ALLOW_SYNTHETIC = 'true'
.venv\Scripts\python.exe -m uvicorn bargelink_optimizer.app:app --host 127.0.0.1 --port 18770
```

OCR, terminal PowerShell riêng từ repo root:

```powershell
Set-Location services/ocr
py -3.11 -m venv .venv
.venv\Scripts\python.exe -m pip install -e .
.venv\Scripts\python.exe -m uvicorn bargelink_ocr.app:app --host 127.0.0.1 --port 18830
```

OCR base xử lý text-PDF. JPEG/scan cần `.[ocr]`, native dependencies/model tải riêng; Docker `INSTALL_OCR=false` mặc định và root Compose chưa truyền build arg này. Không khẳng định image-engine ready từ health 200. Không cần extra/model để kiểm tra fixture text-PDF.

## 6. Chạy FE/BE và kiểm tra login

Hai terminal từ thư mục tương ứng:

```sh
# apps/backend
npm run start:prod
```

```sh
# apps/frontend
npm run dev -- --host 127.0.0.1 --port 5210 --strictPort
```

Mở **http://127.0.0.1:5210/#/login**, không đổi thành `localhost`. FE gọi NestJS 3370 với credentialed requests; cookie HttpOnly; Origin/CSRF không được bỏ. Mở file private trên máy để nhập username/password, không lấy dấu ngoặc kép JSON. Kiểm tra ADMIN/PLANNER/VIEWER có dashboard và menu khác nhau, refresh giữ phiên, logout kết thúc phiên.

```sh
curl -fsS http://127.0.0.1:3370/api/v1/health
curl -fsS http://127.0.0.1:3370/api/v1/capabilities
```

PowerShell dùng `Invoke-RestMethod` tới các URL trên. Health cần db/optimizer/ocr=up. Ở cấu hình ban đầu, write flags vẫn false dù login có permission: đây là default-deny đúng thiết kế.

## 7. Tuỳ chọn: provision TV2 research và thử business workflow

Chỉ trên DB synthetic mới của chính bạn. Gói nguồn được phân phối trong `data/research`; không cần snapshot DB 5197. Từ `apps/backend`, **export DATABASE_URL** trước khi gọi importer: khác Prisma, các importer này không tự load `.env`.

```sh
# macOS: chỉ nạp URL, không thực thi .env như shell script.
# Command substitution không in connection secret ra terminal.
export DATABASE_URL="$(python3.11 -c 'from pathlib import Path; print(next(x.split("=",1)[1] for x in Path(".env").read_text().splitlines() if x.startswith("DATABASE_URL=")))')"
npm run tv2:import-coordinates
npm run tv2:import-research-routes
npm run research:import
```

```powershell
# Windows: chỉ nạp URL, không echo secret.
$env:DATABASE_URL = (Get-Content .env | Where-Object { $_ -like 'DATABASE_URL=*' } | Select-Object -First 1) -replace '^DATABASE_URL=', ''
npm run tv2:import-coordinates
npm run tv2:import-research-routes
npm run research:import
```

Kết quả research riêng: 12 node PENDING/inactive, 24 research route, 8 source inventory, **30 scenario, 671 shipment bindings khác ID, 90 chuyến và 2.774 hệ số giá**. 671 là tổng qua 30 kịch bản; không là một tuần hoặc đơn hàng vận hành thật. Seed sạch không có các rows này; chỉ có sau import explicit. Không đổi logistics_ready/nhãn để mở shipment operational.

Dừng **chỉ Backend mới của bạn** rồi đổi các biến sau thành true trong `.env` để thử workflow trên DB mới; chạy Backend trong terminal sạch để dotenv lấy đúng giá trị mới, không kế thừa biến đã export từ lần chạy cũ. Restart Backend, không migrate/seed lại:

```dotenv
CATALOG_WRITES_ENABLED=true
RESEARCH_SCENARIO_READ_ENABLED=true
RESEARCH_PLANNING_ENABLED=true
EIR_SESSION_WORKFLOW_ENABLED=true
OPTIMIZER_RESEARCH_DEMO_ENABLED=true
```

Giữ legacy EIR/local-demo/worker false. ADMIN tạo Catalog synthetic; PLANNER tạo shipment trên node test đủ eligibility, chọn scenario/lô rồi tính/lưu; ADMIN/VIEWER không được tạo shipment/plan. EIR: PLANNER A upload fixture `services/ocr/tests/fixtures/port_valid_truck.pdf`, PLANNER B kiểm/confirm; A không tự review. Audit và original lưu qua Backend. Không seed EIR confirmed hoặc chèn plan giả. ALL_ROAD persistence vẫn tắt mặc định dù bảng đã migrate.

## 8. Troubleshooting và dừng

- Login 404: AUTH_ENABLED=false hoặc Compose chưa chuyển biến F14. Dùng host profile này; không bỏ guard.
- “Không đăng nhập được”: kiểm tra URL chính xác, API base URL, Origin và cookie; `localhost` khác `127.0.0.1`. Không reset password khi chưa xác minh request.
- `DATABASE_URL is required`: export env trước importer. `npm run research:import` không tự load `.env`.
- Auth bootstrap fail: DB phải riêng loopback `*_test`, exactly-one role hợp lệ và secret >=12 ký tự; duplicate username không bị overwrite.
- 403 với đúng role: kiểm capability/feature gate, CSRF/Origin và resource policy. ADMIN không có quyền mọi nghiệp vụ.
- EIR review 400: `documentId` nằm trong URL, không gửi thêm vào JSON body validate. Giữ attempt/hash/revision đúng snapshot. Self-review trả403; duplicate terminal review409.
- OCR JPEG/scan503: engine optional chưa cài; text-PDF vẫn có thể hoạt động. Không gán kết quả giả.
- Planning trống: seed không import TV2. Sau import phải bật read capability riêng; không coi dữ liệu offline thành API rows.
- Không dùng `prisma migrate dev/reset`, `db push`, hoặc chỉnh `_prisma_migrations` để chữa lỗi demo.

Dừng terminal mới bằng Ctrl+C; từ đúng clone/project riêng dùng `docker compose stop db`, hoặc `docker compose down` để gỡ container/network mới và giữ volume. Không dùng global prune, không stop container theo tên đoán và không xóa volume chia sẻ. Giữ credentials/evidence ngoài Git; không dùng tài khoản synthetic cho production.

## 9. Phạm vi bằng chứng và release gate

Baseline macOS đã thực chạy: 16 migrations; bootstrap ADMIN/PLANNER/VIEWER; Catalog/Shipment CRUD; research import 30 scenario/671 lô; F5 solve/save/replay; text-PDF OCR và EIR review/audit bằng hai PLANNER. Các kiểm tra đó không được suy ra từ UI hoặc health đơn lẻ.

Windows: **NOT_VERIFIED** cho nvm-windows, native dependencies, npm.cmd bootstrap, browser cookies và runtime business workflows. OCR JPEG có thử trên base install và trả503; scan/image engine đầy đủ chưa nghiệm thu trong fresh-clone baseline. ALL_ROAD đã có migration nhưng flag mặc định false, chưa nghiệm thu workflow trong baseline này.

Dependency patch và mức phơi nhiễm được ghi ở [triage handover](security/team-handover-dependency-triage.md). Không coi audit xanh là Windows E2E PASS hoặc production readiness. Không truyền AUTH keys/password vào VITE_* hoặc commit file private.
