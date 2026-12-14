# Handover demo nghiên cứu Red River BargeLink

Ngày ghi nhận: 12/12/2026. Snapshot được chấp nhận: `8aff8e7ae980ca1f0dede62c44ed6d74b21b7d03`.

Đây là hướng dẫn tái lập dựa trên cấu hình repo và kết quả nghiệm thu snapshot trên máy phát triển. **Chưa chạy toàn bộ hướng dẫn trên một clone sạch hoặc máy Windows/macOS mới**; không coi các lệnh dưới đây là bằng chứng demo đã chạy được từ clone mới. Dữ liệu integration DB hiện tại không nằm trong repo và không được cung cấp cho thành viên khác.

## Kiến trúc

```text
React/Vite (5173) ──REST /api/v1──> NestJS (3000) ──> PostgreSQL 16 + PostGIS
                                             ├──HTTP nội bộ──> Python Optimizer
                                             └──HTTP nội bộ──> Python OCR
```

Frontend chỉ gọi NestJS. Optimizer và OCR không truy cập DB. Khi chạy Docker Compose, Backend gọi service nội bộ `optimizer:8000` và `ocr:8000`; các cổng Python không publish ra host. Khi chạy Python trực tiếp trên máy, dùng loopback `127.0.0.1:8001` và `:8002`.

## Yêu cầu môi trường

- Git; Docker Desktop với Docker Compose v2; Node.js đúng phiên bản trong [.nvmrc](../.nvmrc) và npm.
- Python 3.11 cho optimizer/OCR. Optimizer yêu cầu Python `<3.12`; OCR hỗ trợ Python 3.11–3.13 theo `pyproject.toml`.
- macOS/Windows: dùng Docker Desktop cho PostgreSQL/PostGIS. Không cần cài PostGIS trực tiếp.
- Mở cổng loopback 5173, 3000, 5433; nếu chạy Python ngoài Docker thì thêm 8001 và 8002.

## Cấu hình và origin

Các template là `.env.example` ở repo root, `apps/backend/.env.example`, `apps/frontend/.env.example`. Chỉ sao chép nếu file `.env` tương ứng chưa tồn tại; đừng ghi đè cấu hình cá nhân.

- Root `.env` dùng Compose. `POSTGRES_PASSWORD=change_me` chỉ là placeholder local; đổi trước khi chia sẻ hoặc dùng chung máy. Không commit `.env`.
- `apps/backend/.env` dùng khi chạy NestJS từ host, gồm `DATABASE_URL`, `FRONTEND_ORIGIN`, `OPTIMIZER_URL` và `OCR_URL`. Nếu đổi mật khẩu root, cập nhật URL DB này cho trùng.
- Compose chạy Backend ở `NODE_ENV=development` để dùng HTTP nội bộ tới Optimizer/OCR trong demo local. Cấu hình production vẫn phải dùng HTTPS cho các kết nối service theo kiểm tra của Backend.
- `apps/frontend/.env` đặt `VITE_API_BASE_URL=http://127.0.0.1:3000/api/v1`. Biến `VITE_*` được nhúng lúc chạy/build frontend; khởi động lại Vite sau khi đổi.
- Dùng URL trình duyệt **`http://127.0.0.1:5173`**. CORS so khớp origin chính xác; `http://localhost:5173` là origin khác.
- Các gate `OPTIMIZER_RESEARCH_DEMO_ENABLED`, `EIR_UPLOAD_ENABLED`, `EIR_REVIEW_MUTATIONS_ENABLED` mặc định `false`. Đừng bật optimizer hoặc quyền ghi để làm cho một bước demo trông như thành công. `EIR_BROWSER_READ_ENABLED` là cờ đọc hiện có, mặc định `false`; chỉ dùng cấu hình đọc riêng đã duyệt nếu snapshot demo yêu cầu.
- `CATALOG_WRITES_ENABLED` mặc định `false`: mọi `POST`/`PATCH`/`DELETE` vào địa điểm, tuyến, biểu phí, lô hàng và import Excel không phải `dryRun` đều trả `403 CATALOG_WRITES_DISABLED` (import `dryRun` vẫn kiểm tra được). Backend từ chối khởi động nếu bật cờ này ngoài `NODE_ENV=development|test`; khi bật, chỉ nhận yêu cầu từ loopback. Chỉ bật cho DB kiểm thử dùng một lần (tên DB kết thúc bằng `_test`), không bật cho DB demo. Frontend đọc `GET /api/v1/capabilities` để khóa nút ghi; đây không phải cơ chế xác thực người dùng.
- Demo login là cổng UI phía trình duyệt, không phát JWT và không xác thực API. Dùng tài khoản Demo được hiển thị trên màn hình; không nhập tài khoản thật.

