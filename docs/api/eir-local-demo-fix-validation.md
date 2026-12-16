# PR #72 EIR safety contribution — verification 2026-12-14

Parent PR head: `0ab818d5ee164fd513d061adc1f43a33b31e4269`.
Main/merge base: `54a093f0d3fa78bd00df09554f19c127f730d037`.
Tests used a Git archive in temporary storage to preserve the running worktree's
Vite/NestJS watchers. A separate Git index creates additive local commits; no
additional Git worktree or source checkout was used.

| Check | Result |
| --- | --- |
| Backend lint/typecheck/build | PASS |
| Full Backend Jest | 462 PASS, 67 environment-gated SKIP, 0 FAIL |
| Backend HTTP e2e | 1 PASS, 19 environment-gated SKIP, 0 FAIL |
| EIR PostgreSQL persistence integration | 16 PASS, 0 FAIL |
| Frontend lint/typecheck/build | PASS |
| Full Frontend suite | 145 PASS, 8 environment-gated SKIP, 0 FAIL |
| Frontend safety + F10 regression | 12 PASS, 0 FAIL |
| Git diff whitespace validation | PASS |

PostgreSQL integration used a separate PostGIS 16 container with temporary
storage at loopback port 55439, database `bargelink_pr72_fix_test`. Migration and
mutation tests touched only that disposable database, not the accepted demo DB.
Confirm/reject, audit insertion rollback, stale snapshots, concurrent reviews,
actor metadata and ordered history readback passed.

Real child-process tests demonstrate exclusive ownership, second-owner denial,
normal release and fail-closed locking after SIGKILL. The owner rejects duplicate
same-document review and retains successful different-document reviews. Failed
rename leaves original state/audit intact and cleans its own temporary file.
Invalid JSON/schema/relationships are rejected without overwrite. Missing path
cannot fall back to PostgreSQL. Symlink storage is refused.

HTTP regression covers missing snapshot 400, stale attempt/hash/revision 409,
terminal duplicate 409, unknown UUID 404, forged actor remaining unverified,
forged provenance rejection and missing/foreign Origin 403. Mocked OCR failure
leaves no false document/audit and the next request can recover.

Chrome/CDP used a separate headless profile with test ports 5178/3301. Demo login,
explicit Backend selection, rejection with the displayed snapshot, persisted F3
audit metadata and capability-disabled upload passed. Disabled capability was
simulated only in the test browser. Layout client/scroll widths were respectively
320/320, 390/390, 900/900 and 1440/1440; no JavaScript exception was recorded.
The browser fixture was prepared offline in the synthetic test store and is not
claimed as live extraction evidence.

The existing OCR service answered health, but actual fixture extraction through
the temporary backend returned 502 `OCR_UPSTREAM_ERROR`. No existing service was
restarted or OCR algorithm changed. The optional real-OCR workflow is unverified
in this runtime and remains an environment-gated skip. Health is not readiness.

Limitations: F14 remains unimplemented; audit covers only confirm/reject; store
supports one owner on a local filesystem; crash locks require manual recovery;
power-loss durability is not guaranteed; preview bytes are separate. The large
Hybrid evidence build warning remains. See [safety contract](eir-local-demo-safety-v1.md).

Ready for owner review; merge requires review, remote CI for combined commits,
and a decision on live OCR verification. No push/merge was performed.
