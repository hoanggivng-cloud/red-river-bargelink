# F14 — MVP backend sessions và permission RBAC v1

> **Ghi chú 16/12/2026 (BA 0.6):** tài liệu này là hồ sơ lịch sử của code `f14-mvp-rbac.v2`. OCR_UPLOADER, EIR_REVIEWER, CATALOG_EDITOR, SHIPMENT_EDITOR là role kỹ thuật cũ, ánh xạ sang PLANNER, PLANNER (người confirm khác người upload), ADMIN, PLANNER theo [bảng ánh xạ BA mục 6.14](../ba/BA-TV4.md). Phân quyền nghiệp vụ chốt 3 role ADMIN/PLANNER/VIEWER; hợp nhất code là IMPLEMENTATION_PENDING. Nội dung bên dưới giữ nguyên.

Trạng thái quyết định: **IMPLEMENTER_DECIDED D1–D9**, ngày **15/12/2026** (Asia/Ho_Chi_Minh), author **ntruonghuynh**. Đây là hợp đồng kỹ thuật MVP do implementer chịu trách nhiệm theo chỉ thị người dùng, **không phải OWNER_APPROVED/team-wide approval**, chưa phải code hoặc nghiệm thu vận hành.

[Decision record D1–D9 và thẩm quyền](../decisions/f14-mvp-implementer-decisions-v1.md) thay trạng thái PENDING_APPROVAL lịch sử của proposal bằng IMPLEMENTER_DECIDED, không hồi tố approval. Main đối chiếu `10096208afb26d35b14f1b43f9402e007164233d`. Gate M2: record/contract phải được đưa vào main qua review/merge được phép trước khi tạo nhánh implementation; lần cập nhật này không tự merge hoặc triển khai.

Mọi endpoint/model/flag F14 dưới đây là hợp đồng **chưa triển khai**. Không đưa dev token, mật khẩu, session bearer hoặc CSRF vào localStorage/sessionStorage, biến VITE_* hoặc bundle. Demo login hiện tại không được nâng thành tài khoản thật.

## 1. Hiện trạng (đã kiểm source ngày 15/12/2026)

