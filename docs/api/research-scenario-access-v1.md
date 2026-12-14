# Quyền đọc scenarios và ghi kế hoạch nghiên cứu

Ngày: 15/12/2026. Baseline: `454e073a21f42d9d7cc09a996c3969aadba274d7`.
Đây là boundary cho nghiên cứu local, không phải authentication/RBAC F14 hoặc phê duyệt vận hành.

## Hai opt-in độc lập

| Cấu hình | GET nghiên cứu | POST nghiên cứu |
|---|---|---|
| Cả hai false (mặc định) | 403 | 403 |
| `RESEARCH_SCENARIO_READ_ENABLED=true`, write false | Cho phép peer loopback trực tiếp | 403 |
| Read false, `RESEARCH_PLANNING_ENABLED=true` | 403 | Chỉ cho phép peer loopback + Origin loopback trong allowlist |
| Cả hai true | Đọc local | POST theo guard riêng |

Chỉ `NODE_ENV=development/test` được bật các cờ. Startup từ chối opt-in trong production hoặc khi thiếu environment phù hợp. Bootstrap bind `127.0.0.1` khi một trong hai cờ bật. Không bật write để mở danh sách.

`GET /api/v1/capabilities` thêm `researchScenarioRead` và `researchPlanningWrite`; `authentication=none`, `planCreate=false` giữ nguyên. Capabilities mô tả cấu hình máy chủ, không thay thế guard hay xác thực actor.

## Endpoint hiện có, không thêm endpoint trùng

- `GET /api/v1/research-planning/scenarios`: giữ response là array, sắp ID tăng dần; không thêm pagination/filter mới. Array rỗng vẫn hợp lệ. Mỗi phần tử đã chứa shipments/trips; Frontend không cần endpoint scenario-detail riêng.
- Thêm metadata additive: `demandTier`, `seed`, `admission={status,reason,policyVersion}`.
- Admission nguồn lấy từ registry đã ghim của `gross-candidates.v1`: 19 ADMITTED / 11 REJECTED. Không nâng hạng theo giả định mới. Metadata này tách khỏi availability của TLC experimental/gross-allocation, vốn giữ hành vi hiện có.
- `GET .../breakeven/options` và `GET .../plans/:id/cost-comparison` dùng quyền đọc. Comparison phải có input synthetic.
- `POST .../plans`, `POST .../breakeven`, `POST .../total-cost`, `POST .../total-cost/options` đều giữ opt-in POST và dùng `ResearchPlanningWriteGuard`. Kể cả POST chỉ tính toán cũng không được mở bởi quyền GET.

## Provenance và tính toàn vẹn của GET

Danh sách chỉ đọc package Hybrid đã ghim. Backend đối chiếu manifest, full source snapshot, UUID bindings duy nhất, các trường lô/chuyến DB với nguồn immutable và nhãn synthetic. Package khác không được trả. Thiếu/sửa lô, chuyến, snapshot hoặc binding trả 409; không âm thầm bỏ dòng hoặc gắn lại nhãn synthetic cho dữ liệu real.

Đọc không reserve plan, không chạy solver, không ghi bảng hay cập nhật timestamp. Source admission REJECTED vẫn có input để xem; không có kết quả solver được tạo ra. Không sửa Prisma schema, import dataset, mục tiêu MILP hay thuật toán admission.

## Guard ghi và Origin

Guard chạy trước DTO/controller/service:

1. Cờ POST true và development/test.
2. Peer thực từ `request.socket.remoteAddress` phải là loopback; không dùng `request.ip`, `Forwarded`, `X-Forwarded-For` hoặc header Host làm authorization.
3. Origin phải có mặt, khác `null`, khớp đúng `FRONTEND_ORIGINS` đã parse và có hostname loopback. Dùng cùng helper Origin với local-demo EIR; không có parser/allowlist riêng.

Origin LAN dù nằm trong CORS allowlist vẫn không cấp quyền POST. CORS và Origin không xác thực người vận hành: một process local vẫn có thể tự khai header. Vì vậy chỉ dùng trong môi trường local đã được cho phép; triển khai shared/non-loopback cần contract authentication/authorization được duyệt qua F14. Không tự đổi trạng thái D1–D9 hoặc actor verification.

## F5 Frontend

Chỉ gọi scenario GET khi capability đọc là true; loading/error/missing capability fail closed. Dropdown nhóm LOW/MEDIUM/HIGH, hiển thị admission nguồn và đúng tập lô của một scenario. Tổng 671 lô là tổng qua 30 kịch bản thay thế nhau, không phải một tuần.

