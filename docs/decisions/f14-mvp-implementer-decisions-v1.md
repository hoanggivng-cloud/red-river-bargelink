# F14 MVP — Implementer Decision Record v1

> **Ghi chú 16/12/2026 (BA 0.6):** tài liệu này là hồ sơ lịch sử của code `f14-mvp-rbac.v2`. OCR_UPLOADER, EIR_REVIEWER, CATALOG_EDITOR, SHIPMENT_EDITOR là role kỹ thuật cũ, ánh xạ sang PLANNER, PLANNER (người confirm khác người upload), ADMIN, PLANNER theo [bảng ánh xạ BA mục 6.14](../ba/BA-TV4.md). Phân quyền nghiệp vụ chốt 3 role ADMIN/PLANNER/VIEWER; hợp nhất code là IMPLEMENTATION_PENDING. Nội dung bên dưới giữ nguyên.
>
> **D10** được thay thế bởi quyết định 3 role của TV1 ngày 16/12/2026 (OQ-17 OWNER_APPROVED); dòng D10 bên dưới giữ làm lịch sử.

Ngày quyết định: **15/12/2026**, múi giờ **Asia/Ho_Chi_Minh**.
Tác giả quyết định/người chịu trách nhiệm triển khai: **ntruonghuynh** (Git identity và GitHub account thao tác đã xác minh).
Trạng thái: **IMPLEMENTER_DECIDED — D1–D9**, không phải `OWNER_APPROVED` hoặc phê duyệt toàn nhóm.

## Thẩm quyền và bằng chứng

Người dùng đã chỉ thị trực tiếp trong phiên làm việc 15/12/2026: người triển khai chịu trách nhiệm quyết định kỹ thuật MVP do tiến độ, áp dụng D1–D9, dùng `IMPLEMENTER_DECIDED` khi chưa có bằng chứng owner approval. Chỉ thị trong phiên là nguồn thẩm quyền cho record này; không tạo meeting minutes, reviewer identity hoặc approval URL giả. GitHub không phải nơi đã ghi sẵn chỉ thị đó.

- Main được đối chiếu: `10096208afb26d35b14f1b43f9402e007164233d`, chứa #72 và #74.
- Head PR #71 trước record này: `0b23d60d614a643728fb93ce527b62371798d1ab`; PR còn mở, mergeable. PR #71 chưa nằm trong main.
- PR #71 tại thời điểm kiểm tra có 0 review/comment và không có approval của owner/nhóm được xác minh. `OWNER_APPROVED`: **0/9**. Ngày owner/team approval: **chưa có**.
- Main API báo `protected=false`; protection endpoint 404. Rulesets/effective-rules trả 403 với thông báo giới hạn gói private repository; account có push, không có admin. Không suy từ đó rằng được bỏ quy tắc nhóm ≥1 reviewer khác tác giả. Không đổi rules hoặc merge tự động.
- Các yêu cầu approval nhóm trong bản proposal trước đây được thay bằng thẩm quyền implementer cụ thể cho MVP kỹ thuật này; không hồi tố rằng nhóm đã duyệt. Các approval dữ liệu/vận hành, triển khai dùng chung và quyền kinh doanh vẫn chưa được cấp bởi record này.

## D1–D9 đã quyết định

Mỗi hàng cùng author/date ở đầu record. Cột reviewer/owner là người cần review hoặc phối hợp, **không** phải người đã approve.

| D | Quyết định MVP cuối cùng | Trạng thái | Reviewer/owner liên quan | Evidence |
|---|---|---|---|---|
| D1 | Server-side opaque sessions trong PostgreSQL; không OIDC/JWT/browser bearer token cho MVP; AUTH_ENABLED=false mặc định | IMPLEMENTER_DECIDED | TV5; TV4 về phạm vi BA | Chỉ thị người dùng 15/12/2026 + record này |
| D2 | Permission-based RBAC với ADMIN, PLANNER, OCR_UPLOADER, EIR_REVIEWER, VIEWER; upload/review tách quyền; kiểm ở Backend theo action/resource | IMPLEMENTER_DECIDED | TV5/TV6; TV4/TV2 review quyền kinh doanh | Như trên |
| D3 | Additive models AuthUser/AuthSession/AuthEvent/AuthLoginThrottle và enum AuthRole; roles lưu trên user, permission map cố định/versioned trong code; không sửa legacy EIR identity | IMPLEMENTER_DECIDED | TV5 | Như trên |
| D4 | Argon2id; idle 30 phút, absolute 8 giờ; throttling PostgreSQL; logout/revoke/disabled/password-or-role change làm mất hiệu lực phiên | IMPLEMENTER_DECIDED | TV5 | Như trên; tham số cụ thể trong contract |
| D5 | HTTPS __Host- cookie Secure/HttpOnly/SameSite=Strict/Path=/, không Domain; HTTP loopback dev dùng cookie khác; synchronizer CSRF per-session, exact Origin, không trust proxy headers | IMPLEMENTER_DECIDED | TV5/TV6/Infra | Như trên; protocol CSRF/multi-tab trong contract |
| D6 | Ghim argon2 0.45.3, cookie 2.0.2; crypto dùng node:crypto, validation dùng Nest/class-validator hiện có; không thêm JWT/OIDC/Passport/CSRF middleware khác | IMPLEMENTER_DECIDED | TV5 | Registry metadata + npm audit/OSV ngày 15/12/2026, mục dependency bên dưới |
| D7 | MVP synthetic-only, không tự nâng data verification do login; không production-data enablement; auth log tối thiểu, không sửa/xóa legacy evidence theo record này | IMPLEMENTER_DECIDED | TV2/TV4/TV5 review privacy/provenance | Chỉ thị người dùng + contract retention phạm vi MVP |
| D8 | Verified actor chỉ lấy từ session server; review và audit cùng transaction; không tin actor từ browser, không backfill legacy; đưa vào M5, không mở EIR ở M2 | IMPLEMENTER_DECIDED | TV5/TV4 | Như trên; giữ baseline #72 |
| D9 | Auth readiness độc lập OCR; L1 health/capability không chứng minh engine; giữ INSTALL_OCR=false mặc định, không thêm readiness endpoint hoặc đổi Compose trong M2 | IMPLEMENTER_DECIDED | TV3/TV5/Infra cho thay đổi OCR sau này | Như trên; giữ source hiện tại, L3 thực cần test riêng |

