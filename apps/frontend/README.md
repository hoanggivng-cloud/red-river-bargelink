# Frontend — TV6

React, TypeScript, Vite và Leaflet cho giao diện điều phối Red River BargeLink. Mọi API đi qua NestJS `/api/v1`.

## Mức tích hợp

| Luồng | Hiện trạng |
|---|---|
| Danh mục/lô/Excel | Đã có client NestJS và giao diện |
| Kế hoạch/kết quả | Đọc kế hoạch, phân bổ; có bảng/bản đồ/Gantt; chưa có API tạo kế hoạch vận hành |
| Kế hoạch nghiên cứu từ DB | Chọn scenario/lô đã nhập, chạy ba mode qua NestJS, lưu và mở lại F6; cần phiên PLANNER, CSRF và gate nghiên cứu riêng; không vẽ Gantt giả định như lịch chạy thật |
| F4/F5 HTTP | Panel research BASE riêng gọi NestJS, tắt mặc định; F4 fixture, F5 chỉ BASE đã ghim, không lưu kế hoạch |
| EIR browser read | Có thể đọc hồ sơ synthetic qua NestJS khi read gate riêng được bật; upload/review/confirm browser vẫn disabled |
| F5/F6/F7/F12/F13 Hybrid | Explorer, phân bổ, so sánh, F12 scenario A/B và báo cáo dùng evidence offline đã ghim trong frontend; không gọi Hybrid HTTP solver |
| F12 What-if thật | Các factor/level giữ giao diện tham khảo; nút chạy luôn disabled khi chưa có solver contract được duyệt |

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

Hướng dẫn bàn giao demo research, setup macOS/Windows, phân loại dữ liệu và runbook: [Research Demo Handover](../../docs/research-demo-handover.md). Checkout mới không có snapshot DB integration hoặc domain seed; các số liệu Backend trong báo cáo nghiệm thu không mặc định xuất hiện sau clone.


## F14 M4 — đăng nhập Backend

[Giao thức và cấu hình M4](../../docs/api/f14-frontend-session-mvp-v1.md), [kết quả kiểm thử](../../docs/api/f14-m4-validation.md). Dùng tài khoản synthetic được bootstrap rõ ràng trên DB test riêng theo M2; không có mật khẩu mặc định. Frontend mặc định gọi `http://127.0.0.1:3000/api/v1`, Vite bind `127.0.0.1`, không proxy. Backend phải cho phép exact Origin của Vite và cookie profile loopback HTTP riêng. Nếu Backend chưa bật authentication, dùng nút xem trước Demo; đây không phải danh tính đã xác thực hoặc quyền ghi.

Chạy `npm test` sau khi cài dependency Frontend và Backend (contract tests hiện có dùng Backend `pg`). Không bật write flags để kiểm thử login; M5 EIR và M6 security E2E vẫn là các milestone riêng.
