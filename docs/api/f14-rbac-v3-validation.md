# RBAC v3 — validation ban đầu ngày 17/12/2026

> Snapshot lịch sử của lần giao đầu. 12 lỗi HTTP E2E bên dưới đã được xử lý trong [completion validation](f14-rbac-v3-completion-validation.md); xem báo cáo đó cho kết quả hiện hành.

## Baseline và phạm vi

- Source phát triển: `b9ba6010b315d30ebff4843efec28230ebde5c0a` (main/PR #101), kiểm lại remote trước giao hàng.
- PR #99 còn OPEN ở thời điểm kiểm tra; không được tích hợp thủ công vào nhánh này.
- Clone riêng, không sửa worktree acceptance. DB/volume/container test riêng, PostgreSQL loopback55451; UI5197/Backend3358/OCR18602/optimizer18601. Không migrate/import/cutover DB55449/55434/55439.
- Tài liệu BA: `docs/ba/BA-TV4.md` mục6.14 và `docs/ba/rbac-migration-plan.md`. Single-role và từ chối mixed catalog import là IMPLEMENTER_DECIDED theo chỉ dẫn tác vụ.

## Kết quả thực chạy

| Nhóm | PASS | FAIL | SKIP / DESELECTED | Ghi chú |
|---|---:|---:|---:|---|
| Backend Jest đầy đủ + disposable PG + OCR HTTP | 872 | 0 | 7 SKIP | 85 suite chạy; session, RBAC, planning repository, EIR, rollback |
| PG trọng tâm (subset của nhóm trên) | 131 | 0 | 0 | Không cộng hai nhóm thành tổng độc lập |
| Frontend đầy đủ | 218 | 0 | 14 SKIP | Có tests v3 nav/routes/parser/permission∩capability |
| Backend legacy HTTP DB E2E | 8 | 12 | 0 | Lỗi đã có trên baseline, xem dưới |
| Cùng HTTP DB E2E trên archived main nguyên trạng | 8 | 12 | 0 | So sánh trực tiếp, cùng DB test/cấu hình |
| OCR pytest | 360 | 0 | 4 SKIP | Venv test riêng; image OCR thật kiểm thêm qua Chrome/container |
| Optimizer pytest | 516 | 0 | 10 DESELECTED | Theo selection mặc định của repo |

Backend và Frontend lint/typecheck/build: PASS. `git diff --check`: PASS. Vite cảnh báo bundle evidence lớn vẫn còn; không tăng ngưỡng để che cảnh báo.

Fresh Prisma deploy 15 migrations: PASS trên DB mới. Upgrade rehearsal: thực thi 14 migration baseline, tạo user/EIR/audit synthetic, áp DDL v3, kiểm policy fence, mapping, replay, constraint NULL/empty/multi/legacy, rollback và fingerprint historical EIR/audit không đổi: PASS. Rehearsal là SQL thực trên PostgreSQL, không phải khẳng định đã chạy `prisma migrate deploy` upgrade trên acceptance. Harness `apps/backend/scripts/verify-rbac-v3-upgrade.ts`: chỉ nhận NEW EMPTY DB loopback `*_test`; đặt `RBAC_UPGRADE_TEST_DATABASE_URL` rồi chạy `npx tsx scripts/verify-rbac-v3-upgrade.ts` trong Backend. Không tái sử dụng DB có bảng.

## Chrome/CDP thực

4 account synthetic / 3 role: ADMIN, PLANNER A, PLANNER B, VIEWER. Không đưa password/cookie vào Git.

- 390/768/1440px; dashboard, catalog, shipments, Hybrid và results: 60 tổ hợp account/viewport/route, không document overflow.
- Mỗi role có landing/quicklinks/menu riêng, giữ TV6. Unauthorized catalog/shipment actions ẩn; VIEWER EIR và ADMIN/VIEWER F4 direct URL bị chặn.
- Login, refresh khôi phục session, logout: PASS. Negative POST có cookie/CSRF hợp lệ bị server403 theo permission; không chỉ dựa nút disabled.
- ADMIN tạo hai location synthetic bằng modal thật; không có shipment/research-plan/EIR write permission.
- PLANNER tạo lô bằng form, Excel shipment-only dry-run rồi atomic import; filtered totals 2 lô/3container/4TEU dù page limit1.
- PLANNER A upload textPDF/JPEG/scannedPDF bằng OCR thật, lưu originals và SHA256; review của chính uploader ẩn. PLANNER B xác nhận một phiếu, duplicate-content confirm409 và hai reject; giao diện hiển thị actor đã được Backend xác minh.
- PostgreSQL F10 trả confirmedDocuments1/distinctContent1; pending/rejected không tính thành confirmed.
- F5 có30 scenario, tạo một plan synthetic được phép ở môi trường test riêng; F6 đọc kết quả đã lưu.
- Runtime exception0, console error0, failed network0 trong lượt hoàn chỉnh. Các HTTP403/409 chủ đích thuộc negative tests, không phải lỗi không mong đợi.
- Chống self-review, stale/duplicate/concurrent, audit rollback và revoked session được kiểm thêm trong suite PostgreSQL; không tuyên bố đã thực hiện từng concurrency case bằng thao tác tay Chrome.

## Nợ kiểm thử và giới hạn

**12 lỗi legacy HTTP E2E vẫn còn, không được tính PASS.** Năm suite cũ (`imports`, `shipments`, `routes`, `tariffs`, `locations`) gửi mutation không có cookie/session/CSRF/Origin, kỳ vọng201/400 nhưng guard hiện hành trả401. Reproduce bằng archived source main b9ba601 cho đúng cùng kết quả12FAIL/8PASS. Test workbook mixed trước đây còn dựa mô hình có thể cùng ghi catalog+shipment; v3 không cho một role làm điều này. Cần chuyển fixture/setup sang session-aware và tách catalog setup/import shipment-only, giữ bài mixed-workbook403 riêng. Không tắt guard, skip bài hoặc cho ADMIN wildcard để làm xanh. Các bài session-aware v3 và Chrome kiểm các luồng được phép thực tế, nhưng không thay đổi trạng thái FAIL của suite cũ.

Bảy Jest SKIP là các integration optimizer chưa được bật trong lượt full-suite; các kiểm thử auth/EIR/role-migration được yêu cầu đều chạy. Optimizer pytest và browser F5 real solve cung cấp bằng chứng riêng. Frontend14SKIP là các bài live optional theo điều kiện môi trường, không phải PASS; OCR4SKIP là bài engine optional trong venv CPU test. HTTPS production không được kiểm trong milestone này; cookie/CSRF/Origin cũ được giữ nguyên, không suy ra production readiness từ loopback.

## Trạng thái giao hàng

- **IMPLEMENTED_AND_TESTED**: registry ba role, single-role auth boundary, policy version fence, manifest migration/quarantine/revoke/rollback, three-role UI, EIR separation of duties và mixed import403.
- **IMPLEMENTED_NOT_TESTED**: không tuyên bố các profile deployment ngoài topology loopback đã được kiểm.
- **BLOCKED_BY_APPROVAL**: mapping/cutover từng acceptance/real user, production/shared deployment, independent code/security review.
- **NOT_IMPLEMENTED**: user-management API và plan-finalize API (permission dự phòng), nâng cấp legacy HTTP E2E sang session-aware.

Khuyến nghị **CONDITIONAL** cho independent review; không coi là GO cutover hoặc production. Giữ PR Draft trong khi nợ legacy HTTP E2E chưa được xử lý/đánh giá độc lập. Không merge hoặc auto-merge.
