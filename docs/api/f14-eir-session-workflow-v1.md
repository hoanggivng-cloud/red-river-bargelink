# F14 M5.1 — EIR browser session workflow, synthetic/local

> **Ghi chú 16/12/2026 (BA 0.6):** tài liệu này là hồ sơ lịch sử của code `f14-mvp-rbac.v2`. OCR_UPLOADER, EIR_REVIEWER, CATALOG_EDITOR, SHIPMENT_EDITOR là role kỹ thuật cũ, ánh xạ sang PLANNER, PLANNER (người confirm khác người upload), ADMIN, PLANNER theo [bảng ánh xạ BA mục 6.14](../ba/BA-TV4.md). Phân quyền nghiệp vụ chốt 3 role ADMIN/PLANNER/VIEWER; hợp nhất code là IMPLEMENTATION_PENDING. Nội dung bên dưới giữ nguyên.

Baseline main `8542afc26402aad1ea3dbcb0154d9aaab35ea96a` đã merge #79. Contract bổ sung theo chỉ thị triển khai M5.1 của người dùng ngày 15/12/2026; không đổi D1–D9 khỏi IMPLEMENTER_DECIDED hoặc tạo approval nhóm. M5.1 chỉ cho môi trường kiểm thử cô lập, không phải mở EIR vận hành/production.

## Gate và sự tách biệt

`EIR_SESSION_WORKFLOW_ENABLED=false` mặc định. Khi true phải có AUTH_ENABLED, loopback_http, NODE_ENV development/test, DB PostgreSQL loopback tên kết thúc `_test`, không 55434/55439. Các cờ EIR_UPLOAD_ENABLED/EIR_REVIEW_MUTATIONS_ENABLED/EIR_LOCAL_DEMO_ENABLED phải false, EIR_LOCAL_STORE_PATH trống. Validator từ chối tổ hợp sai; repository M5 tiếp tục kiểm isolated PostgreSQL và synthetic. Backend auth profile buộc listen loopback; guard dùng socket peer thật, không proxy headers.

Capability `eirSessionWorkflow=true` mô tả route session đã bật, không cấp permission và không bảo đảm image engine có sẵn. `eirBrowserMutations=false` của luồng dev-token cũ giữ nguyên; `requiresM5`, dev-token, local JSON guards không bị gỡ. Không thể dùng flag mới để mở route cũ hoặc truy cập JSON store. Không đưa dev-token vào browser. CORS không thay auth/CSRF.

## API mới dưới /api/v1/eirs/session/documents

| Method/path | Permission | Contract |
|---|---|---|
| GET / | eir:read | `{data: detail[]}`, tối đa 20 hồ sơ synthetic có uploader session, mới nhất trước; không gộp JSON/legacy |
| GET /:documentId | eir:read | Detail/snapshot/audit và reviewEligibility; record legacy không rõ uploader hoặc non-synthetic trả 404 |
| POST / | eir:upload | Multipart file + dataLabel=synthetic; 201 detail |
| POST /:documentId/validate | eir:validate | expectedAttemptNumber, expectedContentSha256, pageNumber, editedFields, eventTimeConfirmed; 200 validation/candidateFields |
| POST /:documentId/confirm | eir:review | expectedAttemptNumber, expectedRevision, expectedSnapshotHash, pages; 200 detail |
| POST /:documentId/reject | eir:review | cùng snapshot tuple và reason; 200 detail |

Tất cả cần session cookie thật. Mutation cần exact approved Origin khác null và synchronizer X-CSRF-Token; Sec-Fetch-Site cross-site bị từ chối. Không nhận actorId/source/verification trong body. Các role không có wildcard: ADMIN không tự có upload/review; OCR_UPLOADER tách EIR_REVIEWER. Người có cả hai role vẫn không tự review.

`detail` tái dùng document/attempts/snapshot/audit contract hiện có; thêm `reviewEligibility:{canReview:boolean,reason:string|null}`. Không xuất user ID/tên của người khác qua response; actor trong DB vẫn UUID/FK verified. UI hiển thị trạng thái xác minh, current session ở topbar, không gán current user vào audit cũ.

Workflow này không hỗ trợ shipmentId binding (400), tránh suy ra quyền trên shipment vận hành từ permission upload. Snapshot gắn với document/attempt, không cần shipmentId. Quyền/binding shipment tương lai cần contract riêng.

## Validation và transaction

