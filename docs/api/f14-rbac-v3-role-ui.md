# F14 RBAC v3 và trải nghiệm theo vai trò

## Căn cứ và phạm vi

Ma trận nghiệp vụ theo [BA 6.14](../ba/BA-TV4.md#614-f14--phiên-đăng-nhập-và-phân-quyền), [kế hoạch chuyển đổi](../ba/rbac-migration-plan.md), PR #101. Trạng thái triển khai v2 trong tài liệu BA mô tả baseline trước PR này; không phải runtime của bản thay đổi này.

Ngày 17/12/2026, người triển khai theo chỉ dẫn trực tiếp của chủ tác vụ chọn **IMPLEMENTER_DECIDED**: mỗi tài khoản active chỉ có một role; workbook PLANNER có ghi catalog bị từ chối toàn bộ. Hai lựa chọn này không được trình bày là phê duyệt trước đó của BA. Không thay đổi quyết định/chứng cứ phê duyệt của owner.

## Ma trận runtime `f14-mvp-rbac.v3`

| Permission | ADMIN | PLANNER | VIEWER |
|---|---|---|---|
| auth:session:read/logout | Có | Có | Có |
| catalog:read, shipment:read, plan:read, research:read, report:read | Có | Có | Có |
| eir:read | Có | Có | Không |
| catalog:write | Có | Không | Không |
| shipment:write/import | Không | Có | Không |
| research:calculate, research:plan:create | Không | Có | Không |
| eir:upload/validate/review | Không | Có | Không |
| auth:sessions:revoke | Có | Không | Không |
| auth:users:manage | Dự phòng | Không | Không |
| plan:finalize | Không | Dự phòng | Không |

Không wildcard ADMIN; hai permission dự phòng không tạo thêm API. Permission cần đồng thời feature gate, capability, Origin/CSRF, môi trường và validation nghiệp vụ. Default flags không đổi. READ registry không biến mọi GET công khai cũ thành endpoint có session guard; EIR GET vẫn kiểm `eir:read`. Không mở lại API dev-token/local JSON bị chặn bởi M3.

Các controller hiện có tiếp tục dùng permission metadata/BusinessAuthorizationGuard: catalog locations/routes/tariffs CRUD → catalog:write; shipments CRUD → shipment:write; Excel commit → shipment:import và catalog:write nếu có catalog rows; research calculate → research:calculate; tạo plan → research:plan:create; PostgreSQL EIR upload/validate/review → các permission tương ứng. CSRF, Origin, loopback và provenance không bị thay thế bởi role.

## Chuyển đổi tài khoản, không tự nâng quyền

Migration additive `20261217000000_rbac_v3_compatibility` giữ nguyên enum legacy, ID, EIR/audit và business tables. Thêm `auth_user.rbac_version`: mọi user tồn tại trước migration được đóng dấu v2, **kể cả ADMIN/PLANNER**. Auth v3 từ chối các account này với 401 cho đến khi có mapping rõ ràng. Đây là fence chống tự nâng quyền khi cùng tên role được thêm permission.

CHECK `NOT VALID` cho phép giữ account legacy trong cửa sổ tương thích; row active mới/được sửa phải có policy v3 và đúng một role thuộc allowlist. Session và authorization kiểm policy/role độc lập nên account grandfathered không được authorize. CHECK phải được VALIDATE sau mapping/quarantine; không tuyên bố dữ liệu legacy đã được cutover chỉ vì deploy DDL.

### Quy trình được hỗ trợ hiện tại: PostgreSQL loopback disposable `*_test`

1. Backup và kiểm kê user/business/audit; dừng/drain tất cả app dùng DB. Không migrate acceptance DB.
2. Áp migration hiện hành bằng Prisma theo quy trình cài đặt.
3. Lập manifest JSON `version: rbac-v3-mapping.v1`, `runId` UUID, `entries` cho từng user. Mỗi entry có `userId`, `expected: {roles,active,authVersion,rbacVersion}`, `targetRole: ADMIN|PLANNER|VIEWER|null`, `approval: {owner,reference,approvedAt}`. `null` là quyết định quarantine tường minh, không phải mặc định gán VIEWER/ADMIN.
4. Owner duyệt từng mapping và giữ chứng cứ ngoài manifest. Công cụ kiểm cấu trúc/reference và digest, **không chứng thực chữ ký hay tự chứng minh approval có thật**. Không dùng bảng ánh xạ lịch sử BA như phê duyệt từng user.
5. Trong `apps/backend`, đặt DATABASE_URL riêng (không ghi credentials vào shell history), chạy `npm run auth:migrate-roles -- /secure/approved-manifest.json` để dry-run; duyệt digest và precondition.
6. Khi đã được duyệt và app đã dừng: đặt `AUTH_ROLE_MIGRATION_MAINTENANCE=CONFIRMED_APPS_STOPPED`, `AUTH_ROLE_MIGRATION_APPROVED_DIGEST=<digest>` rồi chạy cùng lệnh với `--apply`.
7. Công cụ lock transaction cùng auth admission, kiểm toàn bộ precondition, không cho bỏ sót active v2 account, update role/policy, tăng authVersion, revoke phiên, ghi AuthEvent và validate constraint atomically. Replay manifest không ghi lặp. Đối chiếu count/hash và đăng nhập lại.

Không tạo/sửa acceptance user trong PR này. Công cụ cố ý chặn các port acceptance và chỉ hỗ trợ DB test loopback. **Cutover thật BLOCKED_BY_APPROVAL**: cần manifest từng user, backup, cửa sổ bảo trì và công cụ triển khai riêng được review; không sửa guard đường dẫn/DB để lách hạn chế.

### Rollback

Cùng manifest/digest và maintenance confirmation, dùng `--apply --rollback`. Giữ role/active/policy cũ, không xóa audit, tăng authVersion lần nữa, không khôi phục session/token. Constraint trở lại NOT VALID để giữ row legacy. Auth v3 vẫn từ chối account v2; nếu phục hồi service v2 phải review riêng vì v2 có semantics quyền khác. Không chạy rollback DDL để bỏ cột/enum; backup và deployment rollback cần kiểm tra độc lập. Sau rollback dùng manifest mới và precondition mới cho đợt chuyển tiếp tiếp theo.

## Một frontend, ba trải nghiệm

- ADMIN: Trung tâm quản trị; catalog, EIR chỉ đọc, trạng thái hệ thống; form thu hồi session dùng API thật. Không dựng trang quản lý user giả.
- PLANNER: Bàn điều phối; lô hàng/import, EIR, research plan và kết quả.
- VIEWER: Theo dõi logistics; dữ liệu/kết quả, Hybrid offline, báo cáo; không có hành động ghi/chạy solver.

Giữ hash router và TV6. Role/permission đến từ response session server. Không quyền → ẩn action; có quyền nhưng gate chưa sẵn sàng → disabled kèm lý do. Route trái quyền trả forbidden UI. Không dùng username/localStorage để cấp quyền. Mock preview không được nâng quyền Backend hoặc cho authenticated VIEWER/ADMIN chạy flow simulation trái quyền.

EIR `isOwnUpload` do server so sánh user ID; UI hiển thị “EIR tôi đã tải lên”/“Chờ duyệt” và ẩn review của chính uploader. Backend vẫn chặn confirm/reject cùng user ID 403, kể cả đổi session; unknown legacy uploader fail closed. Actor/audit lịch sử, SHA-256, snapshot/revision, atomic status+audit giữ nguyên. Hai PLANNER khác tài khoản vẫn cần mọi gate nghiệp vụ.

## Kiểm thử và tái lập

- Backend: `npm run lint`, `npm run typecheck`, `npm run build`, `npm test`.
- PostgreSQL disposable: đặt `F14_AUTH_TEST_DATABASE_URL`, `EIR_PERSISTENCE_TEST_DATABASE_URL`, các biến `*_REQUIRED=1`; chạy các suite auth/business-authorization/business-writes/role-migration, eir-session/eir-verified/eir-persistence. Không đặt URL acceptance.
- Frontend: `npm run lint`, `npm run typecheck`, `npm run build`, `npm test`.
- Browser: `tests/browser/rbac-v3-e2e.mjs` cần stack disposable đã import synthetic30/671, 4 user ADMIN/PLANNER/PLANNER_B/VIEWER (PLANNER_B cũng role PLANNER), Chrome CDP loopback. Tạo file mode0600 ngoài repo `test-credentials-private.json` chứa `accounts: {key: {username,password,roles}}`. Đặt `RBAC_E2E_OUTPUT_DIR`, `RBAC_E2E_REPO`, `RBAC_E2E_FRONTEND`, `RBAC_E2E_BACKEND`, `RBAC_E2E_CDP`, `RBAC_E2E_ALLOW_SYNTHETIC_WRITES=DISPOSABLE_DATABASE_ONLY`; chạy Node24 với file script. Không dùng acceptance ports. Harness có ghi synthetic catalog/shipment/EIR/plan, không phải smoke read-only.

Bằng chứng thực chạy và giới hạn xem [báo cáo completion validation](f14-rbac-v3-completion-validation.md) (bản [validation ban đầu](f14-rbac-v3-validation.md) được giữ làm lịch sử). Không tính SKIP/DESELECTED là PASS. Migrations không đồng nghĩa cutover account. HTTPS production, triển khai shared/LAN, user-management API và plan-finalize API không được bổ sung bởi PR này.
