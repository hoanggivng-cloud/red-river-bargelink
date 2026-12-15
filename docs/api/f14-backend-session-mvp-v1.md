# F14 M2 — Backend Session Authentication MVP

> Đây là baseline M2. [M3 Business Authorization](f14-business-rbac-mvp-v1.md) bổ sung guard trên business routes và chỉ cho phép explicit research opt-in ở profile HTTP loopback; không mở EIR/Catalog hoặc thay ma trận quyền.

Baseline triển khai: main `a0de9336802db738643c747df313f7e924662a2a`; đã fast-forward lên `a327fdd59f760f4060a66d7a07eb92b6ed5bba5c` (hai commit frontend, không overlap Backend). Main đã merge PR #71 với [D1–D9 IMPLEMENTER_DECIDED](../decisions/f14-mvp-implementer-decisions-v1.md). M2 thực thi [contract](f14-operator-session-auth-proposal-v1.md), không tự biến quyết định implementer thành owner/team approval. Đây là backend foundation, không F14 hoàn chỉnh hoặc production readiness.

## Phạm vi

- Additive 4 bảng auth_user, auth_session, auth_event, auth_login_throttle và 3 enum; không sửa EIR/business tables, actor cũ hoặc provenance.
- AuthRole[] với permission map đúng f14-mvp-rbac.v1; ADMIN không có wildcard/business write. Guard chỉ gắn auth routes, không middleware/global guard chặn public APIs.
- AUTH_ENABLED=false mặc định: auth routes 404, capability authentication=none. Bật trong profile riêng trả authentication=session, vẫn planCreate=false/eirBrowserMutations=false; các write flags bị từ chối khi auth M2 bật.
- Typed VerifiedActorContext chỉ lấy từ session server, chưa nối EIR và không sửa legacy audit actor.

## HTTP contract thực thi

| Endpoint dưới /api/v1/auth | Điều kiện | Kết quả |
|---|---|---|
| POST /login | Origin approved, JSON, X-F14-Client: browser-v1, username/password DTO | 200 + HttpOnly cookie; user/roles/permissions/csrfToken/expiry, không session bearer trong JSON |
| GET /session | Cookie session hợp lệ | Thông tin phiên/current-user, CSRF ổn định |
| GET /me | Read alias theo yêu cầu M2, cùng guard và response /session | 200 |
| GET /csrf | Read adapter theo yêu cầu M2, cookie hợp lệ | csrfToken của cùng phiên; không rotate theo tab |
| POST /logout | Session + CSRF + Origin + auth:session:logout | 204 sau revoke transaction; clear cookie cùng tên/Path |
| POST /users/:userId/revoke-sessions | Session ADMIN + auth:sessions:revoke + CSRF + Origin | 204, tăng authVersion và revoke mọi session target; 404 nếu target không tồn tại |

Hai read adapters /me và /csrf bổ sung theo yêu cầu triển khai M2 hiện tại; không thay protocol opaque session hoặc thêm /me nghiệp vụ. 400 malformed/unknown fields; generic 401 incorrect/unknown/disabled credentials; 401 expired/revoked session; 403 Origin/CSRF/permission; 429 + Retry-After; 503 dependency/DB lỗi. Auth filter chỉ trả mã lỗi an toàn, không validation target/ORM error/credential. Mọi auth response no-store.

## Bảo mật và concurrency

Argon2id m=65536 KiB/t=3/p=1, salt 16 byte, hash 32 byte. Queue tối đa 8, tối đa 2 hash/verify mỗi process; unknown/disabled dùng dummy hash đã warmup. Token random 32 byte base64url, DB lưu SHA-256. Idle 30 phút và absolute 8 giờ theo clock PostgreSQL. Failed Origin/CSRF/permission không refresh idle. Đổi user version/active hoặc revoke vô hiệu phiên ngay ở request tiếp theo.

Auth transactions dùng một PostgreSQL advisory transaction fence chung. Đây là bảo vệ liên process, không mutex RAM; hashing nằm ngoài transaction. Fence serialize scope auth nhỏ của MVP, không khóa business tables; throughput shared/public chưa được nghiệm thu. Login reserve cả ACCOUNT 5 attempts/15m và PEER 20 attempts/60s atomic trước hash, không reset vì success. Chỉ dùng socket peer, không Forwarded/X-Forwarded-For/request.ip. Proxy/NAT chia sẻ quota peer là giới hạn bảo thủ.

CSRF per-session: server HMAC key + UUID/nonce tạo token, DB lưu expected hash; GET đọc lại bằng key/nonce, không đảo hash. Token chỉ ở memory client, không cookie/token storage. Hai tab dùng cùng token; login mới rotate session/CSRF và revoke cookie trước, logout/revoke làm tab khác 401. CSRF và permission denials có AuthEvent ACCESS_DENIED; Origin/peer/disabled boundary từ chối trước khi làm việc với DB. AuthEvent USER_PROVISIONED bổ sung cho CLI synthetic creation, tách khỏi EirReviewAudit.

Login success/session creation, logout/revoke và event tương ứng cùng transaction. Insert event lỗi rollback, không false success. Action ghi recheck session/user/version/permission trong transaction, không dựa vào context cũ của guard.

## Cấu hình

Xem [.env.example](../../apps/backend/.env.example); không commit secret thật.

