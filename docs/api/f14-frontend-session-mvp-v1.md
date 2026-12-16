# F14 M4 — Frontend session MVP trên giao diện TV6

> **Ghi chú 16/12/2026 (BA 0.6):** tài liệu này là hồ sơ lịch sử của code `f14-mvp-rbac.v2`. OCR_UPLOADER, EIR_REVIEWER, CATALOG_EDITOR, SHIPMENT_EDITOR là role kỹ thuật cũ, ánh xạ sang PLANNER, PLANNER (người confirm khác người upload), ADMIN, PLANNER theo [bảng ánh xạ BA mục 6.14](../ba/BA-TV4.md). Phân quyền nghiệp vụ chốt 3 role ADMIN/PLANNER/VIEWER; hợp nhất code là IMPLEMENTATION_PENDING. Nội dung bên dưới giữ nguyên.

Baseline main `fa8a48ff32dc681961c195e158066429a5a5446e`: #75 TV6, #76 M2 và #77 M3 đã merge. [D1–D9](../decisions/f14-mvp-implementer-decisions-v1.md) vẫn là IMPLEMENTER_DECIDED, không tự đổi thành team/owner approval. M4 không hoàn tất F14 và không triển khai M5/M6.

## Luồng xác thực thực

| Endpoint dưới /api/v1/auth | Sử dụng Frontend |
|---|---|
| POST /login | JSON username/password thật, X-F14-Client: browser-v1, credentials=include; Backend chuẩn hóa username và kiểm mật khẩu |
| GET /session | Khôi phục phiên khi mở/tải lại ứng dụng, sau khi capability authentication=session được xác nhận |
| GET /me + GET /csrf | Nút Kiểm tra phiên; đối chiếu CSRF của cùng phiên, mismatch phải fail closed |
| POST /logout | CSRF header từ memory, cookie HttpOnly tự gửi; chỉ hoàn tất sau server 204 |

Session state tách loading/anonymous/authenticated/expired/unavailable/error/demo_preview. User ID, displayName, roles và permissions lấy từ response hợp lệ; không lấy từ input login hoặc localStorage. Parser fail closed với malformed identity, role/permission lạ, CSRF hoặc expiry sai. Cookie opaque vẫn HttpOnly; Frontend không đọc raw session token. CSRF chỉ trong memory của tab; không ghi password, bearer hoặc CSRF vào localStorage/sessionStorage/VITE_*.

401 của session/business auth xóa verified identity/permissions/CSRF và yêu cầu đăng nhập lại. Login thất bại, 400/403/429/5xx và network errors không tạo false success. 403 CSRF xóa token dùng để ghi và yêu cầu kiểm tra phiên; không tự replay mutation. Nếu logout thất bại, giao diện cảnh báo server chưa xác nhận và cookie có thể còn hiệu lực, không tuyên bố đã revoke.

BroadcastChannel chỉ gửi thông báo session-changed/session-activity, không gửi danh tính/token. Refresh metadata do activity/focus không toggle quyền tạm thời để tránh tái kích hoạt POST effects; không replay mutation. Notification đến khi restore đang bận được queue và kiểm lại sau; phản hồi async cũ không được ghi đè quyết định mới. Focus và hoạt động authenticated kiểm lại phiên; timer một lần loại quyền tại idle/absolute expiry, không heartbeat để kéo dài phiên. Backend tiếp tục là nơi quyết định expiry/revocation.

Nút Trải nghiệm bản Demo chỉ mở simulation; danh tính luôn “Chưa xác minh”, không có quyền Backend. Không còn kiểm tra admin/password Demo hoặc khôi phục identity từ browser storage. UI preference dataMode vẫn có thể lưu, không phải credential. Ghi nhớ đăng nhập giả được thay bằng giải thích vòng đời cookie do Backend quản lý.

## Quyền, capabilities và gates

