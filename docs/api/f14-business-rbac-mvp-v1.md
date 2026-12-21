# F14 M3 — Business API Authorization MVP

> **Ghi chú 16/12/2026 (BA 0.6):** tài liệu này là hồ sơ lịch sử của code `f14-mvp-rbac.v2`. OCR_UPLOADER, EIR_REVIEWER, CATALOG_EDITOR, SHIPMENT_EDITOR là role kỹ thuật cũ, ánh xạ sang PLANNER, PLANNER (người confirm khác người upload), ADMIN, PLANNER theo [bảng ánh xạ BA mục 6.14](../ba/BA-TV4.md). Phân quyền nghiệp vụ chốt 3 role ADMIN/PLANNER/VIEWER; hợp nhất code là IMPLEMENTATION_PENDING. Nội dung bên dưới giữ nguyên.

Baseline: main `842b94823d734ca181889b555f5948a4d742f315`, merge PR #76; D1–D9 vẫn là IMPLEMENTER_DECIDED. Không mở production/shared deployment hoặc thay đổi ma trận `f14-mvp-rbac.v1`. M3 chỉ bổ sung authorization Backend; M4/M5 chưa được thực hiện.

## Chính sách

Root `APP_GUARD` đăng ký `BusinessAuthorizationGuard`. Mọi POST/PATCH/DELETE hiện tại phải có metadata BusinessMutation; route mới chưa phân loại bị từ chối. GET/HEAD/OPTIONS không bị thêm session guard; auth routes giữ guard M2 riêng. Test inventory duyệt module graph để kiểm đủ 30 business routes và root registration.

- Feature gate tắt: giữ nguyên lỗi 403/404 của guard cũ. Giá trị flag không phải boolean bị từ chối. Flag không cấp danh tính/quyền.
- Gate bật: phải có AUTH_ENABLED, cookie session hợp lệ, direct peer đúng HTTP loopback profile, exact approved Origin, CSRF header và permission từ server. Không dùng Forwarded/X-Forwarded-For, role/actor body hoặc frontend state.
- Session/user active/version/permission được kiểm lại bằng PostgreSQL transaction tại thời điểm admission; update idle trong transaction này, không kéo dài absolute expiry. Auth admission và transaction nghiệp vụ là hai transaction riêng; không tuyên bố revoke có thể hủy một action đã được authorize và đang chạy. Các request sau revoke bị từ chối.
- Các guard nghiệp vụ cũ tiếp tục chạy sau admission: loopback/environment/Origin, token workflow, engine readiness, manifest/bindings/synthetic validation, snapshot/revision và idempotency. Không đổi repository/solver/OCR hoặc legacy EIR audit.
- Excel multipart chỉ bypass authorization ghi khi `dryRun` chính xác true hoặc chuỗi `true`; interceptor sau FileInterceptor, trước controller/workbook parsing, kiểm quyền import khi ghi. Validation DTO/file/size cũ giữ nguyên. Không có role nào có shipment:import nên ghi luôn bị từ chối, kể cả ADMIN.

## Inventory và quyền

Đường dẫn dưới `/api/v1`. Cột quyền là registry hiện tại; “không cấp” không phải quyền mới.