| Biến | Yêu cầu khi AUTH_ENABLED=true |
|---|---|
| DATABASE_URL | Explicit, không fallback; local profile chỉ loopback *_test DB; cổng demo 55434/55439 bị từ chối |
| AUTH_COOKIE_PROFILE | loopback_http hoặc https |
| AUTH_PUBLIC_ORIGIN | Exact Origin, phải nằm trong FRONTEND_ORIGINS dùng parser chung |
| AUTH_CSRF_KEY / AUTH_THROTTLE_KEY | Hai secret base64 canonical độc lập, mỗi key >=32 byte; không đưa vào VITE_* hoặc log |
| AUTH_CSRF_KEY_ID | 1–32 ký tự chữ/số/_/-; đổi keyId làm phiên cũ không hợp lệ |
| FRONTEND_ORIGINS | Exact allowlist; profile HTTP chỉ 127.0.0.1, cùng hostname với FE/API |
| NODE_ENV | loopback_http chỉ development/test; không auto downgrade production cookie |

HTTP dev: bl_session_dev, HttpOnly, SameSite=Strict, Path=/, no Domain, Secure=false chỉ ở profile này; Backend bind 127.0.0.1. HTTPS profile: __Host-bl_session, Secure/HttpOnly/Strict/Path=/, no Domain, same-origin FE/API qua TLS edge operator cấu hình; không tin proxy headers để suy secure/auth. Browser HTTPS/TLS deployment chưa được kiểm chứng bởi probe HTTP và không được triển khai tự động.

Catalog/EIR/local-demo/research-planning/worker/legacy optimizer mutation flags phải false, EIR_LOCAL_STORE_PATH rỗng trong profile M2. Read-only scenario capability vẫn độc lập. Các validation config cũ vẫn áp dụng, gồm yêu cầu optimizer HTTPS ở NODE_ENV=production; không gỡ để làm auth startup xanh.

## Bootstrap synthetic an toàn

Chỉ chạy sau migrations vào DB riêng loopback có tên kết thúc _test; CLI từ chối cổng 55434/55439 và môi trường production. Không tạo default admin, không seed tự động, không ghi đè username tồn tại.

1. Operator cấu hình DATABASE_URL và các key auth ở terminal/secret manager riêng (không truyền secret bằng argv hoặc commit .env).
2. Đặt AUTH_BOOTSTRAP_CONFIRM=CREATE_SYNTHETIC_AUTH_USER, AUTH_BOOTSTRAP_USERNAME, AUTH_BOOTSTRAP_DISPLAY_NAME, AUTH_BOOTSTRAP_ROLES explicit (ví dụ ADMIN cho tài khoản synthetic riêng).
3. Nhập AUTH_BOOTSTRAP_PASSWORD qua prompt ẩn hoặc secret manager; 12–128 Unicode code points, tối đa 1024 byte. Không dùng mật khẩu demo frontend.
4. Trong apps/backend chạy npm run auth:bootstrap; output chỉ userId/status, không password/hash/role secret. CLI chỉ create; trùng user fail, không reset âm thầm. Xóa biến password khỏi terminal sau khi chạy.

CLI role/password/reset management UI chưa có; không dùng tài khoản synthetic này cho môi trường thật. AuthUser không hard-delete; disable/revoke/version policy phải được giữ khi thêm management flow sau này.

## Migration và rollback

Migration 20261215000000_f14_session_auth chỉ tạo auth models, indexes, FK và constraints normalized username/role array/hash/expiry/version. Bản cũ deploy với AUTH_ENABLED=false vẫn đọc business tables sau additive migration.

Rollback khuyến nghị: tắt AUTH_ENABLED, quay lại binary cũ và giữ bảng auth để bảo toàn security trace. Không sửa migration cũ hoặc tự drop bảng trên DB demo/production. Nếu cần hủy dữ liệu test: dừng riêng instance test rồi bỏ DB/container dùng một lần theo runbook của owner. Down DDL chỉ được xem xét sau backup và kiểm không có phụ thuộc M3/M5; thứ tự auth_event → auth_session → auth_login_throttle → auth_user rồi enum, không đụng business/EIR. Không có script down tự chạy.

Retentions theo decision record vẫn là trách nhiệm operator: auth event/session quá hạn 30 ngày, throttle hết hạn tối đa 24 giờ; không có cleanup job tự động trong M2. Shared deployment chưa được mở và cần tooling/retention review trước khi dùng thật.

## Tests và giới hạn

Required integration: đặt F14_AUTH_TEST_DATABASE_URL chỉ tới disposable loopback *_test DB, F14_AUTH_TEST_REQUIRED=1; npm test -- --runTestsByPath src/auth/auth.integration.spec.ts. CI planning-durable-postgres chạy bắt buộc suite này sau complete migration chain. Nếu thiếu URL khi required=1 thì test fail, không skip im lặng.

Unit/full Jest và integration dùng gate riêng; không cộng các lượt chạy thành một số test duy nhất. Migrations fresh/upgrade được kiểm trên container tạm, không DB demo. Probe Chrome HTTP dùng static synthetic client ngoài frontend business source; không phải nghiệm thu M4 hoặc HTTPS deployment.

Dependency pins argon2 0.45.3/cookie 2.0.2; targeted TS type resolution và Jest ESM transform cho cookie ở cả unit và standalone E2E runner giữ actual library, không mock hoặc bỏ assertion. cross-spawn override 7.1.1 sửa Windows command-injection critical vốn có trong main, cũng nằm trong auth dependency graph ([advisory](https://github.com/advisories/GHSA-w3gc-668g-rf8f)). Những advisory nền còn lại phải được báo thật; không coi audit có findings là PASS hoặc dùng npm audit fix --force.

M3: resource authorization/business endpoint integration vẫn chưa thực hiện. M4: real frontend login/session/capability intersection và checklist riêng. M5: EIR uploader/verified actor transaction và self-review policy vẫn chưa thực hiện; mọi actor legacy giữ nguyên. OCR readiness/L3 độc lập auth.
