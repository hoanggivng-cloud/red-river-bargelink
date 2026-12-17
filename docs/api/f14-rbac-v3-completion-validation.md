# PR #102 — Hoàn tất UX và HTTP E2E (17/12/2026)

Bổ sung trên baseline `eda51ded65b6dc61a5699018056ca1b6ed68cc71`, main `b9ba6010b315d30ebff4843efec28230ebde5c0a`. Không thay BA matrix, registry ba role, single-role policy, backend business guards, cookies/CSRF/Origin, dữ liệu nghiên cứu hoặc Prisma migrations. Không cutover account. PR hiện có #102; không tạo PR/worktree mới.

## UX-01: địa điểm tạo shipment

Nguyên nhân: `ShipmentFormModal` dựng option từ mọi location rồi chỉ `disabled` điểm TV2 chưa đủ readiness. Người dùng vẫn thấy các điểm không dùng được trong dropdown.

Tách helper `utils/shipmentLocationOptions.ts` và giữ nguyên predicate readiness hiện hành của Backend `shipments.service.ts`: không có provenance TV2 hoặc provenance không PENDING, fieldVerified=true và logisticsReady=true. Không thêm gate isActive mới, không sửa cờ DB/dataset. Create chỉ hiện option đủ điều kiện; báo số điểm bị loại trong response đã tải, trạng thái0/1điểm và yêu cầu hai endpoint khác nhau. Catalog vẫn đọc các điểm nghiên cứu. Edit giữ nguyên ID/tham chiếu cũ ở option disabled có nhãn chỉ xem, kể cả location không còn trong response; không remap tự động. Backend vẫn kiểm readiness khi lưu.

## UX-02: banner chỉ xem

Nguyên nhân: thông báo gộp trạng thái phiên và thiếu permission, đồng thời capability được kiểm trước quyền nên người đã đăng nhập không biết vì sao chỉ xem.

`resolveBusinessAccess` phân biệt session/loading/expiry/CSRF cần refresh, role chỉ đọc, capability chưa sẵn sàng và gate chưa hỗ trợ. Chỉ role thiếu quyền nhận câu “Vai trò hiện tại được phép tra cứu…”. Người có quyền nhưng gate tắt nhận giải thích về Backend readiness. Banner session có thao tác kiểm tra lại phiên/login; không suy auth từ disabled button. Existing resource-level validation/error vẫn giữ. Frontend không cấp quyền Backend.

## 12 lỗi HTTP E2E đã xử lý

Reproduce bản PR trước sửa bằng archived source HEAD trên PostgreSQL mới, không checkout:12FAIL/8PASS. Bằng chứng main sạch trước đó cũng12FAIL/8PASS, và các test legacy chưa đổi giữa main và HEAD cũ. Sau sửa **20/20 PASS, không SKIP**, không xóa case.

Fixture mới tạo ephemeral ADMIN/PLANNER bằng PasswordHasher/AuthService thật, đăng nhập HTTP nhận cookie/CSRF thật và cấp đúng Origin; không override guard. Secret ngẫu nhiên chỉ trong memory test process, không hardcode password. Helper từ chối DB test không phù hợp và mọi preserved `bargelink_tv2_live_*` DB. Cleanup chỉ fixture/audit của đúng test user trên DB disposable. Phần auth/RBAC negative riêng vẫn kiểm401/403 và no-write invariants.

