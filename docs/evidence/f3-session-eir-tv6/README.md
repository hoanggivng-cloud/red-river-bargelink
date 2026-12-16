# F3 EIR: F14 session workspace on the TV6 layout

> **Ghi chú 16/12/2026 (BA 0.6):** tài liệu này là hồ sơ lịch sử của code `f14-mvp-rbac.v2`. OCR_UPLOADER, EIR_REVIEWER, CATALOG_EDITOR, SHIPMENT_EDITOR là role kỹ thuật cũ, ánh xạ sang PLANNER, PLANNER (người confirm khác người upload), ADMIN, PLANNER theo [bảng ánh xạ BA mục 6.14](../../ba/BA-TV4.md). Phân quyền nghiệp vụ chốt 3 role ADMIN/PLANNER/VIEWER; hợp nhất code là IMPLEMENTATION_PENDING. Nội dung bên dưới giữ nguyên.

Full-page screenshots of the integrated F3 screen (`#/eir?tab=digitize`): app shell, PageHeader, EIR tabs and workspace.
Captured on 15/12/2026 with Chrome headless at 1440 px and 390 px.

Environment:

- Disposable stack on loopback: NestJS on 3360 with `AUTH_ENABLED=true` and `EIR_SESSION_WORKFLOW_ENABLED=true`, and every business write flag off.
- Base OCR runtime: text PDF is supported; JPEG and scanned PDF return 503.
- Database: a disposable PostgreSQL database whose name ends in `_test`.
- Accounts: synthetic accounts only.
- No accepted demo database or live demo environment was used.

| File | What it shows |
|---|---|
| `tv6-baseline-mock-*.png` | TV6 F3 design in Demo/Mock mode (`LegacyEirWorkspace`, unchanged), used as the reference |
| `before-pr81-*.png` | The F14 session workspace with PR #81 applied: styled controls, but a separate two-card layout (0 of 3 TV6 cards) |
| `after-*.png` | This branch: the same three TV6 cards, intake grid, document queue, field cards and actions bar (3 of 3 TV6 cards) |

The "after" states are:

- **Reviewer B, pending document.** Fields are editable and the event-time checkbox is shown.
- **Reviewer B, confirmed document.** Read-only, with the verified audit timeline.
- **Uploader A, file selected.** Upload is enabled.
- **Uploader A, JPEG upload.** The base runtime answers 503; the alert is shown and no row is persisted.
- **Viewer.** No `eir:read`; permission notices are shown.

Measured on every "after" state, at both widths:

- Horizontal overflow: 0. No element extends past the right edge.
- Page exceptions: 0.

Role flows were re-run on this branch against the same disposable stack. All passed:

- A uploads `port_valid_truck.pdf` and B validates and confirms it, at 1440 px and at 390 px. Each run produced one audit row with `confirmed`, `verified` and `session`.
- An account holding both OCR_UPLOADER and EIR_REVIEWER cannot review its own upload. The buttons are disabled, the API answers 403 `EIR_SELF_REVIEW_DENIED`, and no audit row is written.
- The viewer is denied: the list API answers 403.
- The admin can read the audit at 390 px, with upload and confirm disabled.
