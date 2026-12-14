# Red River BargeLink

Đồ án Smart Logistics hỗ trợ điều phối viên forwarder lập kế hoạch tuần cho container xuất khẩu từ KCN Bắc Ninh đến cảng Hải Phòng/Lạch Huyện: lô nào đi xe tải trực tiếp, lô nào đi xe tải đến ICD Quế Võ rồi ghép chuyến sà lan.

Kế hoạch cân đối chi phí cửa-đến-cửa, nguy cơ không kịp cut-off tàu biển và phát thải CO₂e, trong giới hạn lịch chuyến và sức chở. Không áp ngưỡng container cố định: F4 tính hòa vốn để tham khảo; F5 tự phân bổ cả tuần từ chi phí và ràng buộc, không yêu cầu đạt n* trước khi giải. Không cam kết trước mức tiết kiệm.

## Bài toán và phạm vi

- **F4 — hòa vốn:** so kinh tế một lô giữa xe tải trực tiếp và phương án kết hợp sà lan. Ngưỡng phụ thuộc phí, cơ cấu container, sức chở và số chuyến; không mặc định 20 container.
- **F5 — phân bổ:** tối ưu đồng thời các lô và chuyến trong tuần bằng MILP. Gom hàng phải đáp ứng lịch, cảng đích và cut-off; có thể chọn xe tải khi phù hợp.
- **F6–F7:** trình bày phương án và so sánh với toàn bộ xe tải/luật kinh nghiệm trên cùng dữ liệu.
- **F3/F10:** OCR đề xuất trường EIR, người dùng xác nhận; timestamp hợp lệ phục vụ thống kê thời gian. Phiếu synthetic không phải quan trắc thực tế.

Chỉ xét container khô 20/40 ft, chiều xuất khẩu và kịch bản mùa khô/mùa lũ. Không gồm GPS/IoT trực tiếp, hàng lạnh/rời, đường sắt, ePort hoặc tự huấn luyện OCR. F1–F7 là P0; F8–F13 là P1 sau P0; F14 tùy chọn, F15 ngoài phạm vi. Đặc tả đầy đủ ở [BA](docs/ba/BA-TV4.md).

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

Repo private, phục vụ học tập; chưa cấp phép sử dụng lại.
