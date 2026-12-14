# F14 — Đề xuất xác thực phiên người vận hành v1

Trạng thái: **PROPOSED — 0/9 quyết định có bằng chứng phê duyệt; D1–D9 vẫn `PENDING_APPROVAL`**, kiểm tra ngày 14/12/2026. Không có thay đổi proposal nào được xem là quyết định cuối cùng. Không triển khai authentication code hoặc browser EIR mutation trước khi các phê duyệt bắt buộc được ghi nhận.

> **ĐỀ XUẤT TÀI LIỆU — CHƯA ĐƯỢC DUYỆT, CHƯA TRIỂN KHAI.** Đối chiếu PR #71 ngày 14/12/2026: không có review, issue comment hoặc inline review comment; `AGENTS.md` chưa ghi quyết định F14; commit `a2e8796` trên nhánh PR ghi D1–D9 là `PENDING_APPROVAL`. Không dùng phát biểu tổng thể rằng thiết kế đã thống nhất để suy ra phê duyệt cho từng quyết định. D1–D9 tiếp tục chờ bằng chứng của đúng owner.

Liên quan: [tv6-eir-browser-upload-gap-v1.md](tv6-eir-browser-upload-gap-v1.md) (thêm ở PR #70, vào `main` qua PR #69), [tv5-eir-workflow-api-v1.md](tv5-eir-workflow-api-v1.md), [tv5-eir-confirm-reject-audit-v1.md](tv5-eir-confirm-reject-audit-v1.md), BA `FR-F14-01`, `OQ-17`, `TC022`.

## 1. Hiện trạng (đã kiểm ngày 14/12/2026)

- Backend không có module xác thực, không có bảng người dùng hay phiên, không dùng cookie. CORS chỉ cho `FRONTEND_ORIGIN`, không bật `credentials`.
- Đăng nhập trên giao diện là `demo_preview` (`apps/frontend/src/context/authSession.ts`): chỉ lưu tên hiển thị trong sessionStorage/localStorage, không cấp quyền API nào.
- Upload và review EIR (`/eirs/extract`, `/eirs/workflow*`) chỉ mở ở development/test, chỉ nhận client loopback, cần token dev của người vận hành. Hợp đồng cấm đưa token này vào trình duyệt.
- `EirReviewAudit` đã có `actorId`, `actorVerification` (`verified | unverified`) và `actorSource`; hiện luôn ghi `NULL / unverified / local_demo`. `PhieuEir` chưa có cột người tải lên.
- `GET /capabilities` trả `authentication: "none"`, `eirBrowserMutations: false` (hằng số). Endpoint này và cờ chặn ghi danh mục (AUD-01) vào `main` qua PR #69 ngày 14/12/2026.
- BA: F14 là Optional, ma trận vai trò `PENDING_APPROVAL` (A1 điều phối viên, A2 đại diện ICD/sà lan, A3 quản trị, A4 cán bộ what-if).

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
| `catalog:write` | Ghi danh mục, lô hàng, import Excel |
| `plan:create` | Tạo kế hoạch |
| `admin:users` | Quản lý tài khoản |

Ánh xạ vai trò → quyền (A1–A4), việc người tải lên có được tự xác nhận phiếu của mình (tách nhiệm vụ) và việc trình duyệt được gửi nhãn dữ liệu nào là **quyết định của nhóm** (mục 13). Tài liệu này không đề xuất ma trận mặc định.

## 6. Upload có thẩm quyền

- Thêm controller **mới** cho trình duyệt, ví dụ `POST /api/v1/eir-documents`, dùng lại `EirWorkflowService`. Không sửa các route dev-token hiện có; chúng giữ nguyên guard loopback/token và chỉ dùng trong development/test.
- Chuỗi guard: `SessionAuthGuard` → `OriginGuard` → `CsrfGuard` → `PermissionGuard('eir:upload')` → admission hiện có (tối đa 2 request đồng thời, có thể thêm giới hạn theo người dùng).
- Kiểm tra tệp giữ nguyên: magic bytes, 10 MiB, PDF/JPEG/PNG, kiểu khai báo khớp nội dung, tệp chỉ nằm trong bộ nhớ.
- Ghi `PhieuEir.tai_len_boi` (cột mới, FK `nguoi_dung`) hoặc một sự kiện audit `uploaded`, tùy TV5 chọn.
- `dataLabel`: cho tới khi có chính sách lưu trữ dữ liệu thật, đề xuất trình duyệt chỉ được gửi `synthetic` (cần duyệt).
- Chống gửi trùng: tùy chọn header `Idempotency-Key` trong phạm vi người dùng; giao diện khóa nút khi đang gửi.

## 7. Review EIR có thẩm quyền

- `POST /api/v1/eir-documents/:id/validate` cần `eir:validate`; `confirm` và `reject` cần `eir:review`.
- Giữ nguyên trường chống xung đột: `expectedAttemptNumber`, `expectedSnapshotHash`, `expectedRevision`; dữ liệu cũ trả `409`.
- Client không bao giờ gửi danh tính người thực hiện; server lấy từ phiên.

## 8. Trường audit với actor đã xác minh

- Qua phiên: `actorId = nguoi_dung.id`, `actorVerification = verified`, `actorSource = session`.
- Qua route dev-token: giữ `NULL / unverified / local_demo`. Token không bao giờ được nâng thành danh tính.
- Thêm nhật ký đăng nhập (thành công, thất bại, đăng xuất, thu hồi) không chứa mật khẩu hay token.
- Hiện readback ẩn actor ID. Có hiển thị tên người duyệt cho người dùng khác hay không là quyết định cần duyệt.

## 9. Bảo vệ CSRF và phiên

- Cookie: `HttpOnly`, `SameSite=Strict`, `Path=/api`. Khi chạy HTTPS dùng tên `__Host-bl_session` với `Secure`. Chạy HTTP loopback chỉ cho phép ở `development/test`.
- Mọi method không an toàn cần: cookie phiên hợp lệ, header `X-CSRF-Token` khớp `csrf_hash` của phiên (synchronizer token), và `Origin` đúng `FRONTEND_ORIGIN`. Đăng nhập cũng kiểm `Origin` để tránh login CSRF.
- Đề xuất cùng origin: nginx (Docker) và Vite dev proxy chuyển `/api` sang NestJS, để cookie là first-party và không cần CORS kèm credentials. Nếu giữ khác cổng, CORS phải dùng origin chính xác với `credentials: true`, không wildcard.
- Thêm header bảo mật (`Cache-Control: no-store` cho auth, `X-Content-Type-Options`, CSP cho frontend); việc dùng `helmet` là phụ thuộc mới cần duyệt.

## 10. Xác thực an toàn trên trình duyệt

- `apiClient` gửi `credentials: 'include'` và gắn CSRF token từ bộ nhớ cho method không an toàn. Không đọc hay ghi token vào storage.
- Đăng nhập demo vẫn tồn tại, được gắn nhãn rõ và không có quyền server. Chế độ "Backend" chỉ có quyền khi `GET /auth/session` trả phiên thật.
- Giao diện chỉ báo thành công sau phản hồi 2xx từ server; không có thông báo giả.

## 11. Khám phá năng lực

- `GET /capabilities` (công khai, không theo người dùng): `authentication: "none" | "session"`; `eirBrowserMutations` chỉ `true` khi `AUTH_ENABLED=true` **và** `EIR_BROWSER_MUTATIONS_ENABLED=true`. Server từ chối khởi động nếu bật cờ sau mà không bật cờ trước.
- Quyền theo người dùng lấy từ `GET /auth/session.permissions`.
- Frontend: `resolveEirBrowserUpload` chỉ mở khi `capabilities.eirBrowserMutations === true` **và** phiên có `eir:upload`. Thiếu bất kỳ điều kiện nào thì giữ khóa kèm lý do cụ thể.

## 12. Xử lý lỗi

| HTTP | Mã | Khi nào | Giao diện |
|---|---|---|---|
| 401 | `AUTH_REQUIRED` / `AUTH_SESSION_EXPIRED` | Không có hoặc hết phiên | Về trang đăng nhập, giữ route |
| 401 | `AUTH_INVALID_CREDENTIALS` | Sai tài khoản/mật khẩu | Thông báo chung, không nói trường nào sai |
| 403 | `AUTH_CSRF_INVALID` / `AUTH_ORIGIN_NOT_ALLOWED` | Thiếu/sai CSRF hoặc Origin | Yêu cầu tải lại trang |
| 403 | `AUTH_PERMISSION_DENIED` | Thiếu quyền | Nêu quyền còn thiếu |
| 429 | `AUTH_RATE_LIMITED` | Đăng nhập sai quá ngưỡng | Báo thời gian chờ |
| 404 | (giữ nguyên) | Cờ tắt | Tính năng không khả dụng |
| 409/413/415/422/502/503/504 | Mã EIR hiện có | Dữ liệu cũ, tệp sai, OCR lỗi | Thông báo nghiệp vụ tiếng Việt |

## 13. Quyết định và phê duyệt

`Final decision` ghi trạng thái ra quyết định hiện tại, không biến phương án đề xuất thành quyết định đã chốt. Bằng chứng đã kiểm tra: không có review/comment ở PR #71; không có mục F14 trong nhật ký `AGENTS.md`; commit `a2e8796` giữ tất cả mục ở trạng thái pending. Đây là kiểm kê bằng chứng tìm thấy, không phải khẳng định rằng chưa từng có trao đổi ở nơi khác. Mỗi mục chỉ chuyển sang `APPROVED` khi có tham chiếu xác minh được từ owner/nhóm được yêu cầu.

| # | Nội dung cần quyết định | Phương án trong proposal (chưa duyệt) | Decision owner / approvers bắt buộc | Final decision | Approval evidence / reference | Ngày duyệt |
|---|---|---|---|---|---|---|
| D1 | F14 còn Optional hay vào phạm vi; chọn backend session hay OIDC | Giữ F14 Optional cho tới khi duyệt; nếu làm, ưu tiên session do Backend quản lý | Cả nhóm; TV4 cập nhật BA (`OQ-17`, `FR-F14-01`) | `PENDING_APPROVAL`; chưa chốt phạm vi hoặc phương án | Không có approval evidence tìm thấy; PR #71 không có review/comment; `AGENTS.md` chưa ghi D1; `a2e8796` giữ pending | Chưa có |
| D2 | Ma trận A1–A4 → quyền và tách nhiệm vụ upload/review | Không đặt ma trận mặc định; nhóm phải chốt quyền và xung đột nhiệm vụ | Cả nhóm, TV4; TV2 góp ý quyền ghi catalogue/dữ liệu | `PENDING_APPROVAL`; chưa có ma trận được duyệt | Không có approval evidence tìm thấy; tham chiếu kiểm tra chung ở đầu bảng; BA vẫn ghi F14 `PENDING_APPROVAL` | Chưa có |
| D3 | Schema user/session/roles; uploader lưu ở `PhieuEir` hay audit event | Chưa chọn giữa cột uploader và event `uploaded` | TV5 | `PENDING_APPROVAL`; chưa chốt schema hoặc cách lưu actor upload | Không có approval evidence tìm thấy; PR #71 không có review/comment; `a2e8796` giữ pending | Chưa có |
| D4 | Idle/absolute session expiry, login throttling và password policy | `30 phút` idle / `8 giờ` absolute chỉ là gợi ý; ngưỡng throttling và password policy chưa chọn | TV5 | `PENDING_APPROVAL`; chưa có giá trị/policy cuối cùng | Không có approval evidence tìm thấy; tham chiếu kiểm tra chung ở đầu bảng | Chưa có |
| D5 | Same-origin proxy hay cross-origin CORS với credentials | Same-origin được đề xuất; chưa chọn topology triển khai | TV5, TV6, Infra | `PENDING_APPROVAL`; chưa chốt | Không có approval evidence tìm thấy; tham chiếu kiểm tra chung ở đầu bảng | Chưa có |
| D6 | Thư viện password/cookie/security headers | `argon2` hoặc tương đương, `cookie-parser`, có thể `helmet`; chưa chọn dependency | TV5 | `PENDING_APPROVAL`; chưa duyệt package/dependency | Không có approval evidence tìm thấy; tham chiếu kiểm tra chung ở đầu bảng | Chưa có |
| D7 | Nhãn dữ liệu browser gửi, lưu trữ và thời hạn giữ tệp gốc | Chỉ cho browser gửi `synthetic` là đề xuất; retention chưa xác định | Cả nhóm; cần chốt yêu cầu riêng tư theo Nghị định 13 | `PENDING_APPROVAL`; chưa có policy nhãn/retention | Không có approval evidence tìm thấy; tham chiếu kiểm tra chung ở đầu bảng | Chưa có |
| D8 | Có hiển thị danh tính reviewer trong lịch sử hay không | Chưa quyết định; actor ID hiện bị ẩn trong readback | TV5, TV4 | `PENDING_APPROVAL`; chưa chốt | Không có approval evidence tìm thấy; tham chiếu kiểm tra chung ở đầu bảng | Chưa có |
| D9 | OCR engine readiness endpoint và runtime packaging | Endpoint L2 là đề xuất; `INSTALL_OCR` mặc định false; cần phân biệt L1 health với L3 document smoke test | TV3 + TV5 cho endpoint; TV3 + Infra cho Compose packaging | `PENDING_APPROVAL`; chưa duyệt endpoint, contract hoặc bật engine trong Compose | Không có approval evidence tìm thấy; xem [ocr-runtime-readiness-v1.md](ocr-runtime-readiness-v1.md); PR #71 không có review/comment; `a2e8796` giữ pending | Chưa có |

## 14. Phụ thuộc theo thành viên

| Thành viên | Ảnh hưởng | Cần làm |
|---|---|---|
| TV1 (optimizer) | Service Python không nhận danh tính người dùng và không đổi. Quyền `plan:create` sẽ là điều kiện cho API tạo kế hoạch công khai sau này; phạm vi idempotency của kế hoạch có thể gắn với người dùng (TV5 chốt). | Không có việc trước D1–D2. Xác nhận không cần thông tin người dùng trong hợp đồng F5. |
| TV2 (dữ liệu) | Không đổi dữ liệu, `data/source_registry.csv` hay quy tắc nguồn. Quyền `catalog:write` (D2) quyết định ai được sửa danh mục/lô trên Backend; dữ liệu nghiên cứu TV2 vẫn chỉ đọc. | Góp ý D2 (ai được ghi danh mục) và D7 (nhãn dữ liệu). |
| TV3 (OCR) | Service OCR không nhận danh tính. Cần runtime có engine cho demo và có thể thêm endpoint mức engine (D9). | Duyệt D9 và cách đóng gói ở [ocr-runtime-readiness-v1.md](ocr-runtime-readiness-v1.md). |
| TV4 (BA/UAT) | F14 đang Optional; `OQ-17`, `FR-F14-01`, `TC022` cần cập nhật theo quyết định. | Chủ trì D1, D2, D8; viết ca UAT từ mục 18. |
| TV5 (backend) | Sở hữu module auth, lược đồ, guard, audit và controller EIR cho trình duyệt. | Duyệt D3–D6, D8, D9; triển khai giai đoạn 1–3. |
| TV6 (frontend) | Đổi API client, đăng nhập và luồng EIR sau khi backend sẵn sàng. | Góp ý D5; triển khai giai đoạn 4. |

## 15. Giai đoạn triển khai đề xuất (chỉ sau khi duyệt)

| Giai đoạn | Nội dung | Điều kiện chuyển tiếp |
|---|---|---|
| 0 | Owner và approvers ghi quyết định cụ thể cho D1–D9; chỉ khi được duyệt mới cập nhật trạng thái và nhật ký `AGENTS.md`, rồi chuyển proposal thành contract v1 | Có tham chiếu approval xác minh được cho từng D; quyết định D9 cần đủ TV3/TV5, thêm Infra cho thay đổi Compose; không dùng phát biểu "design settled" thay cho các approvals. Trước đó giữ toàn bộ mutation EIR khóa và không bắt đầu implementation |
| 1 | Backend: lược đồ, tài khoản, phiên, CSRF/Origin, `/auth/*` sau cờ `AUTH_ENABLED=false` mặc định | Test đơn vị và tích hợp trên DB `*_test` đạt; hành vi hiện tại không đổi khi cờ tắt |
| 2 | Audit ghi actor đã xác minh; route dev-token vẫn `unverified` | Test audit đạt |
| 3 | Controller EIR cho trình duyệt có guard quyền; `/capabilities` phản ánh cờ | Ca âm 401/403/CSRF/Origin đạt |
| 4 | Frontend: đăng nhập thật, API client có cookie và CSRF, mở upload/review theo quyền | Quét bundle không có bí mật; test giao diện đạt |
| 5 | Nghiệm thu E2E trên trình duyệt (mục 18) với OCR đạt L3 | Toàn bộ luồng chính và ca âm đạt trên DB dùng một lần |

## 16. File dự kiến thay đổi (sau khi duyệt)

Backend (TV5): `prisma/schema.prisma` và migration mới; `src/auth/` (`auth.module`, `auth.controller`, `auth.service`, `password-hasher`, `session.repository`, `session-auth.guard`, `origin.guard`, `csrf.guard`, `permission.guard`, `require-permission.decorator`, `current-actor.decorator`) kèm spec; `src/eir-workflow/eir-browser-mutation.controller.ts`; `src/eir-persistence/eir-lifecycle.service.ts` và `eir-persistence.repository.ts` (nhận actor đã xác minh); `src/capabilities/capabilities.controller.ts`; `src/config/environment.ts`; `src/setup.ts`; `src/main.ts`; `.env.example`; `test/` e2e cho auth và EIR.

Frontend (TV6): `src/api/client.ts`, `src/api/auth.ts` (mới), `src/context/authSession.ts`, `src/pages/LoginPage.tsx`, `src/utils/eirUploadAvailability.ts`, `src/components/eir/EirWorkspace.tsx`, `src/components/eir/LiveEirHistory.tsx`, `vite.config.ts` (proxy, nếu chọn D5), `Dockerfile` và cấu hình nginx (nếu chọn D5), `tests/`.

Tài liệu: tài liệu này chuyển thành hợp đồng `v1` sau khi duyệt; BA-TV4 (`OQ-17`, `TC022`); nhật ký quyết định trong `AGENTS.md`.

## 17. Kiểm thử hồi quy và bảo mật bắt buộc

- Đơn vị: băm và kiểm mật khẩu; tạo, xoay, hết hạn và thu hồi phiên; so sánh CSRF an toàn về thời gian; mỗi guard từ chối khi thiếu điều kiện.
- Tích hợp (PostgreSQL `*_test` dùng một lần): đăng nhập, đăng xuất, hết hạn; audit ghi `verified` với đúng `actorId`; route dev-token vẫn ghi `unverified`.
- Bảo mật: mọi route ghi trả 401 khi ẩn danh và 403 khi thiếu quyền, thiếu CSRF hoặc sai Origin; cookie có `HttpOnly` và `SameSite=Strict`; quét bundle frontend không có `EIR_UPLOAD_DEV_TOKEN`, `x-eir-upload-token` hay mật khẩu; không có gì ngoài tùy chọn giao diện trong storage; `/capabilities` không lộ dữ liệu người dùng.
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