| Nhóm / endpoint | Permission / role | Gate và hạn chế còn lại | Trạng thái M3 |
|---|---|---|---|
| POST/PATCH/DELETE locations, routes, tariffs (9 routes) | catalog:write — không cấp | CatalogWriteGuard, CATALOG_WRITES_ENABLED, dev/test + loopback, readiness/provenance | Từ chối mọi role |
| POST/PATCH/DELETE shipments (3) | shipment:write — không cấp | Cùng gate, TV2/PENDING validation | Từ chối mọi role |
| POST imports/excel (1) | shipment:import — không cấp | Cùng gate; dryRun là validation không ghi | Import từ chối; dryRun giữ nguyên |
| POST research-planning/plans (1) | research:plan:create — PLANNER | RESEARCH_PLANNING_ENABLED, ResearchPlanningWriteGuard, loopback/Origin, một scenario/synthetic manifest/admission, idempotency | Auth admission được tích hợp; mặc định tắt |
| POST research-planning/breakeven và total-cost/options, total-cost (3) | research:calculate — PLANNER | Cùng gate và provenance; tính toán nghiên cứu, không phê duyệt vận hành | Có authorization, mặc định tắt |
| POST optimizer-research/f5/solve, f4/breakeven (2) | research:calculate — PLANNER | OPTIMIZER_RESEARCH_DEMO_ENABLED, dev/test/loopback, solver validation/readiness | Có authorization, mặc định tắt |
| POST eirs/extract (1) | eir:upload — OCR_UPLOADER | EIR_UPLOAD_ENABLED, dev-token/admission/readiness; M2 config vẫn từ chối upload flag khi auth bật | Chưa mở browser upload |
| POST eirs/workflow (upload), :id/validate, :id/confirm, :id/reject (4) | eir:upload / eir:validate / eir:review | Existing token/flags/loopback; cần M5 verified actor, self-review và resource policy | AUTH_EIR_M5_REQUIRED sau permission; không dispatch |
| POST eirs/local-demo/documents, validate, confirm, reject (4) | eir:upload / eir:validate / eir:review | Store riêng/synthetic, EirLocalDemoGuard vẫn giữ; không dùng JSON store cho verified identity | Chặn đến M5; không đổi local_demo actor |
| POST eirs/local-demo/fixtures, seed-travel-pair (2) | Không cấp permission cho shortcut tự confirm | Existing local-demo restrictions | Từ chối mọi role |

`eir:validate`: OCR_UPLOADER và EIR_REVIEWER; `eir:review`: chỉ EIR_REVIEWER. ADMIN chỉ quản lý/revoke session và quyền đọc đã định nghĩa, không wildcard. VIEWER không ghi. Union roles chỉ do server lưu; không nhận quyền từ client. Resource scope nghiên cứu hiện tại là scenario synthetic và UUID bindings đã được service xác minh, không suy diễn tenant/ownership mới. EIR per-document/uploader/self-review policy dành riêng M5 nên các action persistence chưa mở.

## Cấu hình và tương thích

Không thay `.env`, Compose hoặc default flag. M3 chỉ cho phép operator opt-in hai research flags hiện có cùng auth trong `loopback_http`, NODE_ENV development/test và DB test riêng. HTTPS/shared profile vẫn từ chối các research write flags. Không đổi giới hạn production cookie/CSRF của M2. Catalog/EIR/local-store/worker vẫn bị M2 config từ chối khi auth bật.

Deploy tương lai phải được operator phê duyệt riêng; PR không restart hoặc deploy demo. M4 phải bổ sung frontend session/CSRF và intersection capability ∩ permission; capability một mình không phải authorization. Frontend cũ chưa có login M2, nên không hứa thao tác ghi qua browser chạy được sau M3. Read-only F2/F5 vẫn công khai theo gate cũ.

## Kiểm thử và giới hạn

Tất cả write tests chỉ dùng disposable loopback `_test` DB, cấm ports 55434/55439. Required CI chạy cả auth.integration và business-authorization.integration với F14_AUTH_TEST_REQUIRED=1, thiếu URL phải fail. Suite mới kiểm anonymous/wrong role/ADMIN, revoked session, CSRF/Origin, flags, real service resource validation, catalog/import denial, read-only F2/F5, EIR M5 lock, idle/recheck và business table counts không thay đổi.

Positive permission admission có unit test và HTTP probe test-only dùng session PostgreSQL + ResearchPlanningWriteGuard thật: PLANNER được 204 khi gate bật, ADMIN/gate tắt bị 403. Request vào research controller/service thật trả 404 vì scenario fixture không tồn tại. Probe không chạy solver, không ghi business data và không nằm trong application module production. Đây không phải chứng minh một lượt solve/plan mới thành công qua authenticated HTTP. Planning persistence/idempotency và EIR transaction được kiểm riêng bởi regression suites cũ; không giả kết quả solver hoặc tạo dữ liệu vận hành.

Không có schema/migration/dependency upgrade trong M3. Advisory nền của M2, đặc biệt body-parser HIGH, vẫn cần remediation/security review riêng; không coi CI xanh là npm audit sạch hoặc production readiness. Các bản vá dependency chưa commit trong clone security-review trước không được nhập âm thầm vào PR M3.

