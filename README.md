# Red River BargeLink

Đồ án Smart Logistics hỗ trợ điều phối viên forwarder lập kế hoạch tuần cho container xuất khẩu từ KCN Bắc Ninh đến cảng Hải Phòng/Lạch Huyện: lô nào đi xe tải trực tiếp, lô nào đi xe tải đến ICD Quế Võ rồi ghép chuyến sà lan.

Kế hoạch cân đối chi phí cửa-đến-cửa, nguy cơ không kịp cut-off tàu biển và phát thải CO₂e, trong giới hạn lịch chuyến và sức chở. Không áp ngưỡng container cố định: F4 tính hòa vốn để tham khảo; F5 tự phân bổ cả tuần từ chi phí và ràng buộc, không yêu cầu đạt n* trước khi giải. Không cam kết trước mức tiết kiệm.

## Bài toán và phạm vi

- **F4 — hòa vốn:** so kinh tế một lô giữa xe tải trực tiếp và phương án kết hợp sà lan. Ngưỡng phụ thuộc phí, cơ cấu container, sức chở và số chuyến; không mặc định 20 container.
- **F5 — phân bổ:** tối ưu đồng thời các lô và chuyến trong tuần bằng MILP. Gom hàng phải đáp ứng lịch, cảng đích và cut-off; có thể chọn xe tải khi phù hợp.
- **F6–F7:** trình bày phương án và so sánh với toàn bộ xe tải/luật kinh nghiệm trên cùng dữ liệu.
- **F3/F10:** OCR đề xuất trường EIR, người dùng xác nhận; timestamp hợp lệ phục vụ thống kê thời gian. Phiếu synthetic không phải quan trắc thực tế.

Chỉ xét container khô 20/40 ft, chiều xuất khẩu và kịch bản mùa khô/mùa lũ. Không gồm GPS/IoT trực tiếp, hàng lạnh/rời, đường sắt, ePort hoặc tự huấn luyện OCR. F1–F7 là P0; F8–F13 là P1 sau P0; F14 tùy chọn, F15 ngoài phạm vi. Đặc tả đầy đủ ở [BA](docs/ba/BA-TV4.md).

<<<<<<< HEAD
## Hiện trạng đã nghiệm thu cho demo nghiên cứu
=======
**Đối chiếu nguồn ngày 04/12/2026** (chi tiết, trích dẫn và bản gốc: [notebook 14](notebooks/tv2_research_workflow/14_Source_and_Coordinate_Ledger.ipynb)). Các nguồn mới còn là *ứng viên*, chưa vào `data/source_registry.csv`:

| Số liệu đề bài | Kết quả đối chiếu | Cách dùng |
|---|---|---|
| ~98% container đi xe tải | Báo Nhân Dân (NDO) 28/09/2026 nêu "98%" container đi đường bộ | Khớp, nhưng là bài báo (thứ cấp) |
| Cước sà lan rẻ hơn 25–35% | Chưa có nguồn chính thức. Bộ Xây dựng (~09/2025) nêu chi phí thủy có thể giảm **10–15%** cùng cự ly (chưa tải trực tiếp được, cần đọc thủ công) | **Không dùng 25–35% làm căn cứ**; chạy kịch bản cả hai mức |
| Cửa-đến-cửa tiết kiệm 15–18% | Chưa tìm được nguồn | Chưa kiểm chứng; không trình bày như kết quả |
| Chờ 12–20 giờ (số liệu 2023) | Chưa kiểm chứng. HHIT tự báo cáo turnaround xe tải 16 phút (ADB, 01/2026), khác định nghĩa | Phải định nghĩa "thời gian chờ" trước khi dùng; ghi năm 2023 |

Nguồn mới đáng chú ý: hành lang Hải Phòng–Bắc Ninh khoảng 20 chuyến/tuần, tàu sông dưới 120 TEU (NDO 09/2026); phí hạ tầng cảng Hải Phòng đang có **dự thảo** nghị quyết mới (dự kiến hiệu lực 01/01/2027, chưa ban hành, chưa nêu mức phí). Cước xe đúng từng cặp điểm vẫn **chưa có** nguồn chính thức.

## Hệ thống làm gì
>>>>>>> fix/data-tv2-nb02-validation

Mã được nghiệm thu: `8aff8e7ae980ca1f0dede62c44ed6d74b21b7d03` (12/12/2026). Đây là trạng thái demo nghiên cứu đã kiểm tra HTTP và Chrome; không phải xác nhận production-ready. Phạm vi và cách dựng môi trường có trong [handover và runbook](docs/research-demo-handover.md).

