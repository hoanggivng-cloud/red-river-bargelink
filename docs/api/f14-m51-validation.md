# F14 M5.1 — Validation 15/12/2026

> **Ghi chú 16/12/2026 (BA 0.6):** tài liệu này là hồ sơ lịch sử của code `f14-mvp-rbac.v2`. OCR_UPLOADER, EIR_REVIEWER, CATALOG_EDITOR, SHIPMENT_EDITOR là role kỹ thuật cũ, ánh xạ sang PLANNER, PLANNER (người confirm khác người upload), ADMIN, PLANNER theo [bảng ánh xạ BA mục 6.14](../ba/BA-TV4.md). Phân quyền nghiệp vụ chốt 3 role ADMIN/PLANNER/VIEWER; hợp nhất code là IMPLEMENTATION_PENDING. Nội dung bên dưới giữ nguyên.

Baseline main `8542afc26402aad1ea3dbcb0154d9aaab35ea96a` (#79 merged). Branch `feature/f14-eir-browser-workflow`; mọi kiểm thử ghi trên container riêng `bargelink-f14-m51-disposable`, loopback 55446. [Contract](f14-eir-session-workflow-v1.md).

## Regression

- Backend lint/typecheck/build: PASS.
- Full Backend Jest: 658 PASS, 156 SKIP, 0 FAIL; SKIP gồm các integration suite yêu cầu env riêng.
- Required PostgreSQL integration: 105 PASS, 0 SKIP, 0 FAIL; auth/M3, M5, persistence và 16 test HTTP M5.1. Critical suites đã chạy riêng, không tính SKIP là PASS.
- Frontend lint/typecheck/build: PASS; full suite 195 PASS, 14 SKIP, 0 FAIL. Test mới kiểm upload/review permission tách, fail-closed capability/session, exact/missing/malformed snapshot.
- Prisma validation, git diff --check, relative docs links: PASS. Không có schema/migration mới; apply đủ 11 migration hiện có trên disposable DB.

Đầu lượt test phát hiện route inventory cần tăng 30→34 cho bốn mutation mới, lỗi formatting và state-in-effect trong component mới; đã sửa trước kết quả cuối. Không bỏ assertion/skip mới để che fail. Các lần harness chưa chạy trọn do thiếu uvicorn/selector quoting không tính là browser PASS.

## Browser và runtime thực

[JSON](../evidence/f14-m51/browser-results.json), [1440px](../evidence/f14-m51/verified-eir-1440.png), [390px](../evidence/f14-m51/verified-eir-390.png).

Chrome/CDP trên FE 5196 / BE 3354 / OCR 18562, đều loopback. Python venv mới cài base OCR dependencies, không đổi dịch vụ/venv hiện hữu hoặc OCR source. Không dùng OCR mock trong browser.

9 nhóm PASS:

1. A chỉ OCR_UPLOADER login qua M4, upload `services/ocr/tests/fixtures/port_valid_truck.pdf`; NestJS gọi OCR `/v1/extract` thật, lưu uploader UUID và source attempt/hash/revision trong PostgreSQL.
2. B chỉ EIR_REVIEWER login sau A logout; upload control disabled, đọc candidate, xác nhận thời điểm, gọi `/v1/validate` thật, confirm 200 và thấy F3 audit verified. SELECT readback actorId=reviewerUserId=B, uploader=A, source=session, revision=1, provenance=synthetic.
3. Duplicate 409; concurrent browser confirm/reject cho cùng snapshot trả một 200/một 409, đúng một audit.
4. Missing/invalid CSRF và missing/null/unapproved Origin bị từ chối 403.
5. Revoked và anonymous session bị từ chối 401; reload loại identity khỏi UI.
6. C có cả hai role upload own document; UI không cho self-review, HTTP cũng trả 403 và không có audit.
7. Legacy local JSON routes vẫn 404; không dùng dev-token và không fallback persistence.
8. F2 đọc 671 shipments synthetic, F5 đọc 30 scenarios (19 ADMITTED/11 REJECTED); fingerprint diem_nut/lo_hang/chuyen_sa_lan/bieu_phi/research_scenario/ke_hoach không đổi sau E2E, plans vẫn 0.
9. Upload JPEG fixture thật khi thiếu image engine trả 503, UI hiển thị lỗi, không persist document/audit giả.

Snapshot/actor/provenance và audit insertion failure rollback còn được kiểm qua PostgreSQL M5/HTTP suites. Browser F3 digitize + saved history, 390/1440px không overflow; không JS exception/console error/network transport failure. HTTP 401/403/404/409/503 trong JSON thuộc negative tests rõ ràng; không có fallback research-read 404 hoặc POST catalog/shipment/planning ngoài ý muốn.

Tài khoản A/B/C chỉ synthetic, password ngẫu nhiên trong temp private ngoài repo, không phải tài khoản demo được cấp phát. Không commit session token/cookie/CSRF/key. Evidence chỉ chứa synthetic UUID và trạng thái. Các test services tự dừng, không deploy.

## Giới hạn và verdict

Text-PDF extraction/validation/browser-confirm đã chạy thật. JPEG success/scanned PDF success chưa chạy vì runtime không có image extras/model; 503 là fail-closed, không tính OCR engine đạt. Bản gốc không có durable preview/download; người review đối chiếu fixture gốc riêng. Không kiểm production HTTPS hoặc shared deployment; chưa hoàn tất M6. Không thao tác accepted DB 55434/research DB 55439, không restart live watchers; checkout/memory/48 evidence files được đối chiếu riêng. CONDITIONAL cho merge sau independent review/CI; GO cho nghiệm thu workflow synthetic text-PDF ở topology đã test.