Main đã chứa [PR #72](https://github.com/hoanggivng-cloud/red-river-bargelink/pull/72) qua merge `454e073a21f42d9d7cc09a996c3969aadba274d7` và [PR #74](https://github.com/hoanggivng-cloud/red-river-bargelink/pull/74) qua merge `10096208afb26d35b14f1b43f9402e007164233d`. Đây là bằng chứng chức năng đã tích hợp, **không phải** approval cho D1–D9.

- Backend chưa có module auth, bảng user/session/role, cookie phiên, RBAC hoặc CSRF phiên. [CORS hiện tại](../../apps/backend/src/setup.ts) dùng danh sách `FRONTEND_ORIGINS`, parser giữ fallback `FRONTEND_ORIGIN`; chưa bật `credentials`. Origin, flag và peer loopback không xác minh danh tính.
- [Đăng nhập Demo](../../apps/frontend/src/context/authSession.ts) vẫn là `demo_preview`, lưu thông tin giao diện trong storage, không cấp quyền API. Tài khoản Demo viết trong source không phải tài khoản Backend.
- Route dev-token `/api/v1/eirs/extract` và `/api/v1/eirs/workflow*` vẫn chỉ cho công cụ tin cậy ở development/test, peer loopback, token do người vận hành giữ; tuyệt đối không đưa token vào browser.
- #72 thêm đường browser riêng `/api/v1/eirs/local-demo/*`: capability `eirLocalDemo`, development/test, peer loopback trực tiếp; mọi POST cần Origin loopback khớp allowlist. Không cần dev-token, nhưng chỉ là demo synthetic, không phải operator authentication. Thiếu/null/foreign Origin bị từ chối; không tin proxy header. `eirBrowserMutations=false` chỉ nói luồng vận hành có danh tính chưa tồn tại, không có nghĩa local-demo không thể upload. [Hợp đồng local-demo](eir-local-demo-safety-v1.md) là baseline phải bảo toàn.
- Local-demo bắt buộc `EIR_LOCAL_STORE_PATH` tuyệt đối, JSON trong thư mục riêng `eir-local-demo`; không fallback PostgreSQL. Store kiểm schema/quan hệ, từ chối symlink/path không an toàn, có ownership liên tiến trình; process thứ hai fail closed. Crash có thể để lock cần phục hồi thủ công, không tự xóa stale lock; không tuyên bố độ bền khi mất điện. Không dùng store này cho F14 có danh tính.
- Confirm/reject local-demo bắt buộc `sourceAttemptNumber`, `expectedRevision`, `expectedSnapshotHash` đúng snapshot đã hiển thị. Wrapper ánh xạ `sourceAttemptNumber` sang `expectedAttemptNumber` của lifecycle; thiếu/sai cấu trúc trả 400, stale/terminal trả 409, không tồn tại trả 404. Không thay giá trị thiếu bằng snapshot mới nhất.
- `EirReviewAudit` chỉ ghi confirm/reject thành công. Upload/OCR/validate không phải full lifecycle audit; OCR attempt lưu riêng. PostgreSQL khóa document, kiểm snapshot/revision, đổi status và chèn event trong một transaction Serializable; unique `(eirId, revision)`, rollback khi insert lỗi. Actor hiện luôn `NULL / unverified / local_demo`, không có FK user và chưa có uploader identity. F3 hiển thị thời gian UTC+7, kết quả, revision, OCR attempt, trạng thái/nguồn actor và lý do từ chối; F10 là thống kê, không phải audit timeline.
- #74 tách `researchScenarioRead` (`RESEARCH_SCENARIO_READ_ENABLED`) và `researchPlanningWrite` (`RESEARCH_PLANNING_ENABLED`), đều mặc định false, chỉ development/test/direct-loopback. GET scenarios chỉ trả dữ liệu synthetic khớp package/manifest/bindings; giữ admission gốc. POST plans/breakeven/total-cost/options còn cần write flag và approved loopback Origin. Cả POST tính toán cũng chịu guard này, không có nghĩa mọi POST đều ghi DB. Xem [research-scenario-access-v1.md](research-scenario-access-v1.md).
- `/api/v1/plans` hiện chỉ có GET; `/api/v1/research-planning/plans` là POST riêng tạo/lưu kế hoạch nghiên cứu với idempotency, không phải quyền lập kế hoạch vận hành. F5 chỉ duyệt khi read capability true; submit bị khóa khi write capability false. 30 scenarios/671 binding là dữ liệu nhiều kịch bản, không phải một tuần nhu cầu.
- `CatalogWriteGuard` chặn POST/PATCH/DELETE danh mục/lô và import không-dryRun mặc định; chỉ opt-in development/test/direct peer loopback. Guard này chưa có session/RBAC/CSRF hoặc Origin check; không xem đây là authorization phù hợp cho shared deployment. Excel `dryRun` vẫn kiểm dữ liệu và không ghi DB. TV2 PENDING/logisticsReady=false không được đăng nhập biến thành đã duyệt.
- [Capabilities](../../apps/backend/src/capabilities/capabilities.controller.ts) vẫn trả `authentication: "none"`, `planCreate: false`, `allocationLocks: false`, `eirBrowserMutations: false`; các local/research capability chỉ là flag máy chủ, không phải quyền người dùng hay engine readiness. F3 dùng capability `eirLocalDemo`, fail closed khi thiếu/loading/error; F10 local-demo giữ `SYNTHETIC`, không nâng thành VERIFIED.
- BA vẫn ghi F14 Optional và `FR-F14-01`/`OQ-17`/`TC022` pending/chưa nghiệm thu. Không có mapping vai trò A1–A4 được duyệt. Chưa có approval mới trong PR #71 review/comment, `AGENTS.md` hoặc BA được kiểm tra.


## 2. D1: Phiên opaque do Backend quản lý

- PostgreSQL là nguồn thẩm quyền; cookie chứa token ngẫu nhiên 32 byte (base64url canonical), server chỉ lưu SHA-256 token. Session UUID nội bộ không là bearer. Không OIDC/JWT hoặc token qua JavaScript cho MVP.
- `AUTH_ENABLED=false` mặc định. Khi false, route F14 không đăng ký/mở (404), capabilities vẫn `authentication=none`; các contract/flag cũ không đổi.
- Startup khi AUTH_ENABLED=true bắt buộc DATABASE_URL explicit (không dùng URL fallback), AUTH_CSRF_KEY và AUTH_THROTTLE_KEY base64 canonical tối thiểu 32 byte độc lập, AUTH_CSRF_KEY_ID, AUTH_COOKIE_PROFILE=https hoặc loopback_http và AUTH_PUBLIC_ORIGIN exact. Thiếu/sai cấu hình fail closed; startup không tự migrate/seed. Profile auth M2 từ chối EIR_LOCAL_STORE_PATH không rỗng hoặc các write flags catalog/EIR/local-demo/research-planning bật; read-only capabilities vẫn độc lập.
- Khi true, profile auth chỉ mở các endpoint auth ở mục 5. Không bật catalog/EIR/research/worker flags, không mở operational plans hoặc đổi giới hạn provenance.
- Tài khoản được provision bằng CLI quản trị server với đầu vào explicit, không self-registration/default password/seed mặc định và không dùng DEMO_ACCOUNT. CLI chỉ thuộc implementation sau gate M2, không được chạy vào DB demo trong đợt này.

## 3. D2: Ma trận quyền MVP

Permission registry cố định `f14-mvp-rbac.v1`, typed trong Backend; AuthRole enum có đúng ADMIN, PLANNER, OCR_UPLOADER, EIR_REVIEWER, VIEWER. Quyền hiệu lực là union các role được server lưu; request không được tự cung cấp role/permission. Mặc định deny action chưa khai báo. Guard kiểm resource policy bên cạnh permission; không có wildcard ADMIN hoặc frontend-only authorization.

| Permission | ADMIN | PLANNER | OCR_UPLOADER | EIR_REVIEWER | VIEWER |
|---|---|---|---|---|---|
| auth:session:read / auth:session:logout | Có | Có | Có | Có | Có |
| auth:sessions:revoke | Có | Không | Không | Không | Không |
| catalog:read / shipment:read / plan:read / research:read / report:read | Có | Có | Không | Không | Có |
| eir:read | Có | Không | Có | Có | Không |
| eir:upload | Không | Không | Có | Không | Không |
| eir:validate | Không | Không | Có | Có | Không |
| eir:review | Không | Không | Không | Có | Không |
| research:calculate / research:plan:create | Không | Có | Không | Không | Không |
| catalog:write / shipment:write / shipment:import / plan:create / admin:users | Không | Không | Không | Không | Không |

Đây là mapping implementer MVP, không phải mapping A1–A4 đã được BA/nhóm duyệt. ADMIN chỉ có auth session administration và các quyền đọc trên, không mặc nhiên có EIR review, business write hoặc public user-management API. Role/user administration bằng CLI được kiểm soát; không tự nâng quyền qua HTTP.

**M2 chỉ thực thi quyền ở auth endpoints.** Các quyền eir/research/read/business trong bảng được biểu diễn cho compatibility sau này, không làm endpoint hiện tại mở hoặc tự yêu cầu session trên các GET local/research cũ. Trước M3/M5 phải có resource scope và integration tests được review. `eirBrowserMutations=false`, business flags giữ false; có permission không thay flag/Origin/peer/provenance hoặc sự tồn tại của endpoint.

Khi gắn EIR ở M5: session uploader ID đáng tin cậy phải được lưu; cùng người không được tự review document đã upload, kể cả mang cả hai role. Nếu uploader provenance không xác định thì không mở verified-session review của record legacy bằng suy đoán. Không dùng EirReviewAudit để thêm uploaded event hoặc sửa record cũ.

## 4. D3: Schema additive đề xuất

Prisma tên model/cột được ghim cho M2; mọi migration phải thêm mới, không sửa/xóa migration lịch sử. Các model dưới đây **chưa được thêm vào schema bằng PR tài liệu**.

| Model | Trường/constraint chính |
|---|---|
| AuthUser | UUID id; usernameNormalized unique (ASCII lowercase sau trim, 3–64 ký tự `[a-z0-9._-]`); displayName; passwordHash; roles AuthRole[]; active; authVersion Int; createdAt/updatedAt UTC |
| AuthSession | UUID id; userId FK Restrict; tokenHash CHAR(64) unique; csrfNonce (32 byte base64url), csrfHash CHAR(64), csrfKeyId; userAuthVersion; createdAt/lastSeenAt/absoluteExpiresAt/revokedAt UTC; index userId và expiry |
| AuthEvent | UUID id; type enum LOGIN_SUCCESS/LOGIN_FAILURE/RATE_LIMITED/LOGOUT/SESSION_REVOKED/ACCESS_DENIED; actorUserId và targetUserId nullable; occurredAt UTC; safeReasonCode và requestId; không password/token/cookie/raw IP/raw username nhập sai |
| AuthLoginThrottle | kind ACCOUNT/PEER; keyHash CHAR(64); windowStartedAt; count; blockedUntil (cuối window khi quota hết); unique(kind,keyHash), index expiry; counter PostgreSQL atomic dùng transaction/row lock, không chỉ process-local |
| AuthRole | Enum ADMIN/PLANNER/OCR_UPLOADER/EIR_REVIEWER/VIEWER; role array được server validate không rỗng, unique và chỉ có giá trị enum |

Permission map versioned nằm trong code, không có role/permission do browser định nghĩa và chưa có bảng permission tùy ý. Không thay `PhieuEir`, `BanGhiEir`, `EirReviewAudit`, schema research hoặc dữ liệu hiện có ở M2. Các FK AuthEvent dùng Restrict; không hard-delete user ở MVP, disable + revoke để giữ trace.

`authVersion` tăng khi đổi password, disable user hoặc đổi role; session chỉ hợp lệ khi version khớp user. Provision/reset/revoke CLI phải dùng transaction và tạo auth event tương ứng; không tự tạo business data. Legacy actorId không được migrate/backfill sang user mới.

## 5. Auth API contract M2

Prefix `/api/v1/auth`. Request/response auth luôn `Cache-Control: no-store`; không log body login, Cookie, Set-Cookie hoặc X-CSRF-Token. JSON response không chứa session token/hash, passwordHash, csrfNonce/key hoặc raw request credentials.

| Endpoint | Điều kiện | Thành công |
|---|---|---|
| POST /login | Exact approved Origin; Content-Type application/json; header `X-F14-Client: browser-v1` (chỉ chống simple request, không phải secret/auth); body username/password | 200, cookie mới, `{user:{id,displayName},roles,permissions,csrfToken,expiresAt,idleExpiresAt}` |
| GET /session | Cookie hợp lệ; endpoint current-user của MVP, không thêm /me trùng | 200, cùng cấu trúc thông tin phiên và CSRF; mỗi tab lấy lại từ server; không rotate CSRF mỗi GET |
| POST /logout | Phiên + auth:session:logout + CSRF + approved Origin | 204, revoke server và clear cookie đúng profile/Path; thiếu/hết phiên 401, không fake success |
| POST /users/:userId/revoke-sessions | Phiên ADMIN có auth:sessions:revoke + CSRF + approved Origin; target UUID hợp lệ | 204, revoke toàn bộ phiên target và ghi AuthEvent trong cùng transaction; target không tồn tại 404 |

Không có HTTP user creation/role edit/password reset trong M2. CLI là đường quản trị explicit, không endpoint công khai. Schema response roles/permissions lấy từ user đang active trong server, không từ cookie payload/body. Các auth action ghi phải recheck session/user/authVersion/permission trong transaction trước mutation, không chỉ kiểm ở guard rồi bỏ qua revocation race. Đăng nhập luôn tạo token/CSRF/session ID mới, không nâng phiên anonymous hoặc nhận token client đề xuất. Cookie cũ hợp lệ đi kèm login được revoke khi tạo phiên mới; không sửa session của người khác từ ID do client gửi.

### Lỗi

- 400 `AUTH_REQUEST_INVALID`: malformed/unknown fields, invalid UUID, password vượt giới hạn; không gọi hash/DB mutation nghiệp vụ.
- 401 `AUTH_INVALID_CREDENTIALS`: chung cho username không tồn tại, password sai hoặc user disabled; timing dùng dummy Argon2 verification khi user không có/disabled. Không tiết lộ tài khoản tồn tại.
- 401 `AUTH_REQUIRED` / `AUTH_SESSION_EXPIRED`: cookie thiếu/sai, session revoked/expired, user inactive hoặc authVersion/key version sai.
- 403 `AUTH_ORIGIN_NOT_ALLOWED`, `AUTH_CSRF_INVALID`, `AUTH_PERMISSION_DENIED`: fail closed trước action.
- 429 `AUTH_RATE_LIMITED`, Retry-After: throttle; body không phân biệt username thật/giả.
- 503 `AUTH_UNAVAILABLE`: DB/crypto dependency lỗi, không fallback session/counter trong RAM hoặc cấp quyền tạm.

Auth error contracts không thay mã 400/404/409, flags hoặc guards của API legacy. Xử lý response thành công chỉ sau transaction commit; auth event thành công không được tồn tại khi session/revoke rollback.

## 6. D4: Password, session và throttling

- Argon2id v19: memoryCost=65536 KiB, timeCost=3, parallelism=1, hashLength=32 byte, salt CSPRNG tối thiểu 16 byte. Không tự triển khai thuật toán; verify bằng package ghim. M2 phải benchmark giới hạn tài nguyên, không tự hạ tham số để xanh test. Tối đa hai hash/verify đang chạy mỗi process, queue tối đa 8 request và trả 503 khi quá tải.
- Password khi provision/reset: 12–128 Unicode code points, tối đa 1024 UTF-8 byte; login nhận chuỗi không rỗng có cùng giới hạn trên, password sai ngắn vẫn trả generic 401 (không thử suy policy tài khoản); không trim/normalize password. Không commit tài khoản/mật khẩu thật hoặc account cố định. Username normalize theo schema, không dùng email thật để test.
- Idle timeout **30 phút**, absolute **8 giờ** từ login theo đồng hồ PostgreSQL, không gia hạn absolute. Mỗi request hợp lệ cập nhật lastSeenAt atomic chỉ khi session chưa expired/revoked và user active/version khớp; failed auth/permission/Origin/CSRF không refresh idle. Không background heartbeat chỉ để giữ phiên.
- Session mới dùng randomBytes(32); store SHA-256 token. Cookie token không xuất hiện trong response JSON, URL hoặc audit. Logout/revoke có hiệu lực ở mọi tab/request tiếp theo. Đổi password/role/disable user revoke mọi session và tăng authVersion.
- Throttle ACCOUNT: tối đa 5 lần đăng nhập **thất bại**/15 phút/account (kể cả username không tồn tại). Mỗi request vẫn được reserve atomic trước hash nên tối đa 5 lượt đang xử lý song song; request thứ 6 trả 429 tới cuối window. **Sửa đổi D4 ngày 16/12/2026:** khi mật khẩu đã được xác minh, đúng lượt reserve của chính request đó được hoàn lại trong cùng transaction tạo session; các lần sai trước đó không bị reset, bucket PEER vẫn tính cả thành công. Lý do: bản cũ tính cả đăng nhập thành công nên 5 lần đăng nhập/đăng xuất hợp lệ khóa tài khoản 15 phút. Hai bucket ACCOUNT/PEER được kiểm và reserve atomic trước hash, lock theo thứ tự ổn định; không race kiểu nhiều process cùng đọc failure count cũ rồi cùng verify. Request lỗi hash/dependency vẫn tiêu thụ một lượt (bảo thủ).
- Throttle PEER: tối đa 20 login attempts/60 giây (thành công hoặc thất bại), request thứ 21 trả 429. Key HMAC-SHA256 của username normalized hoặc socket.remoteAddress với `AUTH_THROTTLE_KEY` riêng >=32 byte, không lưu raw IP/username sai. Không dùng request.ip/Forwarded/X-Forwarded-For; proxy/NAT chung peer sẽ chung limit, bảo thủ cho MVP.
- Counter/check/reservation phải atomic giữa nhiều process bằng PostgreSQL; không giữ transaction lock trong lúc chạy hash. DB lỗi từ chối login; bounded concurrency không thay DB throttle. Login success tạo session + AuthEvent atomic; failed attempts không tạo LOGIN_SUCCESS.

## 7. D5: Cookie, Origin và topology

**Production profile** (chỉ contract, không triển khai/deploy trong đợt này): HTTPS, cookie `__Host-bl_session`, Secure, HttpOnly, SameSite=Strict, Path=/, không Domain. SameSite=Lax không được chọn trong MVP này; muốn đổi cần decision mới và browser regression. Max-Age không quá 8 giờ; server vẫn là nguồn expiry. Logout clear đúng tên, Path và attributes. AUTH_PUBLIC_ORIGIN phải là exact HTTPS origin, FE/API cùng origin qua TLS edge do operator cấu hình; không suy HTTPS từ header spoofable.

**Development/test HTTP**: chỉ explicit loopback profile, cookie tên `bl_session_dev`, HttpOnly, SameSite=Strict, Path=/, không Domain, Secure=false chỉ ở profile này. Backend bind 127.0.0.1; FE/BE cùng hostname 127.0.0.1 (khác port được), không trộn localhost với 127.0.0.1. Cấu hình Origin dev chứa đúng loopback origins; profile HTTP ngoài development/test/loopback bị từ chối startup. Không tự rơi từ production xuống dev vì request không secure.

Dùng chung `parseFrontendOrigins`, giữ legacy fallback; không wildcard. Nếu khác port ở dev, CORS credentials=true chỉ theo exact allowlist được cấu hình cho profile auth. Approved CORS không cấp permission. Mọi browser POST auth phải có Origin đúng; missing, null, foreign Origin đều 403 trước service, không dùng Referer/proxy header làm fallback. CLI không dùng HTTP bypass token mà dùng server-side administrative command có cấu hình explicit.

Login chưa có phiên nên không thể yêu cầu token CSRF của authenticated session: login-CSRF được chặn bằng exact Origin + JSON/non-simple `X-F14-Client` + từ chối `Sec-Fetch-Site: cross-site` khi header hiện diện. Custom header không phải secret/authorization; credentials vẫn được kiểm server. Khi đã có phiên, mọi POST (logout/revoke) bắt buộc synchronizer CSRF bên dưới. Không dùng CORS hoặc SameSite làm bảo vệ duy nhất.

Profile M2 chỉ dành local/disposable integration; shared/public deployment chưa được enable. Khi triển khai profile authenticated sau này phải tắt local-demo/dev-token mutations, không nới direct-peer guard của các route #72/#74 để đi qua Docker NAT/proxy/LAN. Không đổi dữ liệu hoặc feature flags F1–F13 bởi việc đăng nhập.

## 8. D5: Synchronizer CSRF và multi-tab

Chọn token **mỗi phiên**, không rotate từng request/tab; token không là cookie, không lưu raw CSRF trong DB/storage. Giao thức cụ thể:

1. Login thành công: tạo session UUID và csrfNonce=randomBytes(32), `csrfKeyId` từ cấu hình. Tính `C = base64url(HMAC-SHA256(AUTH_CSRF_KEY, "bargelink:f14:csrf:v1:" + sessionId + ":" + csrfNonce))`. AUTH_CSRF_KEY là secret server riêng >=32 byte, không session token và không nằm trong repo/browser.
2. Lưu SHA-256(C) tại csrfHash cùng nonce/keyId trong session row, trả C trong login JSON. Đây là synchronizer với state/hash gắn session server, không double-submit cookie. Nonce/UUID không đủ tính C khi không có key server.
3. GET /session chỉ khi cookie hợp lệ: tính lại C bằng **key server + sessionId + nonce**, xác nhận hash đúng, trả C với no-store. Không khôi phục C từ csrfHash; không tạo token mới, không vô hiệu token của tab khác. Thiếu/sai key/hash metadata fail closed.
4. POST sau login: validate Origin, session, header X-CSRF-Token canonical 32-byte base64url (43 ký tự), SHA-256 và timingSafeEqual với csrfHash cùng session, rồi permission/resource policy. Token session khác hoặc thiếu/sai token →403 trước action. Không nhận token từ query/body/cookie thay header.
5. Các tab dùng cùng cookie có thể gọi /session và nhận cùng C; chỉ giữ C trong memory từng tab. Không bắt CSRF token vào localStorage/sessionStorage/BroadcastChannel. Reload lấy lại từ /session; requests đồng thời dùng cùng C vẫn hợp lệ.
6. New login/session rotation tạo UUID/nonce/token mới, revoke phiên cũ; CSRF cũ không dùng được. Logout/revoke/expiry làm mọi tab mất phiên; 401 không tự replay mutation. M2 không có endpoint rotate token tại mỗi tab. Đổi AUTH_CSRF_KEY/keyId yêu cầu operator revoke tất cả phiên cũ trước restart; session có keyId không khớp bị 401, không nhận key cũ âm thầm.

XSS vẫn có thể thao tác trong origin được tin cậy; HttpOnly/CSRF không thay CSP, dependency review hoặc server permission. Không có shared deployment approval từ contract này.

## 9. D6: Dependency contract

Ghim đúng `argon2@0.45.3`, `cookie@2.0.2`, dùng Node 24 theo .nvmrc. Dùng node:crypto cho randomBytes, SHA-256, HMAC, timingSafeEqual; Nest/class-validator/Prisma hiện có cho validation/persistence. Không tự viết cookie parser hoặc crypto algorithm, không thêm cookie-parser/Passport/JWT/OIDC/helmet chỉ để hoàn thành MVP. Security headers auth dùng framework hiện có, CSP frontend vẫn ngoài M2.

Snapshot registry/advisory và giới hạn xác minh trong [decision record](../decisions/f14-mvp-implementer-decisions-v1.md). M2 mới thêm dependency/app lockfile; chạy audit lại tree thực tế và kiểm build native Linux/macOS/Windows. Không coi engine metadata hoặc một probe là kiểm thử auth full stack.

## 10. D7: Provenance, retention và privacy MVP

- MVP synthetic-only; không production-data enablement, không tự gán VERIFIED do login. Actor verified nghĩa danh tính session đã xác minh, không nghĩa chứng từ, tọa độ, lịch hoặc số liệu được phê duyệt vận hành.
- Không chuyển nhãn legacy, không nhập private documents, không lưu password/session/CSRF/dev token hoặc raw file vào AuthEvent. DisplayName/username test synthetic, không PII thật.
- Auth events MVP giữ tối đa 30 ngày; throttle buckets hết window+block không còn cần phải được dọn sau tối đa 24 giờ; session revoked/expired giữ tối đa 30 ngày cho test trace. Cleanup là lệnh server explicit theo retention (dry-run mặc định), không chạy vào DB demo hoặc thêm job nền trong PR docs/M2 tự động. Không bật shared profile nếu chưa có công cụ/policy retention được review.
- Không tự xóa EIR/audit/source evidence theo policy auth. Retention tệp gốc/dữ liệu thật và quyền kinh doanh cần owner/team chốt riêng trước production; phần này không tự cho phép thật hoặc thay chính sách pháp lý của nhóm.

## 11. D8: Audit actor và transaction

- Giữ file validation/admission EIR hiện có: PDF/JPEG/PNG, magic bytes khớp MIME khai báo, tối đa 10 MiB, xử lý trong bộ nhớ và admission tối đa 2 request như contract; auth không được nới các giới hạn này.
- M2 chưa sửa controller/repository EIR hoặc bật browser upload. M5 mới thêm trusted actor context nội bộ từ session (user active, version/permission/resource hợp lệ), không lấy actorId/verification/source từ body/header.
- Khi tích hợp: actorId=user UUID, actorVerification=verified, actorSource=session được insert **trong cùng transaction** với status update và review audit; giữ document lock, snapshot hash/attempt/revision, unique(eirId,revision), rollback và 400/404/409. Failed/duplicate review không tạo event thành công.
- Dev-token/local-demo vẫn NULL/unverified/local_demo; không backfill tên/identity hoặc sửa event cũ. JSON local-store vẫn từ chối verified actor, không được nới để chứa user sessions hoặc fallback PostgreSQL.
- EirReviewAudit vẫn chỉ confirm/reject. AuthEvent là security log riêng; upload/OCR/validation không được giả là review event. F3 có thể hiển thị verified status sau dữ liệu server thật; MVP không công bố tên reviewer cho người khác, actor ID vẫn ẩn trong public readback. F10 vẫn thống kê, không full audit.

## 12. D9: OCR readiness độc lập

Giữ [OCR readiness](ocr-runtime-readiness-v1.md): health L1=200 không đủ; L2 chưa có endpoint, Dockerfile INSTALL_OCR=false mặc định/Compose chưa truyền arg. Không sửa OCR engine, Compose hoặc thêm readiness endpoint ở M2. Thiếu engine phải giữ lỗi thực tế, không fake success. Muốn kết luận JPEG/text PDF/scanned PDF qua NestJS hoạt động cần test L3 với runtime và persistence dùng một lần; session/RBAC PASS không thay OCR E2E.

## 13. Integration và deployment giới hạn

Giữ nguyên API contracts #72/#74, CatalogWriteGuard, import readiness/dryRun, admission/provenance, research plan idempotency và default-deny flags. Permission grant không vượt Origin/peer/feature flag hoặc tạo endpoint vận hành mới. Không có Python nhận user credential hoặc truy cập DB; FE chỉ gọi NestJS.

AUTH_ENABLED=false giữ toàn bộ behavior hiện tại. M2 không thay frontend business workflow, DataMode, F2/F5 route hoặc bật write actions. Tài khoản user không đồng nhất DEMO_ACCOUNT; không sửa demo records. Quy trình đổi mật khẩu lần đầu/password recovery và UI quản trị tài khoản chưa nằm trong M2; trước người dùng/dữ liệu thật vẫn cần review lifecycle đầy đủ, không dùng account synthetic cố định làm production. Production HTTPS contract là yêu cầu tương lai, không tuyên bố production readiness/deployment approval.

## 14. Roadmap M1–M6 và gate

| Mốc | Scope | Điều kiện |
|---|---|---|
| M1 | Decision record D1–D9 và contract này | IMPLEMENTER_DECIDED được ghi thật; independent review và merge baseline vào main theo quy trình; không giả owner approval |
| M2 | Additive auth schema, hashing, login/logout/current-user/session/revoke, cookie/CSRF và permission guard | Tạo feature/f14-backend-session-mvp từ latest main **sau M1 có trên main**; không mở writes F1–F13 |
| M3 | Integration authorization theo action/resource | Review phạm vi riêng; không bỏ legacy safeguards hoặc gộp research read/write |
| M4 | Frontend session state/capability ∩ permission | Backend contract/test sẵn; không secret trong browser storage |
| M5 | Verified EIR actor + uploader/self-review checks | Actor transaction/rollback/409/provenance regression; không nâng actor legacy |
| M6 | E2E security, OCR L3 và UAT độc lập | Disposable data/DB, browser cookie/CSRF, negative cases; không demo mutation |

## 15. First implementation PR preparation

Nhánh dự kiến: `feature/f14-backend-session-mvp`; title dự kiến `feat(backend): add F14 opaque sessions and permission guards`.

Files dự kiến: additive Prisma schema/migration auth; `apps/backend/src/auth/` controllers/services/session repository/password/CSRF/Origin/permission guards và tests; app/config/capabilities chỉ cho auth; package manifest/lock và env example không secret; test fixtures synthetic và tài liệu chạy disposable integration. Không frontend business source, EIR/research/catalog handler hoặc dataset thay đổi.

Checklist review M2: migrations additive và không seed default admin; AUTH_ENABLED=false không đổi legacy; password/session secrets không log; counter cross-process; /session không rotate CSRF mỗi tab; login/revoke/audit success atomic; integration DB có tên *_test/cổng riêng; full auth and F2/F5 regression; diff review; không deploy/merge/push tự động ngoài authorization sau gate.

## 16. Security test requirements (chưa chạy vì chưa có M2)

| Nhóm | Ca bắt buộc |
|---|---|
| Credentials | Đúng/sai/unknown/disabled, generic 401/dummy verify; malformed 400, password bounds, Argon2 PHC parameters; no secret logs |
| Throttle | 5 failed attempts/account/15m (success chỉ hoàn lượt của chính nó, không reset lần sai), 20/60s peer, 429 Retry-After, concurrent multi-process atomic limit, DB failure fail closed, proxy headers không đổi key |
| Session | Fixation cookie không được reuse; token hash only; idle 30m/absolute 8h boundary, logout/revoke/version change, clock/concurrent refresh không resurrect revoked session |
| Cookie/Origin | Prod __Host Secure/HttpOnly/Strict/Path=/ no Domain; separate dev HTTP loopback; clear cookie; missing/null/foreign Origin; JSON/header login and cross-site metadata refusal |
| CSRF | Missing/malformed/wrong/other-session token, stable GET/session across two tabs/reload, new login/revoke invalidates old, missing key/hash mismatch; no reconstruction from hash/storage token |
| Permission | Anonymous auth action 401; non-ADMIN revoke 403 before mutation; spoofed roles/actor ignored/rejected, user role changes revoke; unmapped action deny |
| Persistence | Session+AuthEvent and revoke+AuthEvent rollback on insert failure, additive migrations and AuthUser/AuthSession FKs/indexes, no legacy audit rewrite |
| Regression | Existing F2/F5, read=true/write=false, unauthorized existing POST remains denied; EIR synthetic/unverified/local-store safeguards unchanged; no business write permission activated |
| Browser | Real Chrome dev HTTP cookie and local same-host credentials/CORS, HTTPS test profile cookie, two tabs, reload/logout/expiry, no write replay or false success |

Use disposable PostgreSQL/files/accounts only; không accepted DB 55434/research demo 55439, không restart live services. Báo PASS/FAIL/SKIP riêng; tài liệu/dependency probe không thay các test M2 hoặc UAT. Không yếu test để nhận CI xanh.