## Khởi động với Docker Compose

Các lệnh migration dưới đây chỉ dành cho người dựng DB phát triển riêng. Chúng **chưa được chạy trên clone sạch trong lần handover này**. Compose không tự migrate, seed hay nạp dữ liệu nghiệp vụ. `infra/db/init/001-postgis.sql` chỉ cài extension; `prisma/seed.ts` hiện không chèn domain data.

### macOS / shell POSIX

```sh
test -f .env || cp .env.example .env
test -f apps/backend/.env || cp apps/backend/.env.example apps/backend/.env
test -f apps/frontend/.env || cp apps/frontend/.env.example apps/frontend/.env
# Chỉnh POSTGRES_PASSWORD trong .env và DATABASE_URL trong apps/backend/.env cho cùng giá trị.
docker compose up -d db optimizer ocr
docker compose ps
cd apps/backend
npm ci
npx prisma migrate deploy
cd ../..
docker compose up --build -d
```

### Windows / PowerShell

```powershell
if (!(Test-Path .env)) { Copy-Item .env.example .env }
if (!(Test-Path apps/backend/.env)) { Copy-Item apps/backend/.env.example apps/backend/.env }
if (!(Test-Path apps/frontend/.env)) { Copy-Item apps/frontend/.env.example apps/frontend/.env }
# Chỉnh POSTGRES_PASSWORD trong .env và DATABASE_URL trong apps/backend/.env cho cùng giá trị.
docker compose up -d db optimizer ocr
docker compose ps
Push-Location apps/backend
npm ci
npx prisma migrate deploy
Pop-Location
docker compose up --build -d
```

Chờ `db` healthy trước migration. Sau khi Backend khởi động, health có thể tạm báo dependency Python down trong lúc container Python lên. Kiểm tra:

```sh
curl -fsS http://127.0.0.1:5173/
curl -fsS http://127.0.0.1:3000/api/v1/health
```

PowerShell thay `curl` bằng `Invoke-WebRequest`/`Invoke-RestMethod` tới cùng URL. Backend health cần trả `status=ok`, `db=up`, `optimizer=up`, `ocr=up`. Trong Compose, Python chỉ ở network nội bộ, không curl port 8000 từ host. HTTP 200 riêng lẻ không khẳng định dữ liệu hoặc nghiệp vụ đã sẵn sàng.

Swagger: `http://127.0.0.1:3000/api/docs`.

## Chạy app từ host (thay cho Compose toàn bộ app)

Khởi động DB trước bằng `docker compose up -d db`; chạy migration như trên. Trong ba terminal riêng, từ repo root:

```sh
cd services/optimizer
python3.11 -m venv .venv
.venv/bin/python -m pip install -e .
.venv/bin/uvicorn bargelink_optimizer.app:app --host 127.0.0.1 --port 8001
```

```sh
cd services/ocr
python3.11 -m venv .venv
.venv/bin/python -m pip install -e .
.venv/bin/uvicorn bargelink_ocr.app:app --host 127.0.0.1 --port 8002
```

OCR cài mặc định xử lý PDF có text qua `pdfplumber`; ảnh/PDF scan cần extra OCR, model, thư viện native và đã tải model. Không coi OCR ảnh sẵn sàng nếu chỉ cài dependencies mặc định.

```sh
cd apps/backend
npm ci
npm run start:dev
```

```sh
cd apps/frontend
npm ci
npm run dev -- --host 127.0.0.1
```

Host mode lấy các URL/DB từ `.env` của từng app. Giữ Backend trên `127.0.0.1:3000`, Frontend trên `127.0.0.1:5173`; `FRONTEND_ORIGIN` phải trùng URL trình duyệt. Với PowerShell, tạo venv bằng `py -3.11 -m venv .venv` và chạy `.venv\Scripts\python.exe -m pip ...`, `.venv\Scripts\uvicorn.exe ...`; dùng `$env:F5_RESEARCH_ROOT` và `$env:OPTIMIZER_ALLOW_SYNTHETIC` trước khi khởi động optimizer.

## Mức dữ liệu và khả năng tái lập

