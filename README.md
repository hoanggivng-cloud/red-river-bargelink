# Red River BargeLink

Đồ án Smart Logistics hỗ trợ điều phối viên forwarder lập kế hoạch tuần cho container xuất khẩu từ KCN Bắc Ninh đến cảng Hải Phòng/Lạch Huyện: lô nào đi xe tải trực tiếp, lô nào đi xe tải đến ICD Quế Võ rồi ghép chuyến sà lan.

Kế hoạch cân đối chi phí cửa-đến-cửa, nguy cơ không kịp cut-off tàu biển và phát thải CO₂e, trong giới hạn lịch chuyến và sức chở. Không áp ngưỡng container cố định: F4 tính hòa vốn để tham khảo; F5 tự phân bổ cả tuần từ chi phí và ràng buộc, không yêu cầu đạt n* trước khi giải. Không cam kết trước mức tiết kiệm.

## Bài toán và phạm vi

- **F4 — hòa vốn:** so kinh tế một lô giữa xe tải trực tiếp và phương án kết hợp sà lan. Ngưỡng phụ thuộc phí, cơ cấu container, sức chở và số chuyến; không mặc định 20 container.
- **F5 — phân bổ:** tối ưu đồng thời các lô và chuyến trong tuần bằng MILP. Gom hàng phải đáp ứng lịch, cảng đích và cut-off; có thể chọn xe tải khi phù hợp.
- **F6–F7:** trình bày phương án và so sánh với toàn bộ xe tải/luật kinh nghiệm trên cùng dữ liệu.
- **F3/F10:** OCR đề xuất trường EIR, người dùng xác nhận; timestamp hợp lệ phục vụ thống kê thời gian. Phiếu synthetic không phải quan trắc thực tế.

Chỉ xét container khô 20/40 ft, chiều xuất khẩu và kịch bản mùa khô/mùa lũ. Không gồm GPS/IoT trực tiếp, hàng lạnh/rời, đường sắt, ePort hoặc tự huấn luyện OCR. F1–F7 là P0; F8–F13 là P1 sau P0; F14 tùy chọn, F15 ngoài phạm vi. Đặc tả đầy đủ ở [BA](docs/ba/BA-TV4.md).

## Hiện trạng

Đối chiếu mã nguồn tại `60902e9`, ngày 11/12/2026; có code hoặc test không đồng nghĩa đã nghiệm thu.

| Phần | Đã có | Giới hạn |
|---|---|---|
| Backend/Frontend | CRUD danh mục/lô, import Excel, đọc kế hoạch và phân bổ | Chưa có `POST /api/v1/plans` cho workflow tạo kế hoạch vận hành |
| F4/F5 | Python core/API, NestJS adapters và panel demo local; F5 v2 có ba mode | F4 demo dùng fixture; F5 HTTP chỉ nhận BASE đã ghim hash; demo không lưu kế hoạch |
| OCR/EIR | Python extract/validate/travel-times; workflow NestJS local lưu và confirm/reject | Chưa là workflow browser/production hoàn chỉnh; dữ liệu đánh giá là synthetic |
| F7/P1 | Có yêu cầu, UI và một số phần tính toán | Chưa có F7 baseline/API đầy đủ trên main; what-if chưa chạy; chưa nghiệm thu toàn bộ P0/P1 |
| Dữ liệu | Nguồn nghiên cứu, provenance, Source Lock và Hybrid | Chưa logistics-ready; Hybrid chưa được API F5 tiếp nhận |

Đã có [bằng chứng HTTP](services/optimizer/TV1_LIVE_INTEGRATION.md) và [browser demo](docs/evidence/optimizer-live-browser/README.md) trên dữ liệu nghiên cứu. Đây là kết quả theo phạm vi được ghi trong từng báo cáo, không phải UAT toàn hệ thống.

## Kiến trúc

```mermaid
flowchart LR
  UI[React / Vite] -->|REST /api/v1| API[NestJS]
  API --> DB[(PostgreSQL 16 / PostGIS / Prisma)]
  API -->|HTTP nội bộ| OPT[Python Optimizer]
  API -->|HTTP nội bộ| OCR[Python OCR]
```

Frontend chỉ gọi NestJS. Python không truy cập DB; FastAPI chỉ là adapter nội bộ. Không thêm broker hoặc Kubernetes.

## Bắt đầu

Node theo [.nvmrc](.nvmrc), npm, Python 3.11 cho optimizer, Docker cho PostgreSQL/PostGIS. Mỗi app có lockfile riêng.

Chạy stack phát triển bằng PowerShell từ repo root; chỉ copy `.env` khi chưa có để giữ cấu hình hiện tại:

```powershell
if (!(Test-Path .env)) { Copy-Item .env.example .env }
docker compose up -d db
Push-Location apps/backend
if (!(Test-Path .env)) { Copy-Item .env.example .env }
npm ci
npx prisma migrate deploy
Pop-Location
docker compose up --build -d
Invoke-RestMethod http://localhost:3000/api/v1/health
```

Migration áp dụng các file đã có; container không tự migrate. Compose mặc định không bật demo optimizer hoặc workflow EIR local. Health dependency `up` không chứng minh tính năng nghiệp vụ đã chạy.

| Thành phần | Địa chỉ mặc định |
|---|---|
| Frontend | `http://localhost:5173` |
| API / Swagger | `http://localhost:3000/api/v1` / `http://localhost:3000/api/docs` |
| PostgreSQL host | `localhost:5433` |
| Python services | Không publish trong Compose; local dev dùng loopback |

## Dữ liệu nghiên cứu

BASE synthetic dùng kiểm thử; Hybrid là dataset bán giả lập; ALL_ROAD/GREEDY là phương án baseline thuật toán. Ba khái niệm này khác nhau. Nguồn công bố, giá trị suy ra, giả định và dữ liệu sinh phải có nhãn riêng; không coi Hybrid là đơn hàng/lịch/giá vận hành đã xác minh. TEU khác số container; thời gian lưu UTC, hiển thị Asia/Ho_Chi_Minh.

Xem [mục lục dữ liệu hiện hành](docs/data/README.md) và [quy tắc dữ liệu](data/README.md). Không sửa dữ liệu thiếu, hash hoặc cờ phê duyệt để ép hệ thống nhận input.

## Tài liệu và trách nhiệm

- [Backend TV5](apps/backend/README.md), [Frontend TV6](apps/frontend/README.md).
- [Optimizer TV1](services/optimizer/README.md), [OCR TV3](services/ocr/README.md).
- [BA/Requirements TV4](docs/requirements/README.md), [UAT](docs/uat/README.md), [kiểm thử](tests/README.md), [notebook nghiên cứu](notebooks/README.md).
- [Demo local F4/F5](docs/optimizer-research-demo.md), [kiến trúc](docs/architecture.md), [đóng góp](CONTRIBUTING.md), [quy định repo](AGENTS.md).

TV1 phụ trách optimizer/kiến trúc; TV2 dữ liệu; TV3 OCR; TV4 BA/UAT; TV5 Backend/DB; TV6 Frontend. Một người đảm nhận TV1 và TV2. Làm trên nhánh riêng, PR có reviewer và CI; không push thẳng main.

Repo private, phục vụ học tập; chưa cấp phép sử dụng lại.
