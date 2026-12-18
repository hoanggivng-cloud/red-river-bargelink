# Red River BargeLink

Đồ án Smart Logistics hỗ trợ điều phối viên forwarder lập kế hoạch tuần cho container xuất khẩu từ KCN Bắc Ninh đến cảng Hải Phòng/Lạch Huyện: lô nào đi xe tải trực tiếp, lô nào đi xe tải đến ICD Quế Võ rồi ghép chuyến sà lan.

Kế hoạch cân đối chi phí cửa-đến-cửa, nguy cơ không kịp cut-off tàu biển và phát thải CO₂e, trong giới hạn lịch chuyến và sức chở. Không áp ngưỡng container cố định: F4 tính hòa vốn để tham khảo; F5 tự phân bổ cả tuần từ chi phí và ràng buộc, không yêu cầu đạt n* trước khi giải. Không cam kết trước mức tiết kiệm.

## Tổng quan: điều phối container hoạt động thế nào

### Bối cảnh

Mỗi tuần, forwarder nhận nhiều **lô hàng** từ các KCN Bắc Ninh. Mỗi lô gồm một số container 20 ft/40 ft, có thời điểm hàng sẵn sàng (ready), cảng đích và hạn hạ bãi trước khi tàu biển đóng hàng (**cut-off**). Điều phối viên phải quyết định từng lô đi đường nào. Trước đây việc này thường dựa vào kinh nghiệm.

Chỉ so cước chặng chính hoặc đếm số container là chưa đủ. Sà lan có thêm chặng xe tải đến ICD, phí nâng hạ và phải chờ theo lịch chuyến. Xe tải trực tiếp thì linh hoạt hơn nhưng có chi phí và phát thải riêng. Vì vậy, hệ thống phải xét cả tuần cùng lúc.

### Hai phương án cho mỗi lô

```mermaid
flowchart LR
  KCN[KCN Bắc Ninh<br/>điểm lấy hàng] -->|A. Xe tải trực tiếp| PORT[Cảng Hải Phòng /<br/>Lạch Huyện]
  KCN -->|B1. Xe tải chặng ngắn| ICD[ICD Quế Võ<br/>hạ bãi, nâng lên sà lan]
  ICD -->|B2. Sà lan theo lịch chuyến<br/>sức chở theo mùa khô/lũ| PORT
  PORT --> SHIP[Tàu biển<br/>cut-off]
```

| | A. Xe tải trực tiếp | B. Xe tải → ICD Quế Võ → sà lan |
|---|---|---|
| Chi phí | Cước xe mỗi container (`c^R`) | Xe đến ICD + nâng hạ + cước sà lan (`c^B`), cộng phí mở chuyến (`F_j`) nếu chuyến được dùng |
| Thời gian | Không phụ thuộc lịch chuyến | Phải khớp lịch chuyến, sức chở và cut-off |
| Rủi ro | Lô không ghép vào chuyến nào | Có xác suất lỡ tàu `p` và tiền phạt `π` mỗi container |
| CO₂e | Theo GLEC v3.0 / ISO 14083 | Theo GLEC v3.0 / ISO 14083, gồm cả chặng xe đến ICD |

Hệ thống không mặc định sà lan luôn rẻ hơn và không cam kết trước mức tiết kiệm.

### Quy trình một tuần lập kế hoạch

```mermaid
flowchart TD
  A[1. Danh mục — F1<br/>KCN, ICD, cảng, tuyến, biểu phí, chuyến sà lan] --> B
  B[2. Nhập lô tuần — F2<br/>form hoặc Excel; TEU tự suy ra] --> D
  C[Phiếu EIR — F3<br/>OCR đề xuất, người xác nhận] -.thời gian thực tế.-> D
  D[3. Chuẩn bị dữ liệu<br/>chi phí cửa-đến-cửa, xác suất lỡ tàu bằng Monte Carlo, CO₂e] --> E
  E[4. Tối ưu MILP — F5<br/>chọn mục tiêu và β, ε, K] --> F
  F{5. Validator<br/>kiểm R1–R7} -->|hợp lệ| G
  F -->|vi phạm hoặc thiếu dữ liệu| X[Báo lỗi: INFEASIBLE /<br/>INSUFFICIENT_DATA]
  G[6. Kết quả — F6<br/>bản đồ, bảng phân bổ, Gantt, rủi ro] --> H
  H[7. So sánh — F7<br/>với toàn bộ xe tải và luật kinh nghiệm] --> I[8. Khóa lô, chạy lại, xuất báo cáo<br/>F8, F13]
```