Quyền đọc không mở nút tạo/lưu. Submit handler cũng kiểm quyền, kể cả khi gọi form bằng JavaScript. Source REJECTED không chạy legacy; lựa chọn TLC opt-in hiện có vẫn do server kiểm admission riêng. Không tạo kết quả Mock/offline để thay API 403/404. Empty/error có trạng thái và retry riêng.

Chọn lại nút Backend khi đã ở Backend giữ capability hiện tại, thay vì mắc kẹt ở loading mà không có fetch mới.

## Triển khai an toàn sau review

Không áp dụng tự động vào stack 3312/5188/55439 hoặc demo nghiệm thu 3000/5173/55434.

1. Dùng clone riêng đã review và DB nghiên cứu đã import, ưu tiên tài khoản SELECT-only cho profile đọc.
2. Khởi chạy NestJS **trực tiếp trên host loopback**, với DATABASE_URL explicit trỏ DB nghiên cứu; không dùng fallback URL.
3. Đặt read true, write false; giữ catalog/EIR mutation flags và planning worker false. Cấu hình `FRONTEND_ORIGINS` đúng frontend riêng; `RESEARCH_DATA_ROOT` trỏ cây dữ liệu đã ghim.
4. Build frontend trỏ API mới. Kiểm capabilities true/false, GET 30/671, các POST 403 và DB không đổi trước khi chuyển người xem.

Ví dụ các giá trị không chứa credentials:

```dotenv
NODE_ENV=development
PORT=3313
FRONTEND_ORIGINS=http://127.0.0.1:5189
RESEARCH_SCENARIO_READ_ENABLED=true
RESEARCH_PLANNING_ENABLED=false
CATALOG_WRITES_ENABLED=false
EIR_UPLOAD_ENABLED=false
EIR_REVIEW_MUTATIONS_ENABLED=false
EIR_LOCAL_DEMO_ENABLED=false
PLANNING_WORKER_ENABLED=false
```

Docker NAT/reverse proxy thường tạo peer non-loopback. Profile này cố ý từ chối, kể cả host port được publish loopback. Không mở CIDR hoặc tin proxy headers để làm nó hoạt động; dùng direct-host local profile, hoặc đợi thiết kế xác thực/proxy được phê duyệt. Không sửa profile đang chạy chỉ để vượt guard.

## Kiểm chứng đã chạy

- Backend lint/typecheck/build; Jest: 588 PASS, 67 gated SKIP, 0 FAIL.
- Frontend lint/typecheck/build; full suite: 175 PASS, 14 gated SKIP, 0 FAIL. Opt-in research-access suite với Chrome: 6/6 PASS.
- PostgreSQL riêng: migrate/import 30 scenarios / 671 bindings. GET bằng role SELECT-only; fingerprint toàn bộ bảng không đổi. Nhãn real/manifest sai trả 409; package ngoài phạm vi không lộ qua GET.
- 24 POST probes bị từ chối với Origin thiếu/null/không được duyệt trên các route; write-disabled + Origin đúng cũng 403.
- Existing PostgreSQL planning/idempotency suites: 42/42 PASS trên DB test thứ hai.
- Existing F4/F5 real HTTP regression: 3/3 PASS, có approved Origin explicit trong Node test client; replay cùng plan ID, changed fingerprint 409, subset/infeasible không bị đổi ngữ nghĩa.
- Chrome: 30 scenarios × 390/1440px, nút ghi disabled và forced-submit không tạo request; F2 search/pagination vẫn đúng. Error-state probes tách biệt khỏi kết quả API thật.
- Sáu browser error-state probes: thiếu capability, read disabled, capability 404, scenario 403, scenario 404, danh sách rỗng đều PASS. Không có JavaScript exception hoặc write request.

Opt-in Chrome regression (chỉ candidate read-only đang chạy tại URL loopback):

```sh
BARGELINK_RESEARCH_READ_BROWSER_URL=http://127.0.0.1:5189 BARGELINK_RESEARCH_READ_CDP_URL=http://127.0.0.1:19226 node --test tests/research-access.test.mjs
```

Node live tests phải khai báo `BARGELINK_RESEARCH_PLANNING_LIVE_ORIGIN` khớp allowlist. Browser tự gửi Origin; không đưa token/dev secret vào Frontend.