| # | Test cũ | Source hiện tại | Nguyên nhân | Sửa và giữ coverage | Kết quả |
|---|---|---|---|---|---|
| 1 | `validates without writes, imports dependent sheets atomically, and rejects re-import` | [imports.e2e-spec.ts:316](../../apps/backend/test/imports.e2e-spec.ts#L316) | Thiếu phiên hợp lệ →401 | Dry-run mixed không ghi; mixed commit403; ADMIN tạo dependencies qua API; PLANNER import shipment-only201, audit+1, duplicate409. Giữ nguyên bài rollback transaction. | PASS |
| 2 | `creates, reads, updates, filters, paginates and deletes tariffs` | [tariffs.e2e-spec.ts:189](../../apps/backend/test/tariffs.e2e-spec.ts#L189) | Thiếu phiên hợp lệ →401 | Phiên ADMIN thật, cookie/Origin/CSRF; giữ toàn bộ kiểm tra nghiệp vụ và status cũ sau authorization. | PASS |
| 3 | `rejects invalid UUIDs, route FKs, money and interval overlap` | [tariffs.e2e-spec.ts:281](../../apps/backend/test/tariffs.e2e-spec.ts#L281) | Thiếu phiên hợp lệ →401 | Phiên ADMIN thật, cookie/Origin/CSRF; giữ toàn bộ kiểm tra nghiệp vụ và status cũ sau authorization. | PASS |
| 4 | `creates, reads, updates, filters, paginates and deletes shipments` | [shipments.e2e-spec.ts:179](../../apps/backend/test/shipments.e2e-spec.ts#L179) | Thiếu phiên hợp lệ →401 | Phiên PLANNER thật, cookie/Origin/CSRF; giữ toàn bộ kiểm tra nghiệp vụ và status cũ sau authorization. Bổ sung exact filteredTotals 7 container/11 TEU (3×20ft+4×40ft) thay vì bỏ qua field. | PASS |
| 5 | `rejects invalid UUID, FK, endpoint pair, quantities and time window` | [shipments.e2e-spec.ts:274](../../apps/backend/test/shipments.e2e-spec.ts#L274) | Thiếu phiên hợp lệ →401 | Phiên PLANNER thật, cookie/Origin/CSRF; giữ toàn bộ kiểm tra nghiệp vụ và status cũ sau authorization. | PASS |
| 6 | `prevents deleting a shipment referenced by EIR and preserves other APIs` | [shipments.e2e-spec.ts:310](../../apps/backend/test/shipments.e2e-spec.ts#L310) | Thiếu phiên hợp lệ →401 | Phiên PLANNER thật, cookie/Origin/CSRF; giữ toàn bộ kiểm tra nghiệp vụ và status cũ sau authorization. | PASS |
| 7 | `creates, reads, updates, searches, filters, paginates, and deletes routes` | [routes.e2e-spec.ts:150](../../apps/backend/test/routes.e2e-spec.ts#L150) | Thiếu phiên hợp lệ →401 | Phiên ADMIN thật, cookie/Origin/CSRF; giữ toàn bộ kiểm tra nghiệp vụ và status cũ sau authorization. | PASS |
| 8 | `rejects invalid input, missing endpoints, duplicate codes, and missing routes` | [routes.e2e-spec.ts:227](../../apps/backend/test/routes.e2e-spec.ts#L227) | Thiếu phiên hợp lệ →401 | Phiên ADMIN thật, cookie/Origin/CSRF; giữ toàn bộ kiểm tra nghiệp vụ và status cũ sau authorization. | PASS |
| 9 | `protects referenced routes and keeps Health and Locations endpoints working` | [routes.e2e-spec.ts:270](../../apps/backend/test/routes.e2e-spec.ts#L270) | Thiếu phiên hợp lệ →401 | Phiên ADMIN thật, cookie/Origin/CSRF; giữ toàn bộ kiểm tra nghiệp vụ và status cũ sau authorization. | PASS |
| 10 | `creates, reads, updates, filters, paginates, and deletes locations` | [locations.e2e-spec.ts:110](../../apps/backend/test/locations.e2e-spec.ts#L110) | Thiếu phiên hợp lệ →401 | Phiên ADMIN thật, cookie/Origin/CSRF; giữ toàn bộ kiểm tra nghiệp vụ và status cũ sau authorization. | PASS |
| 11 | `rejects invalid coordinates and reports duplicate codes as conflicts` | [locations.e2e-spec.ts:168](../../apps/backend/test/locations.e2e-spec.ts#L168) | Thiếu phiên hợp lệ →401 | Phiên ADMIN thật, cookie/Origin/CSRF; giữ toàn bộ kiểm tra nghiệp vụ và status cũ sau authorization. | PASS |
| 12 | `returns 409 rather than deleting a referenced location` | [locations.e2e-spec.ts:196](../../apps/backend/test/locations.e2e-spec.ts#L196) | Thiếu phiên hợp lệ →401 | Phiên ADMIN thật, cookie/Origin/CSRF; giữ toàn bộ kiểm tra nghiệp vụ và status cũ sau authorization. | PASS |

CI backend không DB đã phát hiện setup bật AUTH_ENABLED khi chưa có DATABASE_URL. Sửa fixture để chỉ tạo cấu hình auth khi RUN_DB_INTEGRATION_TESTS=1; mọi mutation case có DB vẫn dùng auth thật. DB-less health smoke với mock dependencies giữ boundary cũ (1PASS/19optionalDBSKIP), không thay cho gate DB đầy đủ20/20PASS. Không sửa guard hoặc tắt auth trong mutation test. Browser write harness còn chặn cả5197/3358 để bảo vệ demo đã có dữ liệu; target-guard tests4/4PASS, không đọc credentials hay gọi preserved endpoints.

Không thể dùng một role v3 để commit workbook vừa catalog vừa shipment. Test mới giữ mixed-workbook403/rollback, chuyển positive import sang shipment-only sau catalog setup đúng ADMIN. Đây là cập nhật fixture theo contract hiện hành, không cấp thêm quyền. Bài rollback multi-table của ExcelImportService vẫn chạy nguyên vẹn.

## Regression thực chạy

| Nhóm | PASS | FAIL | SKIP/DESELECTED |
|---|---:|---:|---:|
| Backend đầy đủ, toàn bộ PG và OCR/optimizer integration đã bật | 879 | 0 | 0 |
| HTTP DB E2E | 20 | 0 | 0 |
| Frontend đầy đủ | 224 | 0 | 14 SKIP |
| OCR pytest | 360 | 0 | 4 SKIP |
| Optimizer pytest | 516 | 0 | 10 DESELECTED |

Backend/frontend lint, typecheck, build; OCR Ruff; Prisma validate; diff --check: PASS. Fresh15 migrations chạy trên DB disposable mới; không có DDL mới trong đợt sửa này. PG full có role migration/revocation/rollback, auth/RBAC và EIR original/audit/snapshot/concurrency regression. Không tính SKIP/DESELECTED là PASS; Vite evidence-bundle warning cũ vẫn còn.

Lệnh: Backend `npm run lint && npm run typecheck && npm run build && npm test`; HTTP `RUN_DB_INTEGRATION_TESTS=1 npm run test:e2e` với DATABASE_URL/POSTGRES_DB/POSTGRES_PORT trỏ DB disposable khớp danh tính. Bật các biến F14_AUTH_TEST_*, EIR_PERSISTENCE_TEST_*, PLANNING_* và OCR/F4/F5 integration như CI/test harness; không dùng URL demo. Frontend `npm run lint && npm run typecheck && npm run build && npm test`; OCR `ruff check .`, `pytest -q`; optimizer `pytest -q` theo selection mặc định.

## Chrome/CDP và bằng chứng nghiệp vụ

Harness `apps/frontend/tests/browser/rbac-v3-e2e.mjs` chạy trên stack disposable riêng5198/3359; không dùng DB5197 để tạo thêm EIR/plan/lô. Bốn account/ba role,390/768/1440px:60account-width-route combinations, cùng modal và F3/F10 checks, không overflow. Exception0/console error0/failed network0; HTTP400/403/409 chủ đích được ghi riêng.

- Role dashboards/nav/direct URL, login/refresh/logout; ADMIN/VIEWER shipment chỉ xem, PLANNER/VIEWER catalog chỉ xem: PASS.
- Research locations còn đọc trong Catalog, create dropdown không chứa12điểm PENDING, empty state, eligible selectors sau ADMIN tạo fixture, cùng endpoint bị validation chặn: PASS. Unit/SSR có legacy edit reference và TV2 verified-readiness cases.
- PLANNER mở Excel, tải binary template thật, invalid workbook chặn commit, shipment-only dry-run/import qua browser; filtered count2lô/3container/4TEU. PG kiểm audit+1/duplicate409/mixed403/no-write. ADMIN/VIEWER POST import với session/CSRF hợp lệ403.
- PLANNER đọc30scenario, tính research thật qua NestJS→optimizer, create/read plan, replay cùng idempotency key trả cùng ID, persisted snapshot synthetic/logisticsReady=false/pinned manifest: PASS. ADMIN/VIEWER calculate/create403; không mở plan finalize hoặc workflow chưa triển khai.
- PLANNER A upload textPDF/JPEG/scannedPDF, xem/download original SHA256, self-review UI ẩn; B confirm khác user, duplicate409 và reject; PG kiểm self-confirm/reject403, concurrent/stale/snapshot/rollback/actor/audit. F10 verified statistics đúng: PASS.

## Credentials và dữ liệu được bảo toàn

Theo yêu cầu bổ sung, chỉ bốn account synthetic của5197 đổi thành `admin_demo`, `planner_demo`, `planner_review`, `viewer_demo`; giữ userID/roles/provenance/uploader/reviewer/audit references. Dùng Argon2id hiện có, tăng authVersion và revoke mọi phiên cũ của4ID trong transaction; bốn token mẫu trước đổi bị401. Bốn login HTTP mới200, quyền không đổi; self-confirm/self-reject403, planner khác canReview=true; không review existing EIR. Secret ở file mode0600 ngoài Git; không đưa password vào doc/CI.

So sánh count+hash trước/sau: locations/routes/tariffs/shipments/scenarios/plans/EIR/original bytes/review audits/business audits/migrations của5197 không đổi. Chỉ hash `auth_user` thay đổi do credentials/authVersion được phép; số user vẫn4, một role/account. Fingerprint tất cả bảng theo dõi của5196/5195, kể cả auth_user, không đổi; không restart hai stack đó. PostgreSQL container/volume5197 được giữ nguyên.

## Gate Ready for Review

Legacy12fail đã xử lý. Chỉ chuyển Ready khi GitHub CI trên HEAD cuối hoàn tất xanh và kiểm lại data/service safety. Mergeable không thay review/engineering approval. Không tự merge hoặc account cutover; cần ít nhất một reviewer khác tác giả theo quy trình nhóm. Các hạn chế production HTTPS/shared deployment, users-management/plan-finalize API và cutover có duyệt vẫn nằm ngoài PR này.