| Nhóm | Có gì / cần gì |
|---|---|
| **A. Checkout mới** | Có source, migrations, templates và gói Hybrid trong repo. DB Compose mới trống domain data; seed hiện không tạo demo rows. Không khẳng định dashboard Backend/F1/F2/EIR giống snapshot nghiệm thu. Hướng dẫn này chưa chạy trên clone sạch. |
| **B. Evidence/fixture đóng gói** | Hybrid preview và allocation evidence nằm dưới `apps/frontend/src/data/research/hybrid/`; F5 Explorer, F6/F7/F12 và F13 dựa trên gói offline này, không gọi Hybrid HTTP solver. EIR OCR fixture phục vụ test không phải hồ sơ API đã persist. |
| **C. Snapshot DB hiện có** | Snapshot loopback riêng từng được nghiệm thu có TV2 inventory/routes, 3 shipment synthetic (14 container/19 TEU) và 1 EIR synthetic pending. Snapshot không commit, không phải seed dùng chung, không được giả định thành viên khác có thể truy cập. |
| **D. Chưa hỗ trợ vận hành** | Planning Write/API lưu plan; EIR upload/review browser; Hybrid HTTP solve; What-if optimization; Gantt schedule đã xác minh; route geometry. TV2 locations/routes vẫn research-only/PENDING. |

F4/F5 BASE research HTTP endpoints đang gate-off mặc định. Không đổi flag sang bật để trình bày kết quả offline như solver HTTP. Mỗi số liệu Hybrid cần giữ provenance `RESEARCH_SEMI_SYNTHETIC`, trạng thái admission, manifest/evidence digest và giới hạn assumptions.

## Bản đồ chức năng F1–F13

Các chức năng nằm trong tám route nghiệp vụ; không phải mỗi F-number có một trang riêng.

| ID | Route/thành phần hiện có | Trạng thái khi demo |
|---|---|---|
| F1 | Danh mục: địa điểm, tuyến, biểu phí, tab nghiên cứu TV2 | API list/detail; TV2 vẫn PENDING |
| F2 | Lô hàng | API read; CRUD/import tùy backend và quyền môi trường |
| F3 | EIR | Synthetic EIR read-only; browser mutation khóa |
| F4 | Lập kế hoạch → Hòa vốn nhanh | HTTP demo gate tắt; không có operational result |
| F5 | Lập kế hoạch → Kế hoạch tuần / Nghiên cứu Hybrid | BASE HTTP gate tắt; Hybrid Explorer đọc preview offline |
| F6 | Kết quả → Nghiên cứu Hybrid | Allocation evidence offline, SHA/digest-verified; không có Gantt thật |
| F7 | So sánh → Nghiên cứu Hybrid | So sánh ba mode evidence offline; Backend không có plan saved ở snapshot nghiệm thu |
| F8 | Khóa phân bổ trong kết quả mô phỏng | Chỉ là draft Mock; không ghi Backend |
| F9 | Chia chi phí chuyến trong Kết quả | Backend API đang blocked vì chưa có contract endpoint/DTO được duyệt |
| F10 | Bảng thời gian EIR trong EIR | Ví dụ synthetic/confirmed pairs; không coi là số liệu doanh nghiệp thật |
| F11 | Dashboard xanh trong So sánh | BASE CONTROL/chart trạng thái giới hạn; chuỗi tuần và bộ nghiệm đa mục tiêu chưa đủ |
| F12 | What-if → Đối chiếu kịch bản nghiên cứu | A/B scenario offline; real What-if vẫn disabled |
| F13 | Xuất báo cáo trong Kết quả / báo cáo Hybrid | Excel và print A4/PDF, nhãn research-only |

Các trạng thái trên mô tả code và kiểm thử tại snapshot đã nghiệm thu; fixture, Mock và dữ liệu API là các nguồn riêng.

## Runbook demo tiếng Việt

Nếu dùng snapshot DB nghiệm thu có quyền truy cập, làm theo thứ tự sau. Với DB mới trống, nói rõ Backend catalogue/shipment/EIR chưa có fixture; không nhập dữ liệu giả để bắt chước snapshot.

