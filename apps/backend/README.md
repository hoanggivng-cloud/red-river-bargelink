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

### Explicit local research database login

The default HTTP profile still accepts only loopback `*_test` databases. A named
local research database can additionally be enabled after the operator approves
the target and account creation. Set both of these explicitly in the local,
untracked `.env`:

```dotenv
AUTH_LOCAL_RESEARCH_DATABASE=bargelink_tv2_live_research_YYYYMMDD
AUTH_LOCAL_RESEARCH_CONFIRM=ENABLE_LOCAL_RESEARCH_AUTH
```

The actual database name must match exactly, use the research naming pattern,
an explicit port and `127.0.0.1`. This exception requires `NODE_ENV=development`;
it rejects LAN hosts, production and database URL query/hash overrides. Keep
`AUTH_COOKIE_PROFILE=loopback_http`, use an IPv4 loopback frontend Origin, and
generate the two independent auth keys locally. Restart from a new terminal so
stale shell variables do not override `.env`. For the explicitly configured local
research login, use `npm run start:local-research`. This command validates the
approved local target and gives `.env` precedence over stale terminal variables
such as `AUTH_ENABLED=false`. It runs Nest interactively; stop with Ctrl+C before
`npm ci`. Use `npm run start:local-research -- --check` to validate without starting
the server. Normal start commands keep their existing environment precedence.

`npm run auth:bootstrap` accepts this same confirmed target and still requires
explicit synthetic-account confirmation, username, password and roles. It never
overwrites an existing account or grants ADMIN by default. Passwords and auth
keys must not be committed or printed. Session, CSRF, Origin, feature gates and
the current role and permission map are unchanged; login does not grant business
permissions. This mode is for local research, not public/production deployment.

### Saved ALL_ROAD comparison for local research

After backing up the approved local research DB, apply the additive migration
with `npx prisma migrate deploy`. Set `ALL_ROAD_COMPARISON_LOCAL_ENABLED=true`
in the local Backend `.env` and restart with `npm run start:local-research`.
This switch requires the exact authenticated loopback development DB described
above; the separate `ALL_ROAD_COMPARISON_TEST_ENABLED` switch still requires a
loopback `*_test` DB. Both switches default to false.

F5 now attempts to compute and persist ALL_ROAD after saving a research plan.
A comparison failure leaves the MILP plan intact and F7 offers a retry.
Existing plans can be backfilled through authenticated, CSRF-protected
`POST /api/v1/research-planning/plans/:id/all-road`; repeated calls reuse the
immutable result. `GET` at the same URL only reads. F7 shows per-lot road costs,
portfolio totals, savings and transport CO₂e from the saved snapshot.
LEGACY comparisons retain the original cost scope; TLC comparisons retain
their separate ledger and assumptions. This rollout does not convert legacy
prices into full TLC or change the optimizer objective.
