# TV6 UI fidelity comparison

> **Curation note:** the 32 screenshots behind this comparison are kept locally and are not committed. They predate later UI work (branding, rebuilt dashboard, navigation cleanup, F1 catalogue map, CSS login scene), so they no longer show the current UI. They also contain exact duplicates: the after/current and after/tv6-reference Overview captures are identical, and five before/after tv6-reference pairs are identical. This README is kept as a dated record of the method and results; it is not visual proof of the current UI.


Reference: `origin/feat/tv6-frontend-f1-f13` at `714da7a824daf00439598f57c4a1fe4ae47ddd39`, whose parent `9ec73007af4a87fab53c706f70308ef92754a9c0` contains the TV6 F1–F13 baseline. The refinement commit was applied as a frontend-only patch; no branch was merged or checked out.

## Capture method

- Installed Chrome headless with a fresh isolated profile (temporary directory outside the repository); no user Chrome session was controlled.
- Reference and integration app were captured at 1440 × 1000 for the same eight routes: overview, shipments, EIR, planning, results, comparison, what-if, and catalog.
- Captures use the explicitly labeled TV6 Demo/Mock mode for design comparison. They do not claim live API behavior.
- `before/` records the integrated UI before the TV6 refinement; `after/` records the current integration and matching TV6 reference. Each folder contains separate `current/` and `tv6-reference/` screenshots.

## Comparison results

The pre-fix UI was missing the latest local Be Vietnam Pro fonts, TV6 palette/spacing/card refinements, demo account/session pill, and updated sidebar chrome. The current after captures show these restored. Navigation and main content remain present on all eight routes. Text extraction counts match exactly on Overview, Shipments, Planning, Results, Comparison, and What-if. EIR has nine additional current characters and Catalog has 140 additional current characters because those screens retain the integration's live EIR and TV2 research tabs.

## Live integration boundaries

The screenshots are visual checks only. Existing live integration evidence remains at:

- `docs/evidence/optimizer-live-browser/` for real React → NestJS → Python optimizer requests.
- `docs/evidence/f3-live-eir/` for persisted synthetic OCR history read through NestJS and rendered in headless Chrome.
- TV2 research reads continue through the existing NestJS API client and remain labeled research/unverified.

The API clients and live integration components were not changed by the TV6 UI restoration. A fresh PostGIS-backed TV2/EIR API run was unavailable in this correction pass because the Docker socket denied access; no new live API pass is claimed here.
