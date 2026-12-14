# F14 — Đề xuất xác thực phiên người vận hành v1

Trạng thái: **PROPOSED — 0/9 quyết định có bằng chứng phê duyệt; D1–D9 vẫn `PENDING_APPROVAL`**, kiểm tra lại ngày 15/12/2026 sau khi đồng bộ main `10096208afb26d35b14f1b43f9402e007164233d`. Không có thay đổi proposal nào được xem là quyết định cuối cùng. Không triển khai F14 hoặc mở browser EIR mutation có danh tính/vận hành trước khi các phê duyệt bắt buộc được ghi nhận; local-demo hiện có vẫn theo giới hạn riêng của main.

> **ĐỀ XUẤT TÀI LIỆU — CHƯA ĐƯỢC DUYỆT, CHƯA TRIỂN KHAI.** Đối chiếu PR #71 ngày 15/12/2026 (head trước đồng bộ `29a0b5de5a1ad6c20925163f3c66ba8a05f02c64`): không có review, issue comment hoặc inline review comment; `AGENTS.md` chưa ghi quyết định F14; commit `a2e8796` trên nhánh PR ghi D1–D9 là `PENDING_APPROVAL`. Không dùng phát biểu tổng thể rằng thiết kế đã thống nhất để suy ra phê duyệt cho từng quyết định. D1–D9 tiếp tục chờ bằng chứng của đúng owner.

