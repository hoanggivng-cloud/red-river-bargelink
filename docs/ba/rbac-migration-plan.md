# Kế hoạch hợp nhất RBAC code từ 7 role về 3 role

| Thuộc tính | Giá trị |
|---|---|
| Trạng thái | SOURCE_IMPLEMENTED qua PR #102; ACCEPTANCE_CUTOVER_PENDING, cần mapping từng user được duyệt |
| Ngày lập | 16/12/2026 |
| Căn cứ | [BA-TV4 mục 6.14](BA-TV4.md), ma trận `f14-mvp-rbac.v3-target`; OQ-17 OWNER_APPROVED bởi TV1 ngày 16/12/2026 |
| Hiện trạng source sau PR #102 | `PERMISSION_VERSION = 'f14-mvp-rbac.v3'`; ADMIN, PLANNER, VIEWER. Acceptance 5196 chưa cutover; legacy enum/identity được giữ. |
| Owner đề xuất | TV5 (backend/DB), TV6 (frontend); TV1 duyệt |

Tài liệu giữ kế hoạch migration và approval boundaries. Source v3 đã merge; cutover 5196 chưa được chạy. Bằng chứng test synthetic/CI không thay phê duyệt từng account hoặc acceptance deployment.

> Cập nhật 17/12/2026: source đã triển khai qua PR #102; các bước migration dưới đây là kế hoạch có điều kiện, chưa được phép thực thi trên acceptance. Xem [cutover readiness](../api/f14-rbac-v3-cutover-readiness.md). Không có phê duyệt mapping từng user chỉ vì source đã merge.

## 1. Ánh xạ role

| Role code v2 | Role đích v3 | Ghi chú |
|---|---|---|
| ADMIN | ADMIN | Thêm `catalog:write`, `auth:users:manage` (mục tiêu) |
| PLANNER | PLANNER | Thêm `eir:read`, `eir:upload`, `eir:validate`, `eir:review`, `shipment:write`, `shipment:import`, `plan:finalize` (mục tiêu) |
| VIEWER | VIEWER | Không đổi |
| OCR_UPLOADER | PLANNER | Mở rộng quyền: user này sẽ có thêm quyền lập kế hoạch, cần TV1 xác nhận từng user |
| EIR_REVIEWER | PLANNER | Như trên; vẫn bị chặn confirm phiếu do chính mình upload |
| CATALOG_EDITOR | ADMIN | Mở rộng quyền: user này sẽ có quyền quản trị, cần TV1 xác nhận từng user |
| SHIPMENT_EDITOR | PLANNER | Như trên |

Ánh xạ OCR_UPLOADER, EIR_REVIEWER, CATALOG_EDITOR → role đích làm **tăng** quyền. Migration không được tự gán mù; phải xuất danh sách user bị ảnh hưởng để TV1 duyệt trước.

## 2. Các bước

1. **Permission map** — `apps/backend/src/auth/auth.permissions.ts`:
   - cập nhật `ROLE_PERMISSIONS` theo ma trận v3;
   - đổi `PERMISSION_VERSION` sang `f14-mvp-rbac.v3`;
   - quyết định có thêm `auth:users:manage` và `plan:finalize` ngay, hay để sau cùng chức năng tương ứng. Hiện code chưa có API quản lý user hay chốt kế hoạch.
2. **Dữ liệu user** — migration Prisma mới:
   - cập nhật mảng `auth_user.roles`, thay role cũ bằng role đích và bỏ phần tử trùng;
   - tăng `authVersion` để vô hiệu phiên cũ;
   - ghi `auth_event` cho từng user bị đổi role.
3. **Enum và constraint:**
   - PostgreSQL không xóa được giá trị enum trực tiếp. Hai lựa chọn: (a) giữ giá trị enum cũ nhưng thêm CHECK cấm dùng; (b) tạo enum mới `AuthRole_v3`, đổi kiểu cột rồi xóa enum cũ.
   - Cập nhật `auth_user_roles_check` (migration `20261215000000_f14_session_auth`) cho tập role mới.
   - Cập nhật `schema.prisma`.
4. **Confirmer ≠ uploader:**
   - `eir-session.controller.ts` đã so `uploaderUserId` với `request.auth.userId` và từ chối tự review.
   - Khi PLANNER có cả `eir:upload` và `eir:review`, kiểm tra này trở thành chốt chặn duy nhất cho tách nhiệm vụ. Cần giữ nó ở server cho cả confirm và reject, và thêm test hai PLANNER khác nhau.
5. **Bootstrap/seed:**
   - rà `bootstrap.config.ts` và các script tạo user local;
   - không còn nhận tên role cũ, hoặc nhận nhưng ánh xạ kèm cảnh báo.
6. **Frontend:**
   - rà `context/authSession.ts`, `SessionEirWorkspace.tsx`, `LiveEirHistory.tsx`, `SystemStatusPage.tsx` và các chỗ hiển thị tên role;
   - ẩn/hiện nút theo permission, không theo tên role.
7. **Test:** cập nhật
   - `auth.spec.ts`, `business-authorization.spec.ts`, `business-authorization.integration.spec.ts`, `business-writes.integration.spec.ts`;
   - `eir-session.integration.spec.ts`, `eir-verified.integration.spec.ts`;
   - `capabilities.controller.ts` (nếu liệt kê role);
   - bộ test cho ma trận 3 × permission;
   - test tự review bị chặn và test VIEWER không đọc EIR.
8. **Tài liệu:**
   - sau khi merge, đổi trạng thái BA 6.14 từ IMPLEMENTATION_PENDING sang IMPLEMENTED;
   - cập nhật TC042–TC046 và UAT.

## 3. Rủi ro

| Rủi ro | Mô tả | Giảm thiểu |
|---|---|---|
| DB nhóm đã có D10 | Migration `20261216100000_business_write_roles` đã chạy trên DB nhóm (enum có CATALOG_EDITOR, SHIPMENT_EDITOR). Không được sửa migration đã áp. | Viết migration mới tiếp nối; không reset DB nhóm; sao lưu bảng `auth_user` trước khi chạy |
| Tăng quyền ngoài ý muốn | User role kỹ thuật cũ nhận quyền rộng hơn | Xuất danh sách user trước migration, TV1 duyệt |
| Phiên còn hiệu lực | Phiên cũ mang permission v2 | Tăng `authVersion` hoặc revoke toàn bộ phiên khi deploy |
| Mất tách nhiệm vụ EIR | Một role giữ cả upload và review | Giữ kiểm tra theo user id ở server và test bắt buộc |
| Hồ sơ lịch sử | `docs/api`, `docs/evidence` và JSON evidence vẫn ghi role cũ | Giữ nguyên làm lịch sử; đã thêm ghi chú ánh xạ ở các file Markdown |

## 4. Điều kiện hoàn thành

- Backend: `npm run lint && npm run typecheck && npm test` xanh.
- Frontend: `npm run lint && npm run typecheck && npm run build` xanh.
- Migration chạy thử trên DB độc lập trước, rồi mới áp vào DB nhóm.
- Có bằng chứng kiểm tra thực chạy cho 3 role và cho chặn tự review.
