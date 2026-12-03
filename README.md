# Red River BargeLink

Hệ thống tối ưu phân bổ container xuất khẩu giữa xe tải và sà lan trên tuyến Bắc Ninh – Hải Phòng, đồ án Smart Logistics của nhóm 6 thành viên trong 8 tuần.

**🚧 Tuần 1 – đang dựng nền tảng (Foundation)**

## Bài toán

- Khoảng 98% container qua cảng Hải Phòng đi xe tải.
- Cước sà lan rẻ hơn 25–35%, nhưng cửa-đến-cửa chỉ tiết kiệm 15–18% do thêm hai lần nâng hạ và xe hai đầu.
- Sà lan có thể chờ 12–20 giờ tại cảng.
- Cần gom đủ hàng nhiều doanh nghiệp và vẫn kịp cut-off tàu biển.

Các số liệu trên lấy từ bối cảnh đề bài, được mô tả là nguồn công bố/thứ cấp; TV2 cần tìm nguồn và kiểm chứng trước khi dùng làm bằng chứng. Đây không phải kết quả đo của dự án.

**Đối chiếu nguồn ngày 04/12/2026** (chi tiết, trích dẫn và bản gốc: [notebook 14](notebooks/tv2_research_workflow/14_Source_and_Coordinate_Ledger.ipynb)). Các nguồn mới còn là *ứng viên*, chưa vào `data/source_registry.csv`:

| Số liệu đề bài | Kết quả đối chiếu | Cách dùng |
|---|---|---|
| ~98% container đi xe tải | Báo Nhân Dân (NDO) 28/09/2026 nêu "98%" container đi đường bộ | Khớp, nhưng là bài báo (thứ cấp) |
| Cước sà lan rẻ hơn 25–35% | Chưa có nguồn chính thức. Bộ Xây dựng (~09/2025) nêu chi phí thủy có thể giảm **10–15%** cùng cự ly (chưa tải trực tiếp được, cần đọc thủ công) | **Không dùng 25–35% làm căn cứ**; chạy kịch bản cả hai mức |
| Cửa-đến-cửa tiết kiệm 15–18% | Chưa tìm được nguồn | Chưa kiểm chứng; không trình bày như kết quả |
| Chờ 12–20 giờ (số liệu 2023) | Chưa kiểm chứng. HHIT tự báo cáo turnaround xe tải 16 phút (ADB, 01/2026), khác định nghĩa | Phải định nghĩa "thời gian chờ" trước khi dùng; ghi năm 2023 |

Nguồn mới đáng chú ý: hành lang Hải Phòng–Bắc Ninh khoảng 20 chuyến/tuần, tàu sông dưới 120 TEU (NDO 09/2026); phí hạ tầng cảng Hải Phòng đang có **dự thảo** nghị quyết mới (dự kiến hiệu lực 01/01/2027, chưa ban hành, chưa nêu mức phí). Cước xe đúng từng cặp điểm vẫn **chưa có** nguồn chính thức.

## Hệ thống làm gì

1. Điều phối viên forwarder nhập danh sách lô hàng theo tuần; số hóa EIR và xác nhận trường OCR.
2. Tính chi phí cửa-đến-cửa, xác suất lỡ tàu và CO₂e.
3. Chọn xe tải hoặc ghép lô vào chuyến sà lan.
4. Validator độc lập kiểm tra ràng buộc trước khi hiển thị bản đồ, bảng, Gantt và so sánh.
5. Xuất kế hoạch/báo cáo; EIR đã xác nhận bổ sung dữ liệu thời gian cho mô phỏng.

Đây là luồng mục tiêu. Foundation hiện chỉ triển khai health, TEU và kiểm tra check digit ISO 6346. Người dùng chính là điều phối viên forwarder; các vai trò khác gồm ICD/sà lan, quản trị và cán bộ quản lý what-if.

## Phạm vi

Container khô 20/40 ft, chiều xuất khẩu KCN → cảng; 5–8 cụm KCN Bắc Ninh, ICD Quế Võ, cảng Hải Phòng và Lạch Huyện; kế hoạch tuần, mùa khô/mùa lũ.
Ngoài phạm vi: GPS/IoT/theo dõi trực tiếp, đường sắt, hàng lạnh/rời, ePort, tự huấn luyện OCR.

## Chức năng dự kiến