Liên quan: [tv6-eir-browser-upload-gap-v1.md](tv6-eir-browser-upload-gap-v1.md) (thêm ở PR #70, vào `main` qua PR #69), [tv5-eir-workflow-api-v1.md](tv5-eir-workflow-api-v1.md), [tv5-eir-confirm-reject-audit-v1.md](tv5-eir-confirm-reject-audit-v1.md), BA `FR-F14-01`, `OQ-17`, `TC022`.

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

## 2. Hướng đề xuất

Phiên do **backend quản lý**: tài khoản và phiên nằm trong PostgreSQL, trình duyệt chỉ giữ cookie `HttpOnly`. Không JWT trong JavaScript, không token trong biến `VITE_*`, không bí mật trong localStorage/sessionStorage. Lý do: kiến trúc chỉ có một backend NestJS và một DB, không có IdP; thu hồi phiên phía server đơn giản; mọi kiểm quyền nằm ở server.

Phương án thay thế để nhóm cân nhắc: đăng nhập qua OIDC của bên thứ ba. Phương án này cần IdP và cấu hình ngoài phạm vi đồ án 8 tuần, nên không đề xuất làm mặc định.

## 3. Danh tính người vận hành

- Bảng `nguoi_dung`: `id` UUID, `ten_dang_nhap` duy nhất, `ten_hien_thi`, `mat_khau_hash` (argon2id), `trang_thai` (`active | disabled`), `tao_luc`, `dang_nhap_cuoi_luc`.
- Bảng `nguoi_dung_vai_tro` (n-n) và vai trò dạng enum hoặc bảng, tùy quyết định ở mục 5.
- Không tự đăng ký. Tài khoản tạo bằng lệnh quản trị phía server (CLI/seed), mật khẩu ban đầu ngẫu nhiên, buộc đổi lần đầu.
- Dữ liệu cá nhân tối thiểu (Nghị định 13/2023/NĐ-CP): không lưu email/điện thoại nếu không cần. Tài khoản kiểm thử là synthetic, tạo ngẫu nhiên mỗi lần chạy, không commit mật khẩu.
- Tài khoản demo hiện tại (`admin` / mật khẩu viết sẵn trong `authSession.ts`) **không** trở thành tài khoản thật và không được cấp quyền server.

## 4. Vòng đời đăng nhập và phiên

| Endpoint | Mô tả |
|---|---|
| `POST /api/v1/auth/login` | Body `{ username, password }`. Thành công: tạo phiên mới (xoay ID), `Set-Cookie`, trả `{ user: { id, displayName }, roles, permissions, csrfToken, expiresAt }`. Thất bại: `401 AUTH_INVALID_CREDENTIALS` chung cho mọi lý do. |
| `GET /api/v1/auth/session` | Trả lại thông tin phiên và `csrfToken`, hoặc `401 AUTH_REQUIRED`. Giao diện gọi khi tải trang; CSRF token chỉ giữ trong bộ nhớ. |
| `POST /api/v1/auth/logout` | Thu hồi phiên phía server, xóa cookie. Cần CSRF. |

- Bảng `phien_dang_nhap`: `id`, `nguoi_dung_id`, `token_hash` (SHA-256 của token 256-bit ngẫu nhiên; không lưu token gốc), `csrf_hash`, `tao_luc`, `hoat_dong_cuoi_luc`, `het_han_luc`, `thu_hoi_luc`.
- Hết hạn khi không hoạt động và hạn tuyệt đối (giá trị cần duyệt; gợi ý 30 phút và 8 giờ). Đổi mật khẩu hoặc vô hiệu tài khoản thì thu hồi mọi phiên.
- Giới hạn đăng nhập sai theo tên đăng nhập và IP (ngưỡng cần duyệt), trả `429 AUTH_RATE_LIMITED`.

## 5. Vai trò và quyền — CẦN DUYỆT, chưa được phép tự áp dụng

Đề xuất tách **quyền** (cố định trong code) khỏi **vai trò** (ánh xạ do nhóm duyệt):

| Quyền | Phạm vi |
|---|---|
| `eir:read` | Đọc hồ sơ EIR và kết quả OCR |
| `eir:upload` | Tải chứng từ lên và chạy OCR |
| `eir:validate` | Kiểm tra lại trường đã sửa (không ghi) |
| `eir:review` | Xác nhận hoặc từ chối phiếu |
| `catalog:write` | Đề xuất chỉ ghi locations/routes/tariffs; tách khỏi lô/import dù hiện dùng chung CatalogWriteGuard |
| `shipment:write` / `shipment:import` | Đề xuất quyền riêng cho CRUD lô và import thực; không suy từ quyền danh mục |
| `research:read` | Đề xuất khi có shared authenticated profile; không thay guard đọc local hiện tại |
| `research:calculate` / `research:plan:create` | Đề xuất tách tính toán F4/TLC khỏi tạo/lưu kế hoạch nghiên cứu |
| `plan:create` | Quyền vận hành tương lai; hiện không có public POST plans, không gộp với research:plan:create |
| `admin:users` | Quản lý tài khoản |

Ánh xạ vai trò → quyền (A1–A4), việc người tải lên có được tự xác nhận phiếu của mình (tách nhiệm vụ) và việc trình duyệt được gửi nhãn dữ liệu nào là **quyết định của nhóm** (mục 13). Mục 19 đưa ma trận tối thiểu để review, **không** đặt mapping mặc định hoặc cấp quyền trước D2.

## 6. Upload có thẩm quyền

- Sau D1–D9, thêm controller **mới có danh tính** cho trình duyệt, ví dụ `POST /api/v1/eir-documents`, dùng lại `EirWorkflowService`. Không tái sử dụng local-demo làm route xác thực: các route dev-token giữ guard loopback/token; local-demo giữ file-store/synthetic/unverified và capability riêng. Controller có phiên đề xuất dùng PostgreSQL và từ chối cấu hình local-store, không tự chuyển đổi store. Đây là yêu cầu thiết kế cần TV5 duyệt, chưa phải hành vi F14 đã có.
- Chuỗi guard: `SessionAuthGuard` → `OriginGuard` → `CsrfGuard` → `PermissionGuard('eir:upload')` → admission hiện có (tối đa 2 request đồng thời, có thể thêm giới hạn theo người dùng).
- Kiểm tra tệp giữ nguyên: magic bytes, 10 MiB, PDF/JPEG/PNG, kiểu khai báo khớp nội dung, tệp chỉ nằm trong bộ nhớ.
- Ghi `PhieuEir.tai_len_boi` (cột mới, FK `nguoi_dung`) hoặc sự kiện upload riêng, tùy TV5 chọn ở D3; không tự thêm event `uploaded` vào EirReviewAudit chỉ ghi quyết định review.
- Profile F14 dùng chung phải tắt local-demo và dev-token mutation; không để chúng trở thành đường vòng của session/RBAC. Điều kiện cấu hình fail-closed và lộ trình chuyển profile cần TV5/Infra duyệt ở D1/D5, không thay guard hiện tại bằng tài liệu này.
- `dataLabel`: local-demo **đã bắt buộc** synthetic ở server, không thay đổi bởi F14. Với controller có phiên trong tương lai, giới hạn synthetic vẫn là đề xuất chờ D7; không tin nhãn từ browser hoặc xem actor verified là dữ liệu VERIFIED. Đăng nhập không phê duyệt tọa độ/tuyến hoặc provenance kinh doanh.
- Chống gửi trùng: tùy chọn header `Idempotency-Key` trong phạm vi người dùng; giao diện khóa nút khi đang gửi.

## 7. Review EIR có thẩm quyền

- `POST /api/v1/eir-documents/:id/validate` cần `eir:validate`; `confirm` và `reject` cần `eir:review`.
- Controller có phiên đề xuất cần chốt tên trường qua D3/D8: local-demo hiện gửi `sourceAttemptNumber`, `expectedSnapshotHash`, `expectedRevision`; lifecycle/dev-token dùng `expectedAttemptNumber`. Phải ánh xạ tường minh, không đổi contract hiện tại hoặc điền snapshot thiếu. Giữ 400 cho thiếu/malformed, 404 không tồn tại, 409 cho stale/duplicate/concurrent loser; cả confirm và reject giữ transaction, revision và hash của #72.
- Client không bao giờ gửi danh tính người thực hiện; server lấy từ phiên.

## 8. Trường audit với actor đã xác minh

- Qua phiên **tương lai, sau D3/D8**: `actorId = nguoi_dung.id`, `actorVerification = verified`, `actorSource = session`. Hiện repository hard-code actor unverified; cần trusted actor context nội bộ từ SessionAuthGuard, không nhận actor từ request body/header. Phải truyền context vào cùng transaction đổi trạng thái + insert audit, không sửa nhãn ở response để giả verified.
- Qua route dev-token và browser local-demo: giữ `NULL / unverified / local_demo`, kể cả gửi actor giả. Token và approved Origin không bao giờ được nâng thành danh tính. JSON store hiện từ chối verified actor; không nới validator này để chứa phiên F14 hoặc backfill event cũ.
- Thêm nhật ký đăng nhập (thành công, thất bại, đăng xuất, thu hồi) không chứa mật khẩu hay token.
- Hiện readback ẩn actor ID; F3 ghi “Người thao tác: Chưa xác minh”. Hiển thị tên/ID cho người khác và retention là D7/D8. Chỉ thêm auth security log riêng theo policy được duyệt; không đổi EirReviewAudit thành full lifecycle log và không làm F10 giả thành audit log.

## 9. Bảo vệ CSRF và phiên

- Cookie đề xuất HTTPS: `__Host-bl_session; Secure; HttpOnly; SameSite=Strict; Path=/`, **không có Domain**. Prefix `__Host-` không tương thích với `Path=/api`; sửa lỗi mô tả cũ, không hạ Secure hoặc thêm Domain. HTTP loopback development/test phải dùng tên khác (ví dụ `bl_session_dev`, HttpOnly, SameSite=Strict, không Domain), với cấu hình riêng cần D5 duyệt; không dùng profile này ngoài máy local.
- Trong controller F14 có phiên (chưa triển khai), mọi method không an toàn sau đăng nhập cần: cookie phiên hợp lệ, header `X-CSRF-Token` khớp `csrf_hash` của phiên (synchronizer token), và `Origin` khớp chính xác allowlist `FRONTEND_ORIGINS` được parse một lần (giữ fallback `FRONTEND_ORIGIN`). Không nhân đôi parser hoặc nới Origin theo proxy header; policy session không mặc định dùng helper chỉ dành cho loopback demo. Đăng nhập cũng kiểm `Origin` để tránh login CSRF.
- Đề xuất cùng origin: nginx (Docker) và Vite dev proxy chuyển `/api` sang NestJS, để cookie là first-party và không cần CORS kèm credentials. Nếu giữ khác cổng, CORS phải dùng origin chính xác với `credentials: true`, không wildcard. FE/BE phải dùng hostname nhất quán; localhost và 127.0.0.1 không tự trở thành cùng site vì cùng nằm trong allowlist. SameSite=Strict không được coi là thay CSRF; không hạ SameSite chỉ để vượt lỗi cấu hình demo. Reverse proxy/TLS và trusted proxy hops phải được D5 duyệt, không tin Forwarded/X-Forwarded-For để cấp quyền.
- Login kiểm Origin và Fetch Metadata phù hợp topology; token chống login-CSRF/pre-session nếu cần phải chốt ở D5. Các POST đã có phiên (kể cả logout) phải kiểm synchronizer CSRF; missing/null/unapproved Origin mặc định từ chối browser writes. CSRF không thay kiểm quyền và Origin không thay xác thực.
- Cách cấp lại CSRF cho `GET /auth/session` phải chốt tại D3/D5: schema chỉ lưu `csrf_hash` không thể khôi phục token gốc. Chọn giao thức cấp/rotate token an toàn, tránh race giữa tab, không lưu raw token vào browser storage và không tự bịa khả năng khôi phục hash.
- Thêm header bảo mật (`Cache-Control: no-store` cho auth, `X-Content-Type-Options`, CSP cho frontend); việc dùng `helmet` là phụ thuộc mới cần duyệt.

## 10. Xác thực an toàn trên trình duyệt

- `apiClient` gửi `credentials: 'include'` và gắn CSRF token từ bộ nhớ cho method không an toàn. Không đọc hay ghi token vào storage.
- Đăng nhập demo vẫn tồn tại, được gắn nhãn rõ và không có quyền server. Trong profile F14 tương lai, hành động có danh tính chỉ có quyền khi `GET /auth/session` trả phiên thật cùng permission; không cấm hoặc gán phiên giả cho các GET/local-demo đã được main cho phép. Demo UI và phiên server phải có trạng thái tách biệt (loading/anonymous/authenticated/expired/error).
- Giao diện chỉ báo thành công sau phản hồi 2xx từ server; không có thông báo giả.

## 11. Khám phá năng lực

- `GET /capabilities` (công khai, không theo người dùng): `authentication: "none" | "session"`; `eirBrowserMutations` chỉ `true` khi `AUTH_ENABLED=true` **và** `EIR_BROWSER_MUTATIONS_ENABLED=true`. Server từ chối khởi động nếu bật cờ sau mà không bật cờ trước.
- Quyền theo người dùng lấy từ `permissions` trong response `GET /auth/session`. Flag/capability chỉ cho biết server có hỗ trợ luồng; từng request vẫn cần server-side authorization. `catalogWrites`, `researchScenarioRead`, `researchPlanningWrite`, `eirLocalDemo` hiện hữu không được dùng làm bằng chứng quyền của user; không bật chúng chỉ vì đăng nhập thành công.
- Giữ `canUseEirLocalDemo` riêng cho demo; đừng đổi `eirLocalDemo` thành quyền người dùng. Frontend trong profile F14 tương lai: `resolveEirBrowserUpload` chỉ mở khi `capabilities.eirBrowserMutations === true` **và** phiên có `eir:upload`. Thiếu bất kỳ điều kiện nào thì giữ khóa kèm lý do cụ thể.

## 12. Xử lý lỗi

| HTTP | Mã | Khi nào | Giao diện |
|---|---|---|---|
| 401 | `AUTH_REQUIRED` / `AUTH_SESSION_EXPIRED` | Không có hoặc hết phiên | Về trang đăng nhập, giữ route |
| 401 | `AUTH_INVALID_CREDENTIALS` | Sai tài khoản/mật khẩu | Thông báo chung, không nói trường nào sai |
| 403 | `AUTH_CSRF_INVALID` / `AUTH_ORIGIN_NOT_ALLOWED` | Thiếu/sai CSRF hoặc Origin | Yêu cầu tải lại trang |
| 403 | `AUTH_PERMISSION_DENIED` | Thiếu quyền | Nêu quyền còn thiếu |
| 429 | `AUTH_RATE_LIMITED` | Đăng nhập sai quá ngưỡng | Báo thời gian chờ |
| 404/403 | Mã route hiện có | Cờ tắt: EIR có thể 404, research đọc/ghi dùng 403; không đồng nhất lỗi legacy bằng F14 | Tính năng không khả dụng/không có quyền theo contract route |
| 409/413/415/422/502/503/504 | Mã EIR hiện có | Dữ liệu cũ, tệp sai, OCR lỗi | Thông báo nghiệp vụ tiếng Việt |

## 13. Quyết định và phê duyệt

`Final decision` ghi trạng thái ra quyết định hiện tại, không biến phương án đề xuất thành quyết định đã chốt. Bằng chứng kiểm tra lại ngày 15/12/2026: PR #71 có 0 review, 0 issue comment, 0 inline review comment; không có mục F14 trong nhật ký `AGENTS.md`; commit `a2e8796` giữ tất cả mục ở trạng thái pending. Đã đối chiếu main `10096208`, BA `FR-F14-01`, `OQ-17`, `TC022` và các tài liệu #72/#74; merge hai PR này không duyệt scope/session/RBAC F14. Đây là kiểm kê bằng chứng tìm thấy, không phải khẳng định rằng chưa từng có trao đổi ở nơi khác. Mỗi mục chỉ chuyển sang `APPROVED` khi có tham chiếu xác minh được từ owner/nhóm được yêu cầu.

| # | Nội dung cần quyết định | Phương án trong proposal (chưa duyệt) | Decision owner / approvers bắt buộc | Final decision | Approval evidence / reference | Ngày duyệt |
|---|---|---|---|---|---|---|
| D1 | F14 còn Optional hay vào phạm vi; chọn backend session hay OIDC | Giữ F14 Optional cho tới khi duyệt; nếu làm, ưu tiên session do Backend quản lý | Cả nhóm; TV4 cập nhật BA (`OQ-17`, `FR-F14-01`) | `PENDING_APPROVAL`; chưa chốt phạm vi hoặc phương án | Không có approval evidence tìm thấy; PR #71 không có review/comment; `AGENTS.md` chưa ghi D1; `a2e8796` giữ pending | Chưa có |
| D2 | Ma trận A1–A4 → quyền và tách nhiệm vụ upload/review | Không đặt ma trận mặc định; nhóm phải chốt quyền và xung đột nhiệm vụ | Cả nhóm, TV4; TV2 góp ý quyền ghi catalogue/dữ liệu | `PENDING_APPROVAL`; chưa có ma trận được duyệt | Không có approval evidence tìm thấy; tham chiếu kiểm tra chung ở đầu bảng; BA vẫn ghi F14 `PENDING_APPROVAL` | Chưa có |
| D3 | Schema user/session/roles; uploader lưu ở `PhieuEir` hay audit event | Chưa chọn giữa cột uploader và event `uploaded` | TV5 | `PENDING_APPROVAL`; chưa chốt schema hoặc cách lưu actor upload | Không có approval evidence tìm thấy; PR #71 không có review/comment; `a2e8796` giữ pending | Chưa có |
| D4 | Idle/absolute session expiry, login throttling và password policy | `30 phút` idle / `8 giờ` absolute chỉ là gợi ý; ngưỡng throttling và password policy chưa chọn | TV5 | `PENDING_APPROVAL`; chưa có giá trị/policy cuối cùng | Không có approval evidence tìm thấy; tham chiếu kiểm tra chung ở đầu bảng | Chưa có |
| D5 | Same-origin proxy hay cross-origin CORS với credentials | Same-origin được đề xuất; chưa chọn topology triển khai | TV5, TV6, Infra | `PENDING_APPROVAL`; chưa chốt | Không có approval evidence tìm thấy; tham chiếu kiểm tra chung ở đầu bảng | Chưa có |
| D6 | Thư viện password/cookie/security headers | `argon2` hoặc tương đương, `cookie-parser`, có thể `helmet`; chưa chọn dependency | TV5 | `PENDING_APPROVAL`; chưa duyệt package/dependency | Không có approval evidence tìm thấy; tham chiếu kiểm tra chung ở đầu bảng | Chưa có |
| D7 | Nhãn dữ liệu browser gửi, lưu trữ và thời hạn giữ tệp gốc | Controller có phiên chỉ synthetic là đề xuất; local-demo đã bắt buộc synthetic; retention chưa xác định | Cả nhóm; cần chốt yêu cầu riêng tư theo Nghị định 13 | `PENDING_APPROVAL`; chưa có policy nhãn/retention | Không có approval evidence tìm thấy; tham chiếu kiểm tra chung ở đầu bảng | Chưa có |
| D8 | Actor session đã xác minh và có hiển thị danh tính reviewer trong lịch sử hay không | Chưa quyết định; F3 đã hiển thị metadata unverified, actor ID vẫn bị ẩn; verified-session actor chưa có | TV5, TV4 | `PENDING_APPROVAL`; chưa chốt | Không có approval evidence tìm thấy; tham chiếu kiểm tra chung ở đầu bảng | Chưa có |
| D9 | OCR engine readiness endpoint và runtime packaging | L2 chưa có; Dockerfile `INSTALL_OCR=false`, Compose chưa truyền arg; #72 không thay điều này. L1 không chứng minh engine/L3 | TV3 + TV5 cho endpoint; TV3 + Infra cho Compose packaging | `PENDING_APPROVAL`; chưa duyệt endpoint, contract hoặc bật engine trong Compose | Không có approval evidence tìm thấy; xem [ocr-runtime-readiness-v1.md](ocr-runtime-readiness-v1.md); PR #71 không có review/comment; `a2e8796` giữ pending | Chưa có |

## 14. Phụ thuộc theo thành viên

| Thành viên | Ảnh hưởng | Cần làm |
|---|---|---|
| TV1 (optimizer) | Service Python không nhận danh tính người dùng và không đổi. Quyền `plan:create` vận hành vẫn là tương lai; nghiên cứu hiện có POST riêng và cần D2 chốt `research:plan:create`, không gộp với read; phạm vi idempotency của kế hoạch có thể gắn với người dùng (TV5 chốt). | Không có việc trước D1–D2. Xác nhận không cần thông tin người dùng trong hợp đồng F5. |
| TV2 (dữ liệu) | Không đổi dữ liệu, `data/source_registry.csv` hay quy tắc nguồn. D2 quyết định ai được sửa danh mục, lô hoặc import bằng các quyền tách biệt được đề xuất; dữ liệu nghiên cứu TV2 vẫn chỉ đọc. | Góp ý D2 (ai được ghi danh mục) và D7 (nhãn dữ liệu). |
| TV3 (OCR) | Service OCR không nhận danh tính. Cần runtime có engine cho demo và có thể thêm endpoint mức engine (D9). | Duyệt D9 và cách đóng gói ở [ocr-runtime-readiness-v1.md](ocr-runtime-readiness-v1.md). |
| TV4 (BA/UAT) | F14 đang Optional; `OQ-17`, `FR-F14-01`, `TC022` cần cập nhật theo quyết định. | Chủ trì D1, D2, D8; viết ca UAT từ mục 18. |
| TV5 (backend) | Sở hữu module auth, lược đồ, guard, audit và controller EIR cho trình duyệt. | Duyệt D3–D6, D8, D9; triển khai M2/M3/M5 sau M1. |
| TV6 (frontend) | Đổi API client, đăng nhập và luồng EIR sau khi backend sẵn sàng. | Góp ý D5; triển khai M4 sau contract Backend. |

## 15. Giai đoạn triển khai đề xuất (chỉ sau khi duyệt)

| Mốc | Nội dung đề xuất | Điều kiện và owner |
|---|---|---|
| M1 | Contract, scope, mapping A1–A4 → quyền, resource scope, upload/review separation, policy dữ liệu và topology | Owner/approvers ghi final decision, reference và ngày cho từng D1–D9; TV4 điều phối, TV5/TV6/TV2/TV3/Infra duyệt đúng phạm vi. Hiện 0/9: chỉ được review proposal, chưa bắt đầu auth implementation hoặc mở ghi |
| M2 | Backend sessions/authentication và migration user/session/roles sau feature flag false mặc định | TV5; chỉ sau M1, D3–D6 đủ rõ (bao gồm CSRF issuance, lifetime, password/throttle, cookie profile); DB dùng một lần cho test |
| M3 | RBAC/default deny trên từng action và resource; giữ local-demo/dev-token/research boundaries riêng | TV5; tests missing session/permission/CSRF/Origin trước service; không tự mở operational plans, không nới peer guard để hỗ trợ proxy |
| M4 | Frontend authenticated session, login/logout/expiry, CSRF memory và capability ∩ permission | TV6 + TV5; không token/credential trong bundle/storage, không nhầm demo_preview là authenticated |
| M5 | Verified EIR actor từ session, cùng transaction với confirm/reject | TV5 + TV4; D3/D7/D8, giữ snapshot/revision/409/rollback, local-demo vẫn synthetic/unverified, không chuyển đổi JSON store hoặc sửa audit cũ |
| M6 | E2E security regression và UAT độc lập | TV4/TV5/TV6, TV3 cho OCR L3; tài khoản/tài liệu synthetic, DB dùng một lần; không có false success/provenance, cả negative cases và concurrency đều đạt trước mở tính năng |

PR tài liệu có thể đưa ra review độc lập ngay, nhưng **chưa đủ điều kiện merge theo điều kiện approval hiện ghi ở PR #71 hoặc triển khai F14**. Cập nhật status/`AGENTS.md` chỉ khi có approval tham chiếu được; không suy approval từ CI xanh, merge #72/#74 hay yêu cầu đồng bộ tài liệu. Không request/fabricate approval trong lần đồng bộ này.

## 16. File dự kiến thay đổi (sau khi duyệt)

Backend (TV5): `prisma/schema.prisma` và migration mới; `src/auth/` (`auth.module`, `auth.controller`, `auth.service`, `password-hasher`, `session.repository`, `session-auth.guard`, `origin.guard`, `csrf.guard`, `permission.guard`, `require-permission.decorator`, `current-actor.decorator`) kèm spec; `src/eir-workflow/eir-browser-mutation.controller.ts`; `src/eir-persistence/eir-lifecycle.service.ts` và `eir-persistence.repository.ts` (nhận actor đã xác minh); `src/capabilities/capabilities.controller.ts`; `src/config/environment.ts`; `src/setup.ts`; `src/main.ts`; `.env.example`; `test/` e2e cho auth và EIR.

Frontend (TV6): `src/api/client.ts`, `src/api/auth.ts` (mới), `src/context/authSession.ts`, `src/pages/LoginPage.tsx`, `src/utils/eirUploadAvailability.ts`, `src/components/eir/EirWorkspace.tsx`, `src/components/eir/LiveEirHistory.tsx`, `vite.config.ts` (proxy, nếu chọn D5), `Dockerfile` và cấu hình nginx (nếu chọn D5), `tests/`.

Tài liệu: tài liệu này chuyển thành hợp đồng `v1` sau khi duyệt; BA-TV4 (`OQ-17`, `TC022`); nhật ký quyết định trong `AGENTS.md`.

## 17. Kiểm thử hồi quy và bảo mật bắt buộc

- Đơn vị: băm và kiểm mật khẩu; tạo, xoay, hết hạn và thu hồi phiên; so sánh CSRF an toàn về thời gian; mỗi guard từ chối khi thiếu điều kiện.
- Tích hợp tương lai (PostgreSQL `*_test` dùng một lần): đăng nhập, đăng xuất, hết hạn; audit ghi `verified` với đúng `actorId`; route dev-token vẫn ghi `unverified`.
- Bảo mật profile F14: mọi route có phiên được bảo vệ trả 401 khi ẩn danh và 403 khi thiếu quyền, thiếu CSRF hoặc sai Origin; cookie có `HttpOnly` và `SameSite=Strict`; quét bundle frontend không có `EIR_UPLOAD_DEV_TOKEN`, `x-eir-upload-token` hay mật khẩu; không có gì ngoài tùy chọn giao diện trong storage; `/capabilities` không lộ dữ liệu người dùng.
- Hồi quy #72/#74: local-demo thiếu path từ chối startup, không PostgreSQL fallback; cùng store process thứ hai fail closed; JSON sai không bị ghi đè; real label bị từ chối; F3 actor unverified và F10 SYNTHETIC. Research read=true/write=false chỉ cho GET synthetic đã kiểm manifest, POST vẫn 403; read=false/write=false fail closed; missing/null/unapproved Origin và spoofed proxy headers không mở quyền. Local-only endpoints vẫn từ chối NAT/proxy/LAN; F14 không âm thầm nới guard này.
- Hồi quy: route dev-token vẫn 404 khi tắt cờ, 401 khi thiếu token, chỉ nhận loopback; `CATALOG_WRITES_ENABLED` giữ hành vi chặn mặc định; khi `AUTH_ENABLED=false` mọi hành vi hiện tại không đổi.

## 18. Tiêu chí nghiệm thu E2E trên trình duyệt (tương lai)

Môi trường: PostgreSQL `*_test` dùng một lần, OCR đạt L3, tài khoản synthetic tạo ngẫu nhiên mỗi lần chạy, phiếu từ `tools.synth_eir` (seed 20261114) và `services/ocr/tests/fixtures`. Không dùng DB demo, không dùng tài liệu thật.

Luồng chính, mỗi bước kiểm cả giao diện lẫn request mạng:

1. Người vận hành đăng nhập → cookie `HttpOnly`, `GET /auth/session` trả quyền.
2. Chọn phiếu → xem trước cục bộ, chưa có request ghi.
3. Upload có quyền → đúng một `POST /api/v1/eir-documents` kèm CSRF; nút bị khóa trong lúc gửi.
4. OCR xử lý → trạng thái "đang xử lý", không có trường giả.
5. Hiển thị trường trích xuất cạnh bản xem trước, khớp ground truth.
6. Kiểm tra lại dữ liệu → `validate` trả lỗi/gợi ý thật.
7. Xác nhận hoặc từ chối khi có `eir:review`.
8. Audit ghi `actorVerification=verified`, `actorId` đúng người dùng.
9. Lịch sử hồ sơ đã lưu hiển thị bản ghi mới qua `?document=`.

| Ca âm bắt buộc | Kỳ vọng |
|---|---|
| Upload ẩn danh | 401, không tạo bản ghi |
| Vai trò không có `eir:upload` / `eir:review` | 403, nút bị khóa kèm lý do |
| Thiếu CSRF hoặc sai Origin | 403 |
| Tệp sai định dạng (chữ đổi đuôi `.jpg`) | 415, không gọi OCR |
| Ảnh hỏng/cụt | 422 |
| OCR không khả dụng (engine thiếu hoặc tắt) | 503/502, không tạo kết quả giả |
| Container sai chữ số kiểm tra ISO 6346 | Lỗi chặn `ISO6346_CHECK_DIGIT`, không xác nhận được |
| Review trùng hoặc dữ liệu cũ | 409 |
| Phiên hết hạn giữa chừng | 401 → đăng nhập lại, không mất trạng thái đã lưu |
| Bất kỳ lỗi nào ở trên | Không có thông báo thành công |
| Audit | Actor đã xác minh; route dev-token vẫn `unverified` |

## 19. Kế hoạch tích hợp quyền tối thiểu — đề xuất chờ D2

Các tên quyền bổ sung ở mục 5 và bảng dưới chỉ để owner review, chưa là API contract hoặc grant mặc định. Không sửa access policy hiện tại bằng tài liệu này. Mọi quyền còn cần resource scope (toàn bộ hồ sơ hay chỉ được giao), và chính sách chống tự nâng quyền phải được chốt ở D2/D3.

| Vai trò BA | Bộ quyền tối thiểu đề xuất | Không tự cấp |
|---|---|---|
| A1 Điều phối viên | Đọc trong phạm vi; `eir:upload`, `eir:validate`, `shipment:write`; `shipment:import` và `research:plan:create` chỉ khi có nhu cầu và được cấp riêng | `eir:review`, `catalog:write`, `admin:users`, operational `plan:create` |
| A2 Đại diện ICD/sà lan | Mặc định đọc dữ liệu được phân công; nếu là reviewer độc lập, cấp riêng `eir:review` theo resource scope | Không upload+review cùng chứng từ mặc định; không mặc nhiên ghi catalog/lô/plans |
| A3 Quản trị | `admin:users` và/hoặc `catalog:write` theo phân công; quản trị tài khoản không tự thành reviewer | Không mặc nhiên có `eir:review`, quyền vận hành hoặc quyền tự cấp mọi role |
| A4 Cán bộ what-if | Đọc/báo cáo/so sánh evidence trong phạm vi; `research:calculate` chỉ khi D2 duyệt | Không `research:plan:create`, shipment/import/catalog write hoặc review |

Tách nhiệm vụ uploader/reviewer chưa có trong schema; muốn cấm tự duyệt cần uploader đáng tin cậy được lưu theo D3 và kiểm ở server, không chỉ disable nút. Những grant trên phải được nhóm điều chỉnh/duyệt; không tự đặt A2 là reviewer cuối cùng. Quyền operational `plan:create` không có endpoint hiện tại và nằm ngoài rollout F14 này cho tới contract riêng.

| Điểm tích hợp | Baseline phải giữ | Phần F14 tương lai cần duyệt |
|---|---|---|
| EIR upload | Local-demo file-store chỉ synthetic; dev-token không vào browser; file validation/admission giữ nguyên | Controller session mới tái dùng workflow, PostgreSQL explicit, permission + Origin + CSRF; không cho local-demo bypass authenticated profile |
| Confirm/reject/audit | Snapshot/revision/hash, 400/404/409, transaction + unique revision; legacy actor unverified | Session actor context nội bộ; object authorization; actor được insert cùng event, không sửa record cũ; reason/attempt hiển thị đúng |
| Catalog/lô/import | Default-deny, readiness TV2; dryRun không ghi, import thực atomic theo contract hiện có | Tách catalog/shipment/import permissions dù hiện chung flag; gate auth độc lập, không bật dev flag trên shared server để thay RBAC |
| Research scenarios/planning | Read/write tách riêng; pinned synthetic manifest; idempotency, validation/admission giữ nguyên | Chốt read resource scope và quyền tính/tạo; muốn shared/non-loopback phải có contract endpoint/guard được duyệt, không bỏ loopback của local routes; không đổi namespace idempotency âm thầm theo user |
| Frontend/capabilities | `authentication=none`, demo_preview, local capability không phải identity | Server session state và permissions; UI là capability ∩ session permission ∩ resource policy, Backend vẫn kiểm mỗi request; mất phiên/quyền fail closed |

## 20. Đối chiếu quyết định sau #72/#74

Mọi hàng dưới giữ `PENDING_APPROVAL` theo bảng mục 13 (không có reference/ngày phê duyệt mới). Các rủi ro là lý do cần chốt trước implementation, không phải kết luận code hiện tại đã bị khai thác.

| D | Tương thích hiện tại / điều chỉnh cần chốt | Phụ thuộc | Owner/approvers | Rủi ro nếu làm sai |
|---|---|---|---|---|
| D1 | Sessions phù hợp một NestJS/DB; vẫn chưa có module hoặc IdP. Quyết định scope và chọn session/OIDC chưa có evidence | BA Optional/OQ-17; D2–D6 | Cả nhóm, TV4 | Demo login bị coi là tài khoản thật; mở endpoint trước auth |
| D2 | Tách read/write #74 và local-demo #72 phải tồn tại riêng; đề xuất role/permission tối thiểu ở mục 19, chưa mapping được duyệt | D1, D3, resource scope, self-review | Cả nhóm, TV4, TV2 cho dữ liệu | Read flag mở write; admin tự có mọi quyền; đọc/sửa hồ sơ ngoài phạm vi |
| D3 | Schema mới phải tương thích EirReviewAudit hiện có; chọn uploader field/event, FK/retention và cách cấp CSRF; không dùng JSON store cho verified session | D2, D7, D8 | TV5 | Mất lịch sử, audit actor rời transaction, fallback DB sai môi trường |
| D4 | 30 phút/8 giờ chỉ gợi ý; chưa có password/throttle/expiry enforcement. Chốt reset/revocation và anti-enumeration | D1, D3, D6 | TV5 | Session fixation, brute force, tài khoản disabled vẫn có quyền |
| D5 | Main có parser multi-origin chung, chưa credentials/cookie/CSRF. Sửa cookie __Host Path=/; chốt hostname/proxy/TLS/CSRF issuance và dev profile | D1, D3, D6; Infra topology | TV5, TV6, Infra | Cookie bị browser bỏ, login CSRF, nới Origin/trusted proxy, lạm dụng local guard sau NAT |
| D6 | Chưa có auth module/dependency riêng. Chọn argon2id/cookie/security headers và phiên bản tương thích Node hiện có; không cài trong PR docs | D3–D5 | TV5 | Hash yếu, API package không khớp, mở supply-chain risk |
| D7 | Local-demo synthetic-only đã có, không phải approval dữ liệu thật/retention. Chốt controller có phiên, tệp gốc, PII và xóa dữ liệu | D2, D3, D8 | Cả nhóm, TV2 về provenance | Actor verified bị dùng để giả dữ liệu VERIFIED; rò rỉ PII hoặc mất chứng cứ |
| D8 | F3 đã có review timeline unverified; EirReviewAudit không phải lifecycle audit. Chốt actor context, visibility và bảo toàn transaction | D2, D3, D7 | TV5, TV4 | Tin actor browser, giả verified, sửa event cũ hoặc nhận nhầm F10 là audit |
| D9 | #72 thêm workflow/F10, không thêm L2 readiness hoặc Compose INSTALL_OCR. Health L1 không chứng minh JPEG/scan extraction; quan sát runtime cũ là lịch sử | TV3/Infra packaging; L3 cho M6 OCR | TV3 + TV5 cho endpoint; TV3 + Infra cho packaging | UI bật upload từ health/flag rồi lỗi 502/503 hoặc báo engine sẵn sàng giả |

Lần đồng bộ này chỉ sửa hai tài liệu của PR #71; main được nhập bằng merge bình thường. Source/runtime/schema của main không bị sửa bởi proposal, không có migration/seed/import/DB write hoặc thay đổi dịch vụ demo. Kết quả kiểm tra thực chạy, commit và CI được ghi trong mô tả PR; không biến số liệu lịch sử trong runbook OCR thành test mới.
