# PR #59 conflict resolution — 11/12/2026

PR: `feature/tv2-data-hybrid-research` → `main`.
Fetched feature HEAD: `9e7ac3266e90f488dd6c8d05eb65b965657fa584`.
Fetched main HEAD: `81b313345b3e05aa2cfae5db851a9d22537491f2`.
Common ancestor: `b35907d612c7fe80f6981cc167d2a1f3ae245847`.

## Cause and retained content

The common ancestor contains neither conflicting file. Both branches independently
added `data/research/node-coordinate-review-v1-2026-12-10/README.md` and `manifest.json`;
Git therefore reports exactly two **add/add** conflicts, not divergent coordinates.

- Main commit `a6ddbf7` imported a selected DATA-18C snapshot for the live-data MVP.
  Its README has 17 lines of importer/provenance/isolated-database instructions.
- The feature contains the full 146-line DATA-18R/18C research dossier and the
  regression-scope correction accepted in `f5969c49041b4cdb0f7235f7a25b45eaddba63f2`.
- Final README retains the entire feature dossier and appends the entire main MVP
  documentation under section 6. No main instruction or research limitation is discarded.
  README is explicitly excluded from manifest inputs by `build_decisions.py`.
- Final coordinate manifest is **byte-identical to the feature**, not regenerated or
  assembled with Accept Both. The sole JSON difference from main is the checksum of
  `test_node_coordinate_review.py`: main has
  `10d41eb94f5240a859461d36e7b3e2108a75daa2e5af5e40c32ef9650c2d5175`;
  feature/final has
  `c81752cb63a1fc4069782bc60e2b7e4ecd456768b66714971ffc90e3e4a60c6f`.
  The final checksum matches the actual existing test. That test separates frozen
  data protection from application changes inherited from main; no test is edited here.

Coordinate manifest SHA-256 retained:
`dd3064446e0c0c37bccc41dd4feb5492938dac9869669ce3061886c2e1b06953`.
Coordinate CSV SHA-256 remains
`35a0321d17cef2c372959737909d05e77c4fd283365cb042ae8f314336c8c1aa`,
identical on main and feature. All 21 manifest input digests match actual files.
Research/verification flags, coordinates, provenance, evidence and LOCAL_ONLY policy are unchanged.

## Authorized derived inventory refresh

Main's source inventory pinned the older coordinate manifest and the older tariff
package manifests. Keeping the correct feature manifests made `build_inventory.py --check`
report stale metadata, while the same check on original main passed.

The user explicitly authorized regenerating **inventory metadata with manifest revision
traceability**, while retaining source data and Source Lock. The existing builder was used;
no digest was invented or manually substituted to bypass validation.

Only `manifest_sha256` and `notes` change in four inventory rows:

| Inventory row | Manifest revision already present on feature |
|---|---|
| `locations.data18c` | `f5969c49041b4cdb0f7235f7a25b45eaddba63f2` |
| `tariffs.barge-price` | `4bc98f1b0893005bb56a4642d5c27c9b0e08f8eb` |
| `tariffs.road-price` | `4bc98f1b0893005bb56a4642d5c27c9b0e08f8eb` |
| `tariffs.handling-price` | `4bc98f1b0893005bb56a4642d5c27c9b0e08f8eb` |

All eight primary source CSVs, source revisions, artifact hashes, row counts, statuses
and readiness fields are unchanged from main. The builder records manifest revisions
in notes and writes its derived JSON with explicit LF for reproducibility.
The inventory CSV and its own manifest were regenerated. No source-package manifest,
Source Lock entry, raw source or data value was changed by this refresh.

## Verification

Tests ran on an isolated local Git fixture containing the exact proposed merge tree
with both original parents. This permits existing ancestry guards to run unchanged
before committing the real feature merge. Main, the original feature worktree, stash,
and the earlier migration audit worktree are preserved.

| Check | Result |
|---|---|
| Coordinate, protected-scope negative tests, Source Lock v2, Pipeline Guard tests, Hybrid tests | **441 PASS, 3 SKIP** |
| Three skipped tests | Optional Hybrid TV1 runtime/MC parity tests; not enabled or counted as passed |
| JSON / coordinate manifest closure | PASS; 21 actual input SHA-256 matches |
| Inventory builder `--check` | PASS; all 8 source artifacts and manifest hashes match |
| Hybrid builder `--check` | PASS; 156 outputs, 0 mismatches |
| Source Lock v2 `--check` | PASS; lock file unchanged from feature |
| Pipeline Guard with explicit external root `E:/DATTSM` | PASS; 397 entries, zero changed/missing, 7 historical snapshots and graph verified |
| Data pipeline `--check` | PASS; 17 outputs, no missing files created |
| Conflict markers / unmerged index entries / deletions | None |
| Resolution and inventory diff whitespace | PASS |
| Backend/Frontend/Optimizer source | Identical to fetched main; no owner code changed |
| BASE / operational data / approved or verified flags | Unchanged |

The initial sandboxed tests hit Windows tempfile permission errors. Rerunning with
normal tempfile access removed those environment errors. Two ancestry tests also
correctly rejected the unfinished merge before its two-parent shape was represented
in the verification fixture. One fixture run inherited a real external-data-root
environment variable and failed two simulated-missing-graph tests; removing that
variable produced the 441/3 result above. No assertion, skip condition or expected
result was modified to obtain this result.

The full merge diff includes pre-existing main whitespace findings in
`docs/api/tv5-f4-break-even-api-v1.md` and
`docs/evidence/optimizer-live-browser/cors-preflight.txt`; both remain byte-identical
to main. The conflict-resolution/metadata diff is whitespace-clean. Hosted CI and
operational readiness are not claimed by local data-integrity checks.

The final merge commit SHA and GitHub mergeability are reported after push in the
task response; this document cannot embed its own commit hash. No force-push, main
push, PR merge, BASE deletion or operational-data activation is authorized here.
