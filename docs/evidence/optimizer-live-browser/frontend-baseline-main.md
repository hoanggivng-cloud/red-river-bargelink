# Existing Frontend failures on `origin/main`

Verified after `git fetch origin --prune`. `origin/main` and the current branch
both resolve to `0985cd0`. To avoid changing branches or the existing worktree,
the baseline source was extracted with `git archive origin/main` into a
temporary directory under `/private/tmp`, with the existing Frontend
`node_modules` linked for test execution.

The clean baseline reproduced the same failures:

- `npm run test:p0`: 7 passed, 2 failed. F2 cannot open missing
  `apps/frontend/public/templates/excel-import-v1.xlsx`; F3 cannot open missing
  `apps/frontend/public/eir-fixtures/icd_valid_barge.pdf`.
- `npm run test:f10`: 6 passed, 1 failed. The byte-identical TV3 OCR fixture
  comparison reports different request/response bytes versus the current
  `services/ocr/contract/examples` files.

The current branch reproduces these same three failure cases. No P0 fixtures or
F10/source evidence were changed for this task.