1. **Khởi động:** mở Compose hoặc các service theo cách trên. Kiểm tra `/api/v1/health` và `http://127.0.0.1:5173`; nêu rõ trạng thái dependency.
2. **Đăng nhập:** chọn “Trải nghiệm bản Demo”. Đây chỉ là cổng UI, không phải xác thực API.
3. **Dashboard:** chuyển Backend. Snapshot nghiệm thu đã hiển thị 3 lô / 14 container / 19 TEU / 0 kế hoạch đã lưu. Nếu khác, đọc nguồn và dữ liệu hiện tại; không ép số.
4. **F1/F2:** mở Danh mục xem điểm TV2 cùng `PENDING`/`logistics_ready=false`; mở Lô hàng xem 20/40 ft và TEU từ API.
5. **F3:** trên snapshot nghiệm thu (EIR read gate bật), mở EIR live/detail. Hồ sơ ví dụ `icd_valid_barge.pdf` là synthetic, đang chờ xác nhận; các nút mutation phải khóa. Compose mới để read gate tắt mặc định và không có hồ sơ persisted.
6. **F5:** vào Lập kế hoạch → Nghiên cứu Hybrid. Chọn `HYB_MEDIUM_WET_R3` (`ADMITTED`, 26 lô, 53 container, 87 TEU). Explorer đọc packaged offline preview.
7. **F6:** mở phân bổ chi tiết. Evidence của R3 hiển thị mode cheapest/balanced: 287.041.000 VND / 8.184 kgCO₂e; green: 290.093.500 VND / 8.031 kgCO₂e. Đây là kết quả offline đã đối chiếu, không phải lịch chạy thật. Gantt không khả dụng.
8. **F7:** so ba mode cùng scenario. Green hơn cheapest 153 kgCO₂e (−1,87%) với chi phí cao hơn 3.052.500 VND (+1,06%); balanced trùng cheapest ở scenario này.
9. **F12:** chọn A=`HYB_LOW_DRY_R1`, mode cheapest; B=`HYB_MEDIUM_WET_R3`, mode green. Evidence hiển thị A 11 lô/39 TEU, 125.034.200 VND/3.248 kgCO₂e; B 26 lô/87 TEU, 290.093.500 VND/8.031 kgCO₂e. Nêu rõ đây là so sánh scenario khác quy mô, không suy ra nhân quả; thử một REJECTED scenario để thấy lý do admission và không có metric giả. Nút chạy What-if thật vẫn khóa.
10. **F13:** từ scenario đã chọn, xuất Excel (4 sheet) và mở bản in A4/PDF; kiểm tra scenario ID, totals và cảnh báo research-only.
11. **Giới hạn:** dữ liệu Hybrid là bán giả lập/offline, giả định lịch không được duyệt, không có route geometry/Gantt thật, TV2 pending, không có Planning Write/EIR browser mutation hay production authentication.

## Dừng dịch vụ

- Compose: `docker compose stop` dừng container nhưng giữ volume. `docker compose down` cũng giữ volume mặc định. **Không dùng `docker compose down -v`** nếu muốn giữ dữ liệu local.
- Khởi động lại các app mà không đụng DB volume: `docker compose restart backend frontend optimizer ocr`. Khi đổi `VITE_*`, rebuild frontend: `docker compose up -d --build frontend`.
- Host mode: dừng từng terminal bằng Ctrl+C; chỉ dừng Python/Node processes do bạn vừa khởi động.
- Không dừng hoặc xóa DB snapshot dùng chung/isolated của người khác. DB mới Compose và snapshot integration là hai môi trường tách biệt.

## Known issues

- **EIR live test:** assertion đã được chuyển sang kiểm tra `<fieldset disabled>` theo boolean attribute, không phụ thuộc class CSS hoặc thứ tự thuộc tính. Test vẫn yêu cầu fieldset tồn tại và disabled; không bỏ/skip test.
- **Leaflet teardown (P2, intermittent):** một lần stress đổi viewport liên tục rồi đổi route khi map đang hoàn tất zoom transition ghi `TypeError: Cannot read properties of undefined (reading '_leaflet_pos')` ở `leaflet.js` `_onZoomTransitionEnd`. Repro điều kiện: Backend Results mở map, resize nhiều lần nhanh, điều hướng rời map trước khi transition kết thúc. Ảnh hưởng quan sát được là exception lúc teardown; chưa tái hiện trong luồng bình thường đợi map ổn định → mở/đổi/đóng popup → zoom → điều hướng. Chưa sửa vì chưa có root cause đủ rõ cho một patch nhỏ, testable.
- **Bundle size:** Hybrid allocation evidence tạo chunk frontend trên 500 KB sau minify; build vẫn thành công, nhưng Vite cảnh báo kích thước.
- **Disabled integration:** BASE research HTTP gates đang false. Hybrid comparison lấy evidence offline; không gọi solver. Planning Write, operational What-if, verified Gantt và route geometry chưa có.