M4: frontend session/cookie/CSRF, timeout/multi-tab, capabilities giao với permissions, trình bày lỗi 401/403. M5: verified EIR actors từ session, transaction review+audit, uploader/resource/self-review policy; không backfill actor cũ hoặc dùng dev-token trong browser. M3 không giải quyết OCR engine readiness.

## D10 — Ghi F1/F2 có xác thực (16/12/2026)

Trạng thái: IMPLEMENTER_DECIDED, chỉ cho môi trường synthetic cô lập. Bảng inventory M3 ở trên giữ nguyên làm lịch sử; D10 thay đổi các hàng locations/routes/tariffs/shipments/imports như sau.

| Endpoint | Permission | Vai trò được gán | Ghi chú |
|---|---|---|---|
| POST/PATCH/DELETE locations, routes, tariffs | catalog:write | CATALOG_EDITOR | Địa điểm có `tv2_provenance` → 409 `LOCATION_TV2_PROVENANCE_IMMUTABLE`; địa điểm dùng bởi lô nghiên cứu → 409 `LOCATION_RESEARCH_BOUND_IMMUTABLE` |
| POST/PATCH/DELETE shipments | shipment:write | SHIPMENT_EDITOR | Lô nằm trong `research_scenario.uuidBindings.shipments` → 409 `RESEARCH_SHIPMENT_IMMUTABLE` |
| POST imports/excel (dryRun=false) | shipment:import (+ catalog:write nếu workbook có dòng Locations/Routes/Tariffs) | SHIPMENT_EDITOR (+ CATALOG_EDITOR) | `referenceCode` trùng trong file → 400; đã tồn tại trong DB → 409, không ghi đè |

- Permission version: `f14-mvp-rbac.v2`. ADMIN, PLANNER, OCR_UPLOADER, EIR_REVIEWER, VIEWER không đổi; ADMIN không có quyền ghi nghiệp vụ. Vai trò phải được gán rõ (bootstrap `AUTH_BOOTSTRAP_ROLES=CATALOG_EDITOR` hoặc `SHIPMENT_EDITOR`).
- Gate: `AUTH_ENABLED` + `CATALOG_WRITES_ENABLED` + profile `loopback_http` + NODE_ENV development/test + peer loopback + Origin chính xác + CSRF. Cấu hình HTTPS/production bật `CATALOG_WRITES_ENABLED` cùng auth bị từ chối khi khởi động.
- `GET /capabilities` báo `catalogWrites=true` chỉ khi gate bật **và** auth bật. Frontend chỉ bật nút khi capability ∩ permission của phiên: tab Danh mục cần catalog:write, trang Lô hàng cần shipment:write, nhập Excel thật cần shipment:import.
- Atomic: `BusinessWriteAuditService.run` mở transaction Serializable, `authorizeInTransaction` (session/user/permission kiểm lại), chạy ghi nghiệp vụ, rồi chèn `business_write_audit` (actor_user_id, action, resource_type, resource_id, permission, permission_version, occurred_at, context). Lỗi ở bất kỳ bước nào → không có dữ liệu và không có audit. Xung đột serialization → 409 `BUSINESS_WRITE_CONFLICT`. Import Excel ghi audit trong chính transaction import, context gồm SHA-256 file, tên, kích thước, số dòng theo sheet.
- Audit chặn UPDATE bằng trigger. DELETE không bị trigger chặn (giống `eir_review_audit`); quyền DB ở môi trường dùng chung là việc của owner hạ tầng.
- Migrations: `20261216100000_business_write_roles` (enum), `20261216100100_business_write_audit` (check vai trò, bảng audit). Không backfill, không đổi dữ liệu có sẵn.

Kiểm thử: `src/auth/business-writes.integration.spec.ts` trên PostgreSQL disposable (F14_AUTH_TEST_DATABASE_URL) — tạo/sửa/xóa với vai trò đúng và audit, từ chối 6 vai trò khác, thiếu CSRF/Origin sai/không phiên/gate tắt, đổi vai trò giữa phiên, ghi thất bại không để lại audit, lô và địa điểm nghiên cứu/TV2 bất biến, import có provenance, trùng `referenceCode`. Không chạm 671 lô nghiên cứu của DB nghiệm thu.

Giới hạn: không có phê duyệt owner TV5/TV4 cho vai trò mới; không phải quyền vận hành thật; HTTPS/shared deployment chưa được kiểm.