## Sửa đổi sau MVP

| Ngày | D | Thay đổi | Trạng thái |
|---|---|---|---|
| 16/12/2026 | D4 | Throttle ACCOUNT chỉ giữ lượt của lần đăng nhập thất bại: lượt reserve của request đã xác minh mật khẩu được hoàn trong transaction tạo session. Không reset lần sai trước đó; bucket PEER 20/60 s vẫn tính cả thành công; reserve atomic trước hash giữ nguyên. Nguyên nhân: nghiệm thu M6 xác nhận 5 lần đăng nhập hợp lệ/15 phút khóa tài khoản demo. | IMPLEMENTER_DECIDED |
| 16/12/2026 | D10 (mới; đã thay thế bởi quyết định 3 role 16/12/2026) | Ghi F1/F2 synthetic có xác thực: thêm hai vai trò chuyên biệt `CATALOG_EDITOR` (catalog:write) và `SHIPMENT_EDITOR` (shipment:write, shipment:import); ADMIN/PLANNER/VIEWER không đổi, không wildcard. Permission map `f14-mvp-rbac.v2`. `CATALOG_WRITES_ENABLED` chỉ hợp lệ cùng auth ở `loopback_http` + development/test. Mỗi ghi chạy trong một transaction Serializable gồm kiểm lại session/quyền, thao tác nghiệp vụ và một dòng `business_write_audit` (append-only với UPDATE). 671 lô nghiên cứu (theo `research_scenario.uuidBindings`) và địa điểm TV2/nghiên cứu không sửa/xóa được qua API. Không đổi dữ liệu có sẵn, không backfill. Chi tiết: `docs/api/f14-business-rbac-mvp-v1.md` mục D10. | IMPLEMENTER_DECIDED |

## Dependency và advisory snapshot

Phiên bản được resolve từ registry ngày 15/12/2026, không dùng caret/tilde. M2 phải commit lockfile với transitive versions/integrity; không chạy audit fix hoặc nâng package âm thầm. Hiện chưa sửa package.json/package-lock.json ứng dụng.

| Package | Pin | Engine metadata | Bằng chứng snapshot |
|---|---|---|---|
| argon2 | 0.45.3 | Node >=16.17.0; Node 24 đáp ứng | Published 12/12/2026; không deprecated; npm audit cây dependency spike: 0 advisory; OSV exact version: 0 kết quả |
| cookie | 2.0.2 | Node >=22; Node 24 đáp ứng | Published 05/11/2026; không deprecated; npm audit cây dependency spike: 0 advisory; OSV exact version: 0 kết quả |

Probe cục bộ dùng Node 24.21.0/macOS arm64: Argon2id hash/verify đúng và sai mật khẩu, cookie stringify/parse của hai profile đạt; không phải kiểm browser hoặc tích hợp NestJS. SHA-256 lockfile của spike: `3855c8cb5be3f033457f8857630c08d4447a5a84b3223bbb6e0c4983a094a403` (chưa phải app lockfile).

Đây là snapshot advisory, không là bảo đảm package không có lỗ hổng chưa công bố hoặc toàn bộ ứng dụng an toàn. Cần audit lại lockfile thực tế sau khi tích hợp M2, test Linux CI và Windows/macOS phù hợp. Package lựa chọn có repository upstream và bản phát hành gần đây; probe native Argon2/cookie cục bộ không thay kiểm thử app/DB/browser.

Nguồn: [argon2 registry version](https://registry.npmjs.org/argon2/0.45.3), [cookie registry version](https://registry.npmjs.org/cookie/2.0.2), [node-argon2](https://github.com/ranisalt/node-argon2), [jshttp/cookie](https://github.com/jshttp/cookie), [OSV query API](https://google.github.io/osv.dev/api/#tag/v1/POST/v1/query).

## Baseline và gate triển khai

Hợp đồng kỹ thuật cụ thể nằm trong [F14 MVP contract](../api/f14-operator-session-auth-proposal-v1.md); OCR trong [readiness](../api/ocr-runtime-readiness-v1.md). Record này chốt quyết định implementer, không khẳng định auth đã được triển khai hoặc các test auth đã PASS.

Theo yêu cầu hiện tại, chỉ tạo `feature/f14-backend-session-mvp` từ latest main **sau khi baseline record/contract đã nằm trong main qua quy trình review/merge được phép**. Không tạo implementation branch từ proposal chưa merge để bỏ qua gate. Không merge PR #71 tự động. Independent reviewer vẫn chưa có; maintainer phải xử lý review/merge theo quy tắc nhóm và mọi protection thực tế lúc đó.

M2 chỉ thêm auth schema, hashing, login/logout, current-user/session validation/revocation, cookie/CSRF và permission guards/tests; không sửa frontend business workflow hoặc gắn quyền vào catalog/shipment/EIR/research writes. Không bật feature flag, seed tài khoản mặc định hoặc migrate/import vào database đang chạy. Mọi write test/migration sau này chỉ dùng disposable DB.