Quyền hiển thị = session permission hợp lệ ∩ capability Backend ∩ gate nghiệp vụ. Loading/error/missing capability hoặc CSRF đều fail closed. Frontend không thay authorization server-side trong [M3](f14-business-rbac-mvp-v1.md).

- ADMIN không có blanket business write. Catalog/Shipment/Excel import và generic operational plan:create vẫn chưa được cấp quyền trong registry M3.
- PLANNER chỉ có research:calculate/research:plan:create; vẫn cần các research capabilities/flags, direct loopback/Origin và provenance/admission/resource validation của Backend. Read-only scenarios không yêu cầu quyền ghi.
- OCR_UPLOADER tách khỏi EIR_REVIEWER. EIR Backend upload/validate/review tiếp tục khóa đến M5, kể cả khi capability hoặc role báo có quyền. Shortcut tự tạo/xác nhận fixture F10 chưa có permission trong M3 và vẫn bị khóa.
- Simulation chỉ thay đổi store trong trình duyệt, có nhãn mock/synthetic; không phải write Backend hoặc phê duyệt vận hành. F3 read history và F10 reads giữ nguồn dữ liệu/actor cũ; login không nâng provenance hay actor legacy thành verified.

Không bật bất kỳ write flag, developer token hoặc endpoint mới. F4 options/calculation, F5 create, legacy optimizer panel, Catalog/Shipments/import và EIR controls dùng gate tương ứng; UI không gửi POST nghiệp vụ khi không được phép.

## Topology được hỗ trợ

Local HTTP: Vite bind 127.0.0.1 (mặc định 5173), NestJS bind 127.0.0.1 (mặc định 3000). VITE_API_BASE_URL=http://127.0.0.1:3000/api/v1. Không dùng Vite proxy; browser kết nối trực tiếp Backend, giữ peer/Origin thật và không cần trust proxy headers. Cùng hostname 127.0.0.1, không trộn localhost.

Backend trên DB test riêng đã migrate: AUTH_ENABLED=true, AUTH_COOKIE_PROFILE=loopback_http, AUTH_PUBLIC_ORIGIN và FRONTEND_ORIGINS bằng exact Vite origin. Dùng hai key auth độc lập theo [M2](f14-backend-session-mvp-v1.md); tuyệt đối không đưa key Backend vào VITE_*. HTTP cookie profile chỉ cho isolated development/test, không hạ production policy.

Client gửi credentials=include cho auth và phiên authenticated. Khi Backend không có auth, public/read-only cross-origin requests dùng same-origin credentials mode để không làm hỏng các API CORS cũ vốn không bật credentialed CORS. Capability authentication=none không được fallback thành danh tính Demo đã xác thực.

HTTPS deployment tương lai dùng explicit VITE_API_BASE_URL=/api/v1 và same-origin TLS topology đã review. Backend giữ __Host-/Secure/HttpOnly/Strict cookie, exact Origin và CSRF; M4 không đổi chúng. HTTPS_BROWSER_NOT_TESTED trong tác vụ này; HTTP loopback Chrome không chứng minh production HTTPS readiness.

## Kiểm thử và phạm vi còn lại

Frontend: npm ci; npm run lint; npm run typecheck; npm run build; npm test. Full test runner được thêm vào CI; cài Backend dependencies cùng lockfile trước vì các contract tests hiện có import pg/shared adapters. Không thêm test dependency hoặc bỏ gated live tests.

Kiểm thử thực tế xem [validation](f14-m4-validation.md). Mọi migration/import/bootstrap/revoke/expiry test dùng PostgreSQL disposable, không DB demo. Source templates chỉ có địa chỉ/cờ, không credential hoặc tài khoản mặc định.

M5 còn cần verified EIR actor/resource/self-review integration trong transaction, không backfill legacy actors. M6 còn cần full security E2E và production HTTPS/browser topology, các browser khác, tải/concurrency và dependency remediation. OCR engine readiness vẫn độc lập theo D9; Demo OCR không chứng minh engine thật hoạt động. PR này không deploy hoặc mở production data.
