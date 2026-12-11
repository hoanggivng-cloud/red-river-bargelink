# Frontend — TV6

React, TypeScript, Vite và Leaflet cho giao diện điều phối Red River BargeLink. Mọi API đi qua NestJS `/api/v1`.

## Mức tích hợp

| Luồng | Hiện trạng |
|---|---|
| Danh mục/lô/Excel | Đã có client NestJS và giao diện |
| Kế hoạch/kết quả | Đọc kế hoạch, phân bổ; có bảng/bản đồ/Gantt; chưa có API tạo kế hoạch vận hành |
| Demo F4/F5 | Panel nghiên cứu riêng gọi NestJS, tắt mặc định; fixture F4 và BASE F5, không lưu kế hoạch |
| EIR và P1 | Có giao diện/fixture; workflow EIR local Backend chưa phải API browser-ready; what-if chưa chạy |
| F7 | API mode báo chưa tích hợp; fixture không phải kết quả baseline mới được tính |

Mock/fixture phục vụ kiểm tra giao diện. Khi API lỗi, không dùng mock để trình bày như kết quả thật. Một số thông báo trong panel F4/EIR cũ còn lỗi thời về sự tồn tại của Python/controller; xem [hiện trạng BA](../../docs/ba/BA-TV4.md#implementation-status).

F4 cần hiển thị đúng đơn vị và điều kiện của ngưỡng tính được, không dùng một số container cố định cho mọi trường hợp. F5 không yêu cầu gọi F4 hoặc nhập n* trước khi giải; kết quả phụ thuộc mode và ràng buộc. [Công thức/giới hạn](../../docs/ba/BA-TV4.md#economic-model).

## Chạy local

Từ `apps/frontend`, dùng Node theo `.nvmrc`:

```powershell
if (!(Test-Path .env)) { Copy-Item .env.example .env }
npm ci
npm run dev
```

`VITE_API_BASE_URL` mặc định mẫu là `http://127.0.0.1:3000/api/v1`. Biến `VITE_*` được nhúng lúc build; không đưa token/operator secret vào đó. Đổi cấu hình cần khởi động lại dev server hoặc build lại.

```powershell
npm run lint
npm run typecheck
npm run build
npm run test:p0
```

Các script `test:f6`…`test:f13`, `test:read-api`, `test:tv2-live-component`, `test:optimizer-live` có trong `package.json`; đọc tiền điều kiện trước khi chạy. Tên test không chứng minh chức năng đã hoàn thành.

Xem [demo optimizer](../../docs/optimizer-research-demo.md), [bằng chứng browser theo phiên](../../docs/evidence/optimizer-live-browser/README.md), [BA](../../docs/ba/BA-TV4.md) và [UAT](../../docs/uat/README.md).
