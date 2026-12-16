# Session EIR workspace styling — before/after

> **Ghi chú 16/12/2026 (BA 0.6):** tài liệu này là hồ sơ lịch sử của code `f14-mvp-rbac.v2`. OCR_UPLOADER, EIR_REVIEWER, CATALOG_EDITOR, SHIPMENT_EDITOR là role kỹ thuật cũ, ánh xạ sang PLANNER, PLANNER (người confirm khác người upload), ADMIN, PLANNER theo [bảng ánh xạ BA mục 6.14](../../ba/BA-TV4.md). Phân quyền nghiệp vụ chốt 3 role ADMIN/PLANNER/VIEWER; hợp nhất code là IMPLEMENTATION_PENDING. Nội dung bên dưới giữ nguyên.

Captured 15/12/2026 with headless Chrome 158 against a disposable loopback stack
(PostgreSQL `_test` DB, NestJS with `AUTH_ENABLED` + `EIR_SESSION_WORKFLOW_ENABLED`,
base OCR runtime). Synthetic accounts and synthetic EIR fixtures only. Each image is
clipped to `[data-testid=session-eir-workspace]`.

| State | Account | Before (main `9abacd4`) | After |
|---|---|---|---|
| Pending document, review form, 1440 px | EIR_REVIEWER | [before](before/reviewer-pending-1440.png) | [after](after/reviewer-pending-1440.png) |
| Pending document, review form, 390 px | EIR_REVIEWER | [before](before/reviewer-pending-390.png) | [after](after/reviewer-pending-390.png) |
| JPEG upload without image engine (HTTP 503), 390 px | OCR_UPLOADER | [before](before/uploader-error-503-390.png) | [after](after/uploader-error-503-390.png) |
| No `eir:read` permission, 1440 px | VIEWER | [before](before/viewer-no-permission-1440.png) | [after](after/viewer-no-permission-1440.png) |

The 503 upload persisted no document. No confirm/reject was issued while capturing.
Document overflow was 0 at 390 and 1440 px in every captured state.
