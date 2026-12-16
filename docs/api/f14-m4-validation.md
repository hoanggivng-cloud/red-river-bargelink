# F14 M4 — validation local 15/12/2026, Asia/Ho_Chi_Minh

Baseline main `fa8a48ff32dc681961c195e158066429a5a5446e`; merge #75 `fa8a48f`, #76 `842b948`, #77 `5de50c3` đã đối chiếu metadata và Git. Implementation commit `78707f1247b0b85bf9829a69bd337e0fc4db7154`. Nhánh feature/f14-frontend-session-mvp, clone riêng; không deploy live.

## Kết quả thực chạy

| Kiểm tra | PASS | FAIL | SKIP |
|---|---:|---:|---:|
| Frontend full npm test, Node 24 | 192 | 0 | 14 |
| Backend M2/M3 PostgreSQL suites | 52 | 0 | 0 |

Không cộng các lượt chạy chồng nhau. Backend gồm auth 31 và business authorization 21. 14 Frontend skips là các live/optimizer/database/browser opt-in có sẵn; các ca auth M4 mới đều chạy. CI Frontend được bổ sung npm test và cài Backend dependencies dùng bởi contract tests; không tắt assertion hoặc tự enable gate để chạy live tests.

- Frontend lint/typecheck/build và Backend lint/typecheck/build: PASS. Backend full Jest không chạy local trong tác vụ M4; relevant PostgreSQL auth/business suites đã chạy. GitHub CI phải kiểm riêng trên published head.
- git diff --check và local documentation link validation: PASS.
- Không thêm dependency; package.json chỉ bổ sung script test. Không đổi migration/schema, dataset hoặc Backend source. Login asset, typography index.css, Dashboard, Shipments page và transport map/isometric implementations giữ nguyên bytes baseline.

## Chrome thật và API

Chrome 158.0.8127.108, profile riêng, Vite 127.0.0.1:5198 → NestJS trực tiếp 127.0.0.1:3352. Test process tự dừng sau khi hoàn tất; không thay live 5188/3312 hoặc 5173/3000.

11 nhóm browser assertions cuối cùng PASS: login sai/đúng; dashboard live; direct-loopback credentialed CORS và HttpOnly cookie; refresh restoration; F2/F5/F3 desktop 1440/mobile 390; hai tab giữ CSRF và nhận logout; CSRF 403 không replay và manual me/csrf verification; cả năm roles; server-side idle expiry/revocation; explicit Demo unverified, Mock EIR và map 3D/remount/logout.

- Login 200, session/me/csrf 200 và logout 204 thực qua NestJS/PostgreSQL. Sai credentials/expired/revoked 401 và CSRF sai 403 là negative cases dự kiến. Access-Control-Allow-Origin khớp exact http://127.0.0.1:5198, Allow-Credentials=true. Cookie bl_session_dev HttpOnly/Strict/Path=/, Secure=false chỉ profile HTTP loopback; JavaScript không đọc được cookie.
- F2 có 671 synthetic shipments, pagination và search đổi đúng hàng. F5 Backend có 30 scenarios, 19 ADMITTED/11 REJECTED; HYB_MEDIUM_WET_R3 26 lô/53 container/87 TEU; rejected không nhận solver result giả. Create/save giữ disabled với mọi role vì write capability=false.
- F3 read history empty state đúng (DB này không có EIR); upload/review Backend khóa đến M5. Mock EIR chỉ thay store trình duyệt, không OCR engine thật. F10 capability tắt thì hiện unavailable view, không có shortcut ghi khả dụng; không bật local-demo để làm test xanh.
- Dashboard, login, F2/F5/F3/F10 và map kiểm ở 390/1440 không document overflow. Map existing TV6 hiển thị 3 phương tiện isometric trên dữ liệu mô phỏng, chuyển trang/mount lại/logout không exception; không thêm geometry hoặc phê duyệt vận hành.
- Cuối matrix: 0 Runtime exceptions, 0 console.error, 0 failed network requests ngoài các HTTP auth negative đã liệt kê; 0 business POST/PATCH/DELETE. Không lưu password/session/CSRF vào localStorage/sessionStorage. [Tóm tắt JSON đã loại secret](../evidence/f14-m4/browser-local-results.json).

Các lượt harness trước có lỗi selector escaping, chờ reload còn đọc document cũ, chọn sai EIR tab mặc định, trạng thái menu và giả định F10 controls hiện khi capability tắt; đã sửa harness theo actual routing/DOM, giữ các yêu cầu phủ định. Một lượt lặp CDP timeout không được tính PASS; dùng Chrome profile mới và lượt cuối toàn bộ matrix PASS. Browser trace/private fixtures/screenshots nằm ngoài repo, không commit cookies/credentials. Không báo các lượt lỗi là thành công.

## Database và isolation

Container disposable riêng 127.0.0.1:55444, DB bargelink_tv2_live_f14_m4_test; DB bargelink_f14_m4_regression_test riêng cho Jest để không xóa session browser. Complete chain 10 migrations và ba documented TV2 importers đã chạy chỉ ở đây. Research import replay trả imported=0/skipped=30.

Counts: 30 scenarios, 671 shipments, 1666 containers, 2694 TEU, 90 trips, 2774 synthetic tariffs, 0 plans, 0 EIR documents/review audits. Fingerprints của 8 business tables trước/sau browser giữ nguyên; chỉ auth/session/security-event fixtures được ghi. Không migrate/import hoặc ghi accepted DB 55434/research DB 55439. Live F14 checkout, PROJECT_MEMORY.md và hash 48 excluded files được đối chiếu giữ nguyên.

## Giới hạn

HTTPS_BROWSER_NOT_TESTED; không nghiệm thu production cookie/topology qua HTTP tests. Chưa thử Edge/Firefox, tải/concurrency đầy đủ hoặc một lượt authenticated solver/plan thành công vì write flags vẫn tắt. Các dependency advisory nền của M2/M3 chưa được xử lý ở PR Frontend này. M5 verified EIR actor/resource/self-review và M6 full security E2E còn riêng; không claim F14 hoàn chỉnh hoặc production readiness. Merge vẫn cần independent review và CI current head; không merge/auto-merge/deploy trong tác vụ này.