1. **Danh mục (F1).** Khai báo các điểm KCN, ICD và cảng, cùng tuyến đường, biểu phí và lịch, sức chở của chuyến sà lan. Mỗi số liệu phải có nguồn (xem [Dữ liệu nghiên cứu](#dữ-liệu-nghiên-cứu)).
2. **Nhập lô (F2).** Điều phối viên nhập điểm đi, cảng đích, số container 20/40 ft, ready và cut-off. TEU được tính tự động (20 ft = 1, 40 ft = 2). Import Excel chỉ thêm mới, trong một transaction.
3. **Số hóa EIR (F3).** OCR chỉ đề xuất các trường, người dùng phải xác nhận. Chỉ phiếu đã xác nhận mới được dùng để thống kê thời gian vận chuyển thực tế (F10).
4. **Chuẩn bị dữ liệu.** Với mỗi cặp lô và chuyến, hệ thống tính chi phí cửa-đến-cửa, xác suất lỡ tàu `p_lj` (Monte Carlo 1.000 mẫu) và phát thải CO₂e. Thiếu dữ liệu thì trả `INSUFFICIENT_DATA`, không tự điền giá trị mặc định.
5. **Tối ưu (F5).** MILP phân bổ toàn bộ lô trong tuần theo mục tiêu đã chọn.
6. **Validator.** Một bộ kiểm độc lập rà lại R1–R7. Kết quả chỉ được hiển thị là hợp lệ khi không có vi phạm. Sau tối ưu, hệ thống đánh giá lại rủi ro bằng 10.000 mẫu.
7. **Kết quả và so sánh (F6–F7).** Kết quả gồm bản đồ, bảng phân bổ, Gantt và xác suất lỡ tàu từng lô. Phương án được so với "toàn bộ xe tải" và "luật kinh nghiệm" trên cùng bộ dữ liệu.
8. **Điều chỉnh (P1).** Có thể khóa lô rồi chạy lại (F8), chia phí sà lan theo TEU (F9), chạy what-if (F12) và xuất Excel/PDF (F13).

### Bộ tối ưu quyết định thế nào

Biến quyết định: `y_l` = lô *l* đi xe tải; `x_lj` = lô *l* đi chuyến sà lan *j*; `z_j` = chuyến *j* được sử dụng. Mục tiêu chi phí kỳ vọng:

```text
min  Σ_l n_l·c^R_l·y_l  +  Σ_j F_j·z_j  +  Σ_l Σ_j n_l·(c^B_lj + π_l·p_lj)·x_lj
     └ chi phí xe tải ┘   └ phí mở chuyến ┘   └ biến phí sà lan + phạt lỡ tàu kỳ vọng ┘
```

| Ràng buộc | Ý nghĩa nghiệp vụ |
|---|---|
| R1 | Mỗi lô được gán đúng một phương án: xe tải hoặc một chuyến sà lan. Không chia lô. |
| R2 | Tổng TEU trên chuyến không vượt sức chở của mùa (khô hoặc lũ). Chuyến chưa mở thì không nhận lô. |
| R3 | Chỉ ghép lô vào chuyến đúng cảng đích, sau thời điểm ready và kịp cut-off. |
| R4 | Loại cặp lô–chuyến có xác suất lỡ tàu vượt mức chấp nhận `β`. |
| R5 | Số chuyến thuê nguyên không vượt `K`. |
| R6 | Lô đã khóa giữ nguyên lựa chọn. Nếu các khóa mâu thuẫn, hệ thống báo vô nghiệm. |
| R7 | Tổng phát thải `E ≤ ε` khi mục tiêu có giới hạn phát thải. |

| Mục tiêu (API v2) | Cách giải |
|---|---|
| Rẻ nhất (`cheapest`) | Cực tiểu chi phí; nếu chi phí bằng nhau thì chọn phát thải thấp hơn |
| Cân bằng (`balanced`) | Cực tiểu chi phí với điều kiện `E ≤ ε` |
| Xanh nhất (`green`) | Tìm chi phí nhỏ nhất `C_min`, rồi cực tiểu phát thải với `C ≤ C_min + Δ` |

**F4 (hòa vốn) khác F5 (phân bổ).** F4 trả lời cho một lô riêng lẻ: với biểu phí này, cần bao nhiêu container thì phương án sà lan có lợi hơn. Kết quả F4 chỉ để tham khảo. F5 không dùng ngưỡng `n*` để chặn chuyến, vì chi phí cố định và biến đổi đã nằm sẵn trong mục tiêu. Một lô "có lợi" theo F4 vẫn có thể đi xe tải trong kế hoạch tuần vì lịch, sức chở hoặc rủi ro. Công thức chi tiết có ở [BA §5](docs/ba/BA-TV4.md#economic-model) và [đặc tả MILP](docs/model/milp-spec.md).

### Thuật ngữ

| Thuật ngữ | Nghĩa |
|---|---|
| Lô (shipment) | Nhóm container cùng điểm đi, cảng đích, ready và cut-off; được phân bổ nguyên lô |
| Chuyến (barge trip) | Một chuyến sà lan ICD → cảng có lịch, sức chở và phí riêng; có thể là mua chỗ hoặc thuê nguyên |
| TEU | Đơn vị sức chở: 20 ft = 1 TEU, 40 ft = 2 TEU. Chi phí tính theo container, sức chở tính theo TEU |
| Cut-off | Hạn cuối hạ container tại cảng để kịp tàu biển |
| EIR | Phiếu giao nhận container (Equipment Interchange Receipt), dùng làm bằng chứng thời gian thực tế |
| `β`, `ε`, `K` | Mức rủi ro chấp nhận, giới hạn phát thải và số chuyến thuê nguyên tối đa. Để trống nghĩa là không ràng buộc |

### Phạm vi

Chỉ xét container khô 20/40 ft, chiều xuất khẩu KCN → cảng, hành lang Bắc Ninh – ICD Quế Võ – Hải Phòng/Lạch Huyện, kế hoạch theo tuần với kịch bản mùa khô và mùa lũ. Không gồm GPS/IoT trực tiếp, hàng lạnh/rời, đường sắt, ePort, tự huấn luyện OCR hoặc tối ưu lại theo thời gian thực. F1–F7 là P0; F8–F13 là P1, chỉ làm sau khi P0 đạt; F14 tùy chọn; F15 ngoài phạm vi. Đặc tả đầy đủ ở [BA](docs/ba/BA-TV4.md).

## Hiện trạng đã nghiệm thu cho demo nghiên cứu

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

Luồng bổ sung ngày 14/12/2026: [nhập Hybrid → chọn lô DB → solver thật → lưu → F6](docs/research-planning-flow.md). Luồng này có gate nghiên cứu riêng, không thay đổi phạm vi nghiệm thu snapshot 12/12 ở bảng trên và không phê duyệt vận hành dữ liệu TV2.

```mermaid
flowchart LR
  UI[React / Vite] -->|REST /api/v1| API[NestJS]
  API --> DB[(PostgreSQL 16 / PostGIS / Prisma)]
  API -->|HTTP nội bộ| OPT[Python Optimizer]
  API -->|HTTP nội bộ| OCR[Python OCR]
```

Frontend chỉ gọi NestJS. Python không truy cập DB; FastAPI chỉ là adapter nội bộ. Không thêm broker hoặc Kubernetes.

## Bắt đầu

**RBAC v3 / đăng nhập Backend thật:** dùng [hướng dẫn fresh clone độc lập](docs/team-rbac-v3-fresh-clone.md) (macOS đã kiểm thử; Windows chưa kiểm thử). Các bảng nghiệm thu 12/12 và quickstart Compose dưới đây là snapshot lịch sử, không tự provision session/RBAC hoặc dữ liệu TV2.

Node theo [.nvmrc](.nvmrc), Python 3.11 cho optimizer/OCR và Docker Compose v2 cho PostgreSQL/PostGIS. Mỗi app có dependencies riêng. [Hướng dẫn RBAC v3](docs/team-rbac-v3-fresh-clone.md) ghi quy trình host đã kiểm chứng trên clone sạch macOS, cấu hình Origin/CSRF và bootstrap explicit. [Runbook 12/12](docs/research-demo-handover.md) giữ nguyên như hồ sơ lịch sử. Seed foundation không tự tạo tài khoản hoặc dữ liệu TV2; research import là bước riêng.

| Thành phần | Địa chỉ mặc định |
|---|---|
| Frontend | `http://127.0.0.1:5173` |
| API / Swagger | `http://127.0.0.1:3000/api/v1` / `http://127.0.0.1:3000/api/docs` |
| PostgreSQL host | `127.0.0.1:5433` |
| Python services | Không publish trong Compose; local dev dùng loopback |

Origin là so khớp chính xác: `localhost` và `127.0.0.1` không tương đương với CORS. Dùng nhất quán origin `http://127.0.0.1:5173` theo `.env.example`.

### Compose foundation (PowerShell; chưa cấu hình F14/RBAC v3)

Compose dưới đây giữ cấu hình tương thích cũ, không phải đường chạy RBAC v3 đã nghiệm thu. Backend container không nhận đủ AUTH_* và loopback guard không được nới cho Docker NAT. Để dùng real login/RBAC, chọn host profile trong hướng dẫn mới. Tóm tắt từ [handover](docs/research-demo-handover.md#khởi-động-với-docker-compose); bản POSIX và chế độ chạy từ host xem tại đó. Chỉ sao chép `.env` khi chưa có, không ghi đè cấu hình cá nhân.

```powershell
if (!(Test-Path .env)) { Copy-Item .env.example .env }
if (!(Test-Path apps/backend/.env)) { Copy-Item apps/backend/.env.example apps/backend/.env }
if (!(Test-Path apps/frontend/.env)) { Copy-Item apps/frontend/.env.example apps/frontend/.env }
# Đặt POSTGRES_PASSWORD trong .env và DATABASE_URL trong apps/backend/.env cùng một giá trị.
docker compose up -d db optimizer ocr
Push-Location apps/backend; npm ci; npx prisma migrate deploy; Pop-Location
docker compose up --build -d
Invoke-RestMethod http://127.0.0.1:3000/api/v1/health   # mong đợi status=ok, db/optimizer/ocr=up
```

Lưu ý:
- Compose **không** tự seed dữ liệu nghiệp vụ, nên DB mới sẽ rỗng. Health trả 200 không có nghĩa là đã có dữ liệu demo.
- Các gate `OPTIMIZER_RESEARCH_DEMO_ENABLED`, `EIR_UPLOAD_ENABLED`, `EIR_REVIEW_MUTATIONS_ENABLED` mặc định `false`. Không bật chỉ để một bước demo "chạy được".
- Dừng bằng `docker compose stop`. **Không dùng `docker compose down -v`** nếu muốn giữ dữ liệu local.

## Cấu trúc repo

| Thư mục | Nội dung | Owner |
|---|---|---|
| `apps/backend` | NestJS API `/api/v1`, Prisma schema/migration | TV5 |
| `apps/frontend` | React + Vite + Leaflet | TV6 |
| `services/optimizer` | Python 3.11: MILP, Monte Carlo, adapter FastAPI nội bộ | TV1 |
| `services/ocr` | Python: OCR phiếu EIR, adapter FastAPI nội bộ | TV3 |
| `data/` | Pipeline dữ liệu, `raw/`, `processed/`, `source_registry.csv` | TV2 |
| `docs/` | BA, requirements, mô hình (`docs/model/milp-spec.md`), ADR, UAT, evidence | TV4 |
| `infra/db` | Script khởi tạo PostGIS cho Compose | TV5 |
| `notebooks/`, `tests/` | Notebook nghiên cứu, tài liệu và kết quả kiểm thử | — |

## Kiểm tra trước khi mở PR

```sh
cd apps/backend   && npm run lint && npm run typecheck && npm test
cd apps/frontend  && npm run lint && npm run typecheck && npm run build
cd services/<svc> && ruff check . && pytest
```

Kiểm tra dữ liệu `data/` bằng lệnh `/check-data` (Claude Code) hoặc prompt trong `.claude/commands/check-data.md`. Chỉ báo PASS cho bước đã chạy thật.

## Dữ liệu nghiên cứu

BASE synthetic dùng kiểm thử; Hybrid là dataset bán giả lập; ALL_ROAD/GREEDY là phương án baseline thuật toán. Ba khái niệm này khác nhau. Nguồn công bố, giá trị suy ra, giả định và dữ liệu sinh phải có nhãn riêng; không coi Hybrid là đơn hàng/lịch/giá vận hành đã xác minh. TEU khác số container; thời gian lưu UTC, hiển thị Asia/Ho_Chi_Minh.

Mỗi con số phải có một dòng trong `data/source_registry.csv` (`source_url`, `accessed_at`, `quote`, `evidence_file`) với `status` là `real`, `estimated` hoặc `synthetic`. Không commit dữ liệu cá nhân, biển số xe hay tên khách hàng thật (Nghị định 13/2023/NĐ-CP).

Xem [mục lục dữ liệu hiện hành](docs/data/README.md) và [quy tắc dữ liệu](data/README.md). Không sửa dữ liệu thiếu, hash hoặc cờ phê duyệt để ép hệ thống nhận input.

## Tài liệu và trách nhiệm

- [Backend TV5](apps/backend/README.md), [Frontend TV6](apps/frontend/README.md).
- [Optimizer TV1](services/optimizer/README.md), [OCR TV3](services/ocr/README.md).
- [BA/Requirements TV4](docs/requirements/README.md), [UAT](docs/uat/README.md), [kiểm thử](tests/README.md), [notebook nghiên cứu](notebooks/README.md).
- [Demo local F4/F5](docs/optimizer-research-demo.md), [kiến trúc](docs/architecture.md), [đóng góp](CONTRIBUTING.md), [quy định repo](AGENTS.md).

TV1 phụ trách optimizer/kiến trúc; TV2 dữ liệu; TV3 OCR; TV4 BA/UAT; TV5 Backend/DB; TV6 Frontend. Một người đảm nhận TV1 và TV2. Làm trên nhánh riêng, PR có reviewer và CI; không push thẳng main.

Repo private, phục vụ học tập; chưa cấp phép sử dụng lại.