| Phần | Trạng thái demo | Giới hạn chính |
|---|---|---|
| F1–F3 | Danh mục/lô và EIR đọc được khi có dữ liệu; EIR trên browser chỉ đọc | Nút TV2 còn `PENDING`; upload/xác nhận/từ chối browser bị khóa |
| F4–F5 | Có BASE CONTROL research adapter bị tắt mặc định; Hybrid Explorer dùng gói offline | Không chạy Hybrid solver HTTP, không lưu kế hoạch; các gate HTTP đang tắt |
| F6–F7 | Phân bổ Hybrid đã ghim evidence và đối chiếu ba mode | Dữ liệu nghiên cứu bán giả lập; không có Gantt đã xác minh |
| F8–F11 | Giao diện/phần xử lý hiện có tùy nguồn dữ liệu | Không hàm ý đủ API hay dữ liệu vận hành cho mọi luồng |
| F12–F13 | So sánh hai scenario evidence offline; xuất Excel và bản in A4/PDF | Không phải What-if mới, nhân quả hay kế hoạch vận hành |

F6/F7/F12/F13 được kiểm tra với evidence đóng gói trong repo. Các số liệu Backend đã thấy trong lần nghiệm thu yêu cầu snapshot DB integration riêng; không được seed tự động từ checkout mới.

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

Node theo [.nvmrc](.nvmrc), Python 3.11 cho optimizer/OCR và Docker Compose v2 cho PostgreSQL/PostGIS. Mỗi app Python/Node có dependencies riêng. Xem hướng dẫn cho macOS và Windows trong [handover](docs/research-demo-handover.md). Hướng dẫn chưa được chạy trên checkout sạch, nên không khẳng định demo Backend có dữ liệu ngay sau clone.

| Thành phần | Địa chỉ mặc định |
|---|---|
| Frontend | `http://127.0.0.1:5173` |
| API / Swagger | `http://127.0.0.1:3000/api/v1` / `http://127.0.0.1:3000/api/docs` |
| PostgreSQL host | `127.0.0.1:5433` |
| Python services | Không publish trong Compose; local dev dùng loopback |

Origin là so khớp chính xác: `localhost` và `127.0.0.1` không tương đương với CORS. Dùng nhất quán origin `http://127.0.0.1:5173` theo `.env.example`.

## Dữ liệu nghiên cứu

BASE synthetic dùng kiểm thử; Hybrid là dataset bán giả lập; ALL_ROAD/GREEDY là phương án baseline thuật toán. Ba khái niệm này khác nhau. Nguồn công bố, giá trị suy ra, giả định và dữ liệu sinh phải có nhãn riêng; không coi Hybrid là đơn hàng/lịch/giá vận hành đã xác minh. TEU khác số container; thời gian lưu UTC, hiển thị Asia/Ho_Chi_Minh.

Xem [mục lục dữ liệu hiện hành](docs/data/README.md) và [quy tắc dữ liệu](data/README.md). Không sửa dữ liệu thiếu, hash hoặc cờ phê duyệt để ép hệ thống nhận input.

## Tài liệu và trách nhiệm

- [Backend TV5](apps/backend/README.md), [Frontend TV6](apps/frontend/README.md).
- [Optimizer TV1](services/optimizer/README.md), [OCR TV3](services/ocr/README.md).
- [BA/Requirements TV4](docs/requirements/README.md), [UAT](docs/uat/README.md), [kiểm thử](tests/README.md), [notebook nghiên cứu](notebooks/README.md).
- [Demo local F4/F5](docs/optimizer-research-demo.md), [kiến trúc](docs/architecture.md), [đóng góp](CONTRIBUTING.md), [quy định repo](AGENTS.md).

TV1 phụ trách optimizer/kiến trúc; TV2 dữ liệu; TV3 OCR; TV4 BA/UAT; TV5 Backend/DB; TV6 Frontend. Một người đảm nhận TV1 và TV2. Làm trên nhánh riêng, PR có reviewer và CI; không push thẳng main.

<<<<<<< HEAD
Repo private, phục vụ học tập; chưa cấp phép sử dụng lại.
=======
```powershell
Copy-Item .env.example .env
docker compose up -d db
Push-Location apps/backend
Copy-Item .env.example .env
npm ci
npm run prisma:migrate -- --name enable_postgis
Pop-Location
docker compose up --build -d
Invoke-RestMethod http://localhost:3000/api/v1/health
```