PDF/JPEG/PNG, magic bytes/MIME khớp, ≤10 MiB và admission giới hạn hiện có. OCR còn áp page/pixel limits; extraction/validation chỉ qua NestJS tới Python, không frontend gọi Python. Chỉ persist sau extraction thành công, pending và có synthetic marker. dataLabel real/estimated bị từ chối, không auto-promote provenance từ session hay marker. Marker là điều kiện bảo thủ cho fixture, không bằng chứng tính đúng của nội dung.

Uploader được lưu từ session trong transaction tạo document + attempt. Confirm/reject tái dùng [M5 PostgreSQL transaction](f14-eir-verified-audit-mvp-v1.md): live session/permission recheck với auth fence, document lock, uploader khác reviewer, source attempt/hash/revision, status + audit atomic; rollback khi insert lỗi; duplicate/stale/concurrent thất bại không có success audit giả. Upload/OCR/validate không được giả là review event.

400 invalid/missing snapshot/actor field; 401 anonymous/revoked; 403 permission/CSRF/Origin/self-review; 404 disabled/unknown/legacy document; 409 stale/terminal/concurrent; 415 media mismatch; 422 invalid candidate hoặc không phát hiện synthetic marker; 503 engine unavailable; 5xx/timeout không trả false success. Client không tự replay quyết định; phải reload sau conflict/uncertain result.

## F3 và thiết kế TV6

Tab Số hóa EIR dùng session workspace chỉ khi Backend capability rõ ràng bật. Layout dùng SectionCard/btn/field và typography TV6 hiện có. Upload và review tách controls, eligibility từ server chỉ bổ sung UI; Backend vẫn quyết định. Refresh list, candidate edits, xác nhận thời điểm, validation và snapshot tuple dùng đúng document đang xem. Đổi tài khoản remount state; không lưu credential trong browser storage.

Tab Hồ sơ đã lưu và dashboard đọc session API khi mode mới bật, không fallback sang JSON/research-read sau lỗi session. Khi capability không bật, các luồng cũ và gate M4/M5 vẫn giữ nguyên. F10 không biến thành full audit log. Danh sách chỉ là 20 hồ sơ gần nhất, không phải tổng EIR toàn hệ thống.

## Khởi động an toàn để test

Chỉ tạo database/container disposable riêng. Không dùng accepted DB 55434 hoặc research DB 55439. Apply migrations hiện có (không có migration mới M5.1). Cấu hình secret/cookie/session và bootstrap user theo [M2](f14-backend-session-mvp-v1.md), mật khẩu ngẫu nhiên do người vận hành nhập, không default account.

Ví dụ topology đã test: PostgreSQL 55446, NestJS 3354, Vite 5196, OCR 18562, tất cả 127.0.0.1. AUTH_PUBLIC_ORIGIN và FRONTEND_ORIGINS bằng http://127.0.0.1:5196; VITE_API_BASE_URL=http://127.0.0.1:3354/api/v1; không Vite proxy. AUTH_ENABLED=true, AUTH_COOKIE_PROFILE=loopback_http, EIR_SESSION_WORKFLOW_ENABLED=true; mọi legacy EIR/catalog/planning write flag false, local-store path trống. Keys chỉ ở Backend.

OCR base dependencies hỗ trợ PDF có lớp chữ; health 200 không bảo đảm image/scanned engine. Image engine cần extra dependencies/model của TV3; thiếu phải báo 503 và không persist. Không thay algorithm, INSTALL_OCR hay production cookie/Origin policy để chạy demo. Xem [validation](f14-m51-validation.md).

Bản gốc tiếp tục xử lý trong bộ nhớ theo contract hiện hữu, không có durable file preview/download ở M5.1; metadata/hash và OCR attempt được lưu. Reviewer kiểm fixture gốc riêng, UI nói rõ giới hạn này. Không thêm raw document storage hoặc chính sách retention ngoài contract.

## M6 và giới hạn còn lại

M5.1 kiểm chứng HTTP loopback trên Chrome, không HTTPS production, shared/LAN/proxy/NAT hoặc multi-browser. Cần TV3/runtime image + scanned PDF E2E đầy đủ, HTTPS/cookie/CSRF topology, resource permission cho shipment binding nếu mở, retention/privacy/dependency review, tải và revocation concurrency rộng hơn. Giới hạn admission theo process và auth fence serialize transaction ngắn chưa benchmark tải. Không production readiness; independent reviewer và CI vẫn là gate merge.
