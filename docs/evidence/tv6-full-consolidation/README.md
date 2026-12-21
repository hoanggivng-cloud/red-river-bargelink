# F1–F14 frontend consolidation on the TV6 design

> **Ghi chú 16/12/2026 (BA 0.6):** tài liệu này là hồ sơ lịch sử của code `f14-mvp-rbac.v2`. OCR_UPLOADER, EIR_REVIEWER, CATALOG_EDITOR, SHIPMENT_EDITOR là role kỹ thuật cũ, ánh xạ sang PLANNER, PLANNER (người confirm khác người upload), ADMIN, PLANNER theo [bảng ánh xạ BA mục 6.14](../../ba/BA-TV4.md). Phân quyền nghiệp vụ chốt 3 role ADMIN/PLANNER/VIEWER; hợp nhất code là IMPLEMENTATION_PENDING. Nội dung bên dưới giữ nguyên.

Evidence for branch `feature/frontend-tv6-full-consolidation`, based on `origin/main` `1c03c0c`.
Captured on 15/12/2026 with Chrome headless.

The screenshots are JPEG to keep the repository small:

- quality 50;
- wide shots scaled to 960 px wide;
- full-page shots cut to the top 2400 px.

The full-resolution PNG files stayed in the local scratch area and are not committed.

## Environment

- **Network:** a disposable stack on loopback only.
- **Backend:** NestJS, identical to `origin/main`, on port 3360.
  - Normal profile:
    - on: `AUTH_ENABLED`, `EIR_SESSION_WORKFLOW_ENABLED`, research read;
    - off: every business write flag.
  - Planning profile (P2), for `flows/p2-*` only:
    - `RESEARCH_PLANNING_ENABLED=true` on both the Backend and the optimizer;
    - catalog writes and the planning worker stayed off.
- **Database:** a disposable PostgreSQL/PostGIS database whose name ends in `_test`.
  - It holds the research fixture: 671 shipments, 30 scenarios (19 ADMITTED / 11 REJECTED).
- **Accounts:** synthetic only.
- **Not used:** any accepted demo database or the live demo environment.

## Folders

| Folder | Content |
|---|---|
| `routes/` | 18 route states × 1440 / 768 / 390 px, ADMIN session, Backend mode (54 files) |
| `before-after/` | Screens changed by this branch: `*-before.jpg` is `origin/main` + PR #82, `*-after.jpg` is this branch |
| `flows/` | Functional flows: EIR upload/review/self-review block/audit, viewer denial, F5/F6 and P2 planning, dialogs |
| `browser-regression-results.json` | Status and note of every browser regression case (no cookies, tokens or passwords) |

## Route states (`routes/`)

| State | Route | Feature |
|---|---|---|
| overview | `#/overview` | F11 dashboard |
| catalog-locations, catalog-routes, catalog-tariffs | `#/catalog?tab=…` | F1 |
| shipments | `#/shipments` | F2 |
| eir-digitize | `#/eir?tab=digitize` | F3 (session workspace from PR #82) |
| eir-live | `#/eir?tab=live` | F3 saved records |
| eir-statistics | `#/eir?tab=statistics` | F10 |
| planning-f4, planning-f5, planning-hybrid | `#/planning?tab=…` | F4, F5 |
| results, results-hybrid | `#/results` | F6, F9, F13 |
| comparison, comparison-green, comparison-hybrid | `#/comparison` | F7, F11 emissions |
| what-if | `#/what-if` | F12 |
| system-status | `#/system-status` | status page |

## Automated audit (local harness)

The audit covered 18 routes at 3 widths. It ran in two modes:

- ADMIN in Backend mode;
- Demo/Mock.

It also ran at 1440 px for PLANNER, EIR_REVIEWER and VIEWER. After plan creation, it ran again for PLANNER at all 3 widths.

The audit looked for:

- browser-default controls: grooved fieldset, outset buttons, inset inputs, unstyled select, unstyled table;
- horizontal overflow;
- JavaScript exceptions.

| | Before (main + #82) | After |
|---|---|---|
| Browser-default controls | `eir-live` (fieldset, native file input, 3 buttons, select), `results` (unstyled lot select) | none; the only hit is the heuristic for the visible, styled file input |
| Horizontal overflow | 0 | 0 |
| JS exceptions | 0 | 0 |
| Demo/Mock `eir-live` | called the Backend and showed a 401 | shows a demo notice, no Backend call |
| PLANNER/VIEWER `eir-live` | generic 403 error | permission notice, no Backend call |

The audit also checked the dialogs and the navigation drawer at 1440, 768 and 390 px:

- Dialogs: shipment, Excel import, location, route, tariff and the F13 report, plus the detail drawers. All of them stay in view, close with Esc and now take focus when they open.
- Mobile navigation drawer: opens, closes, and now moves focus inside.

## Not covered

- HTTPS deployment.
- Browsers other than Chrome.
- Scanned PDF and JPEG OCR. The base OCR runtime answers 503 for these; this behaviour is unchanged.