Kết quả kiểm chứng: `{"status":"ok","db":"up","optimizer":"up","ocr":"up"}`; xem [bảng kiểm tra và giới hạn](docs/verification.md).
TODO kiểm chứng trên macOS/Linux: thay `Copy-Item` bằng `cp`, `Push-Location`/`Pop-Location` bằng `cd apps/backend`/`cd ../..`, `Invoke-RestMethod` bằng `curl`. Giá trị `change_me` chỉ dùng phát triển cục bộ; không commit `.env`. Các lệnh chạy từng phần và venv có trong [CONTRIBUTING](CONTRIBUTING.md).

## URL và port khi chạy

| Thành phần | URL / port host | Ghi chú |
|---|---|---|
| Frontend | http://localhost:5173 | Compose nginx; local Vite cùng port |
| Health API | http://localhost:3000/api/v1/health | HTTP 200 kể cả `degraded` |
| Swagger | http://localhost:3000/api/docs | OpenAPI |
| PostgreSQL | localhost:5433 | Container 5432 |
| Optimizer / OCR | Không publish | Container 8000; local dev 8001 / 8002 |

`status=ok` khi cả ba dependency up, còn lại `degraded`; `db`, `optimizer`, `ocr` là `up|down`. Vite nhận API URL lúc build. Port trên là mặc định, chỉnh bằng env.

## Đóng góp

Branch riêng → PR → ít nhất một reviewer khác tác giả → CI xanh → squash merge. Không push trực tiếp main sau bootstrap. Xem [CONTRIBUTING](CONTRIBUTING.md).

## Lộ trình

| Tuần | Gate | Trạng thái |
|---|---|---|
| W1 | Data feasibility | Đang dựng nền tảng; feasibility chờ TV2 xác nhận |
| W2 | Foundation | TODO |
| W3 | Core validity | TODO |
| W4 | End-to-end MVP | TODO |
| W5 | Core freeze, engine v1.0 tag | TODO |
| W6 | Experiments: 30 tuần kịch bản | TODO |
| W7 | Quality | TODO |
| W8 | Handover | TODO |

## Nhóm

| TV | Vai trò | Sở hữu |
|---|---|---|
| TV1 | Trưởng nhóm, Repo Owner, Technical Lead | Kiến trúc, repo, CI, `services/optimizer` |
| TV2 | Data & Logistics Research | `data/` |
| TV3 | OCR / Document AI | `services/ocr` |
| TV4 | BA / Project Coordinator / QA-UAT | `docs/requirements`, `docs/uat`, backlog |
| TV5 | NestJS Backend / Prisma-PostGIS / DevOps | `apps/backend`, `docker-compose.yml` |
| TV6 | Frontend / UI-UX | `apps/frontend` |

## Dữ liệu và giới hạn

Mỗi tham số có nguồn, ngày lấy/ngày hiệu lực, đơn vị, nhãn `real|estimated|synthetic`. EIR mô phỏng phải ghi `synthetic`; không commit dữ liệu cá nhân/biển số xe. TEU, VND, giờ, km, kgCO₂e; lưu thời gian UTC, hiển thị Asia/Ho_Chi_Minh.
Kết quả chỉ có giá trị trong bộ giả định công bố. CO₂e dự kiến ước tính theo GLEC v3.0 / ISO 14083 (phiên bản của file GLEC v3 đã tìm thấy cần đối chiếu với v3.0; hệ số mặc định là của châu Âu), không phải số đo và chưa được triển khai. Không cam kết trước mức tiết kiệm. Xem [quy tắc dữ liệu](data/README.md).

## Tài liệu

- [Kiến trúc](docs/architecture.md), [Database Design v1](docs/database/database-design.md), [ADR 0001](docs/adr/0001-nestjs-backend.md)
- [Optimizer contract](docs/api/optimizer-contract.md), [OCR contract](docs/api/ocr-contract.md)
- [MILP draft](docs/model/milp-spec.md), [tiêu chí nghiệm thu](docs/uat/README.md)
- [Labels](docs/labels.md), [kiểm tra thực tế](docs/verification.md)

## Giấy phép

Private – phục vụ mục đích học tập, chưa cấp phép sử dụng lại.
>>>>>>> fix/data-tv2-nb02-validation