| Mã | Chức năng | Mức |
|---|---|---|
| F1 | Quản lý danh mục: KCN, ICD, cảng, tuyến, nhà xe, chuyến sà lan, biểu phí, tham số (có nguồn, ngày hiệu lực) | P0 – Bắt buộc |
| F2 | Nhập lô hàng tuần bằng form hoặc Excel mẫu | P0 |
| F3 | Số hóa phiếu EIR: upload ảnh/PDF → OCR → hiển thị song song → người dùng xác nhận/sửa → lưu | P0 |
| F4 | Tính hòa vốn nhanh một lô (xe thẳng vs sà lan) | P0 |
| F5 | Lập kế hoạch tuần: ưu tiên rẻ nhất / cân bằng / xanh nhất + mức rủi ro β | P0 |
| F6 | Kết quả: bản đồ tuyến, bảng phân bổ, Gantt sà lan, xác suất lỡ tàu từng lô | P0 |
| F7 | So sánh với "toàn bộ đi xe tải" và "luật kinh nghiệm" | P0 |
| F8 | Khóa lô và chạy lại | P1 – Nên có |
| F9 | Chia chi phí chuyến sà lan theo TEU | P1 |
| F10 | Thống kê thời gian vận chuyển từ EIR | P1 |
| F11 | Dashboard CO₂e, kgCO₂e/TEU, đường chi phí – CO₂e | P1 |
| F12 | What-if (giá dầu, cước, phí, tần suất sà lan) | P1 |
| F13 | Xuất kế hoạch/báo cáo Excel, PDF | P1 |
| F14 | Phân quyền | Có thể có |
| F15 | Kết nối ePort | Ngoài phạm vi |

## Kiến trúc

```mermaid
flowchart LR
  UI[React / Vite] -->|REST /api/v1| API[NestJS]
  API -->|Prisma / SQL tham số| DB[(PostgreSQL 16 / PostGIS)]
  API -->|HTTP nội bộ| OPT[Python Optimizer / FastAPI]
  API -->|HTTP nội bộ| OCR[Python OCR / FastAPI]
```

| Thành phần | Công nghệ |
|---|---|
| Backend chính | Node 24 LTS, NestJS 11, TypeScript strict, Swagger, Jest |
| Dữ liệu | PostgreSQL 16, PostGIS 3.4, Prisma 7.10.0 |
| Frontend | React, TypeScript, Vite, ESLint |
| Optimizer | Python 3.11, OR-Tools, PuLP, NumPy, pandas |
| OCR | Python 3.11, pdfplumber; extra OCR: PaddleOCR/PaddlePaddle/VietOCR/OpenCV |
| Hạ tầng | Docker Compose, GitHub Actions |

Frontend chỉ gọi NestJS. FastAPI là adapter nội bộ cho Python. Không message broker/Kubernetes.

## Cấu trúc repo

```text
red-river-bargelink/             # repo tại E:\DATTSM, không thêm thư mục lồng
├── apps/
│   ├── backend/                # TV5
│   │   ├── src/  prisma/  test/
│   │   └── Dockerfile
│   └── frontend/               # TV6
│       ├── src/api/
│       └── Dockerfile
├── services/
│   ├── optimizer/              # TV1: src/, tests/, pyproject.toml
│   └── ocr/                    # TV3: src/, tests/, pyproject.toml
├── data/                       # TV2
│   ├── raw/
│   ├── processed/
│   ├── scenarios/
│   └── samples/
├── docs/                       # TV1 kiến trúc; TV4 requirements/UAT
│   ├── api/
│   ├── model/
│   ├── requirements/
│   ├── uat/
│   └── adr/
├── infra/db/init/              # TV5
├── tests/                      # TV4 + TV5
├── .github/                    # TV1
│   ├── workflows/
│   └── ISSUE_TEMPLATE/
├── docker-compose.yml          # TV5
├── .env.example
├── CONTRIBUTING.md
└── README.md
```

## Yêu cầu môi trường

Node 24 LTS (`.nvmrc`: 24.15.0), npm, Python 3.11, Docker Desktop chạy Linux containers, Git. Mỗi app có lockfile riêng; không npm workspace.

## Cài đặt nhanh

Quy trình dưới đây đã chạy thành công trên Windows PowerShell với Docker Desktop Linux engine. Từ repo root:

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
