# Backend — TV5

NestJS là API chính của Red River BargeLink: quản lý dữ liệu, gọi Python nội bộ, đối soát kết quả và lưu theo workflow đã triển khai. Frontend không gọi Python trực tiếp; optimizer/OCR không truy cập DB.

## Hiện có và giới hạn

- CRUD điểm nút, tuyến, biểu phí, lô hàng; import Excel; API đọc kế hoạch/phân bổ.
- Luồng [lập kế hoạch nghiên cứu có lưu](../../docs/research-planning-flow.md): nhập Hybrid vào DB riêng, chọn lô, gọi solver thật, kiểm kết quả và lưu snapshot/phân bổ. Cần gate development/test riêng; không phải phê duyệt vận hành.
- Danh mục nguồn và tuyến nghiên cứu TV2 được lưu riêng, không tự kích hoạt thành dữ liệu vận hành.
- Client F4/F5 v1/v2 và endpoint `optimizer-research` cho demo local. F4 dùng fixture; F5 chỉ nhận BASE đã ghim; không tạo/lưu kế hoạch.
- Workflow EIR local: upload → extract → persist pending → validate → confirm/reject, có guard và audit. Token operator không gửi sang browser.
- Chưa có `POST /api/v1/plans` cho workflow vận hành hoặc endpoint F7/what-if hoàn chỉnh. Code có mặt không đồng nghĩa đã nghiệm thu.

F4 trả kết quả tính theo bộ phí cụ thể; F5 không nhận ngưỡng hòa vốn làm điều kiện mở chuyến. Không thêm validation «đủ 20 container» hoặc tự điền tải tối thiểu; giữ đúng typed contracts hiện có. [Quy tắc và công thức BA](../../docs/ba/BA-TV4.md#economic-model).

## Chạy local

Từ repo root, khởi động DB bằng `docker compose up -d db`. Sau đó chạy trong `apps/backend` bằng Node theo `.nvmrc`:

```powershell
if (!(Test-Path .env)) { Copy-Item .env.example .env }
npm ci
npx prisma migrate deploy
npm run start:dev
```

Kiểm tra `DATABASE_URL` trong `.env` trỏ đúng DB phát triển. `migrate deploy` áp dụng migration đã có; không tạo domain model mới. Swagger: `http://localhost:3000/api/docs`; health: `/api/v1/health`.

```powershell
npm run lint
npm run typecheck
npm test
npm run build
```

Một số test cần service/DB và cờ opt-in; xem tiền điều kiện từng suite. Không coi test bị skip là PASS.

## Tài liệu tích hợp

- [Demo optimizer local](../../docs/optimizer-research-demo.md): cách bật hai phía, giới hạn loopback và BASE.
- [F4 client](../../docs/api/tv5-f4-break-even-api-v1.md), [F5 v1](../../docs/api/f5-http-integration-contract-v1.md), [F5 v2](../../docs/api/tv5-f5-v2-internal-adapter-v1.md).
- [EIR workflow local](../../docs/api/tv5-eir-workflow-api-v1.md), [Excel import](../../docs/api/excel-import-v1.md).
- [BA](../../docs/ba/BA-TV4.md), [dữ liệu nghiên cứu](../../docs/data/README.md).

Các tài liệu client ghi phạm vi lúc chúng được tạo; hiện đã có controller demo riêng. API nghiên cứu không thay API lập kế hoạch vận hành hoặc phê duyệt dữ liệu.

## F14 M2 (opt-in, backend only)

[Session API, isolated bootstrap, migration rollback and security limits](../../docs/api/f14-backend-session-mvp-v1.md). `AUTH_ENABLED=false` remains the default; this foundation does not enable F1–F13 writes or frontend login. [Validation snapshot](../../docs/api/f14-m2-validation.md) and [M4 browser checklist](../../docs/uat/f14-m4-browser-checklist.md).
