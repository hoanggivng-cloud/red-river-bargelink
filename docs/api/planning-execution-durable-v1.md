# Durable Planning Execution Foundation v1

Status: **TV5 Backend Foundation — worker execution draft; worker disabled by default; no public Planning POST**.

This document describes the additive persistence foundation in migrations `20261203000000_planning_durable_execution_v1` and `20261204000000_planning_dispatch_safety_v1`. It does not change the accepted `planning-optimizer-http.v1` semantics and does not claim Python compatibility.

## Persisted invariants

| Field/constraint                                        | Invariant                                                                                                                                                                                                                                                                              |
| ------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ke_hoach.idempotency_scope`                            | Stable Backend ownership namespace supplied by the future caller; non-empty and at most 128 characters. Auth/tenant ownership is not available yet, so no caller-isolation claim is made.                                                                                              |
| `ke_hoach.idempotency_key_sha256`                       | SHA-256 of the caller key; raw key is not stored. Unique with scope.                                                                                                                                                                                                                   |
| `ke_hoach.request_fingerprint`                          | Lowercase SHA-256 of the canonical, normalized planning request, including selected UUIDs, objective, exact numeric constraints, seed, canonical UTC window and based-on reference. Same scope/key plus same fingerprint replays the original plan; a different fingerprint conflicts. |
| `ke_hoach.snapshot_dau_vao` + `snapshot_dau_vao_sha256` | Hash is calculated by Backend over RFC 8785 JCS UTF-8 bytes. A trigger prevents either value changing after insert. Legacy rows keep a null digest; finalization refuses a row whose digest is absent or mismatched. PostgreSQL does not recalculate SHA-256 itself.                   |
| `ke_hoach.attempt_count`                                | Monotonic count incremented only inside the transaction that claims a plan and inserts its attempt record. Must remain non-negative.                                                                                                                                                   |
| `lease_owner`, `lease_expires_at`, `active_request_id`  | Either all three are null or all three are present. A non-null lease only belongs to `running`. Database conditional updates arbitrate claims and finalization.                                                                                                                        |
| `ke_hoach_attempt.attempt_number`                       | Positive, unique per plan; equals the incremented plan attempt count.                                                                                                                                                                                                                  |
| `ke_hoach_attempt.request_id`                           | Unique initial request UUID for the worker attempt. Adapter response correlation is separately stored in nullable unique `response_request_id` because the accepted HTTP adapter can issue one safe retry with a new request ID.                                                       |
| `ke_hoach_attempt.dispatch_started_at`                  | Null proves this attempt has not crossed the Backend dispatch gate. Set once from PostgreSQL time under the current plan lease and matching attempt owner/request ID, committed before HTTP. Once non-null it cannot be changed or cleared. Existing running attempts are backfilled to `started_at` as a conservative unknown-history sentinel, not an observed HTTP timestamp. |
| Attempt `status` + `finished_at`                        | `running` has no finish time; all terminal or `abandoned` attempts have one. A partial unique index allows at most one running attempt per plan.                                                                                                                                       |
| `finalized_at`                                          | Set in the same transaction as terminal plan status, output snapshot/hash and attempt completion. Once set, the database trigger blocks changes to terminal status/output/metrics/solver version. Duplicate finalization and stale leases update zero rows.                            |
| Attempt result hash                                     | SHA-256 over canonicalized validated result or sanitized error snapshot; null when there is no result snapshot. This is audit metadata, not a solver authenticity claim.                                                                                                               |

The migration is additive: the new dispatch marker is nullable; existing plans and assignments are preserved and the current `PlanStatus` enum is unchanged. Existing running attempts are conservatively backfilled as possibly dispatched. Legacy `running` plans without lease metadata remain ambiguous and are terminalized as `failed` with a durable `EXECUTION_OUTCOME_UNKNOWN` diagnostic when recovery scans them; they are never treated as undispatched.

## Worker execution boundary

`PlanningWorker` is an internal Nest provider. `PLANNING_WORKER_ENABLED` defaults to `false`; startup also requires an explicit `PLANNING_WORKER_ID` and `OPTIMIZER_INTEGRATION_VERIFIED=true`. Solver budget defaults to 45 seconds and is bounded to 60; the configured lease must cover the F5 HTTP deadline plus a safety margin. Local poll and lease settings are validated at application startup. `OPTIMIZER_INTEGRATION_VERIFIED` is an operator gate, not evidence that verification has occurred.

The worker claims one plan at a time through `claimNext`, a short `FOR UPDATE SKIP LOCKED`/conditional-update transaction. It accepts queued work and may reclaim an expired attempt only when the matching current attempt has a null dispatch marker. It reads the snapshot only while the lease is current according to PostgreSQL, independently verifies the canonical snapshot digest and supported snapshot/F5 versions, derives provenance digests and explicit UUID bindings, then calls the injected `F5HttpAdapter` outside all database transactions. Immediately before HTTP it commits `markDispatchStarted`: one parameterized update matches plan, request ID, worker ID, running attempt and unexpired DB-time lease. The database trigger rejects stale ownership and prevents changing/clearing a marker. If this transition returns false, the worker does not call HTTP. It renews the lease while waiting. The repository remains authoritative for lease expiry and conditional atomic finalization; a stale or expired worker cannot write a result. Graceful shutdown stops further claims and waits for the in-flight bounded adapter call/finalization. No test or mock result is treated as operational data.

### Recovery decision table

| State | Worker behavior |
|---|---|
| `queued`, no lease, valid frozen snapshot/idempotency binding | Claim normally. |
| `running`, lease still valid | Skip; only current owner may renew or finalize. |
| `running`, lease expired, matching running attempt marker is null | Atomically abandon the old attempt as `LEASE_EXPIRED_BEFORE_DISPATCH`, increment attempt and claim safely. |
| `running`, lease expired, matching attempt marker is non-null | Do not dispatch again. Atomically mark plan/attempt `failed` with `EXECUTION_OUTCOME_UNKNOWN`, sanitized diagnostic snapshot and result hash. |
| Legacy `running` row with no lease/attempt correlation | Treat as ambiguous, mark `failed` with `EXECUTION_OUTCOME_UNKNOWN`, and require operator review. |
| Old worker renews/finalizes after recovery | PostgreSQL owner/request/lease predicates return false; stale writes are rejected. |

`failed` means Backend could not establish a valid completed solver outcome; it does not mean the solver proved infeasibility or timeout. An ambiguous diagnostic is never mapped to `infeasible` or `timed_out`; no output assignments, metrics or solver version are fabricated. The diagnostic is stored in `KeHoach.outputSnapshot`, while the attempt stores `errorCode` and the hash of that diagnostic.

### Manual reconciliation

For `EXECUTION_OUTCOME_UNKNOWN`, inspect the plan ID, attempt/request ID, `dispatch_started_at`, durable diagnostic, Backend logs and Optimizer-side request/audit logs if available. Do not reset the row to `queued`, clear the marker, or call `claim(planId, ...)`. If the Python service can confirm the request outcome, record that operational decision outside this immutable execution record and create a new planning request/plan only after checking idempotency and duplicate-solve/business impact. If no authoritative Optimizer evidence exists, leave the plan failed and retain the ambiguity record. Legacy `running` rows without a lease are handled the same way; this system has no proof they were never sent.

Worker configuration is opt-in and requires private network/mTLS configuration already enforced by `F5HttpAdapter`. Before applying this migration in a deployment that may have old worker processes, stop/drain those processes first: old code does not observe the dispatch marker. Apply the additive migration, deploy the new Backend with the worker disabled, then enable it only after Python HTTP interoperability and mTLS/network gates pass. Python compatibility remains pending; setting the verification flag does not make the Python endpoint available.

Reservation accepts only a `PlanningPreparationResult`. Before any insert, the repository checks the actual snapshot keys, canonical JCS bytes and digests; re-runs `validateF5InputBoundary` against the snapshot’s research approval, source lineage, prechecks and UUID bindings; compares request UUIDs to the bound database IDs; and verifies the persisted request fields against F5 model constraints. Fractional emission caps are rejected. The validation result is not inferred from a caller flag or hash alone.

## State transitions

Implemented transitions:

```text
queued -> running
running with unexpired lease -> running with renewed lease (same owner/request)
running with expired lease + current attempt dispatch marker null -> running with new owner/request and incremented attempt
running with expired lease + dispatch marker -> failed (EXECUTION_OUTCOME_UNKNOWN; no redispatch)
legacy running without lease history -> failed (EXECUTION_OUTCOME_UNKNOWN; no redispatch)
running with valid active lease -> succeeded | feasible | infeasible | timed_out
running with valid active lease -> failed | timed_out (transport/execution failure)
undispatched running attempt whose lease expires and is reclaimed -> abandoned
```

`succeeded`, `feasible`, `infeasible`, `timed_out`, and `failed` are terminal. No transition back to `queued`/`running` is accepted by the repository. Solver timeout responses map to `timed_out`; transport timeout or an expired dispatched attempt maps to `failed` because execution outcome is ambiguous, never to `infeasible`.

Claim and recovery use parameterized PostgreSQL operations inside short Prisma transactions. `clock_timestamp()` is the lease time authority. Safe recovery closes only a proven undispatched attempt as `abandoned`; ambiguous dispatched/legacy rows are terminalized as failed. The plan/attempt marker transition commits separately before the HTTP call; the HTTP call is never inside a transaction. Claim generates a new request UUID per worker attempt and an idempotency key stable for the attempt; the HTTP adapter keeps that key/payload while changing request UUID for its one safe retry.

Finalization requires the same plan, worker, active request, unexpired lease and non-finalized state. Validated F5 responses are checked against the canonical input digest and explicit UUID bindings, whole-shipment assignment coverage, unique IDs, status mapping and trip references. Allocation rows, plan output/status/metrics, and attempt result status/hash commit in one transaction. Fixed trip cost remains in the plan-level result snapshot/total, not duplicated across shipment allocations. Exact VND values that do not fit `Decimal(18,0)` as integers remain null in the typed column and retain their exact string in the result snapshot; no rounding is applied.

## Database migration and rollback

- Apply only after review to the intended environment; do not use `prisma migrate dev` against a shared or production database.
- Stop and drain all pre-marker worker processes before applying the migration. Old code does not consult the marker; the database trigger blocks its unsafe attempt-abandon transition, but an already-running old process might still have a request in flight.
- Roll out the additive migration before application code that writes the new fields. Existing running attempts are marked non-null using their attempt start time solely to suppress redispatch; this timestamp is not evidence of the actual HTTP send time. New code can continue reading existing plan columns during a staged rollout with the worker disabled.
- Monitor constraint/index creation and table locks. `ke_hoach` is expected to be small; for a large production table, schedule this migration and consider online index creation as a separately reviewed change.
- Application rollback may leave additive fields/tables in place. Do not drop the migration after idempotency/attempt data has been written: dropping it loses replay ownership and recovery history. Recovery from an application rollback must preserve rows and avoid dispatching legacy `running` records without lease metadata.
- Validation used an ephemeral PostgreSQL 18 cluster bound to loopback and databases `planning_durable_test` / `planning_durable_legacy_test`; current database names and loopback address were checked before execution. The migration SQL executed successfully on an isolated prior-schema fixture with queued/running/terminal rows; the integration suite ran on the separate `*_test` database. The local PostgreSQL build lacked PostGIS, so this validates the additive migration and repository against the relevant pre-existing tables, not the full historical PostGIS migration chain. No shared or production database was used.

## Limits before public POST

- No controller/public POST, durable dispatch/outbox, cancellation, or operational worker deployment exists. The internal worker loop is implemented but must remain disabled until Python interoperability and deployment configuration are verified.
- Python F5 endpoint compatibility remains pending; this repository layer does not call Python.
- DB-side hash syntax and immutability are enforced. Hash-to-JSON correctness is calculated and checked by Backend, not by a database cryptographic extension.
- Legacy `running` plans with null leases cannot be retried safely; the recovery scan records them as failed/ambiguous for operator reconciliation.
- No auth/tenant model exists to determine idempotency ownership scope.
- Python HTTP compatibility, key retention, worker alerting and deployment policy remain open before production.
- This foundation provides at-most-once durable finalization, not exactly-once solver execution.

## Verification record

- `planning-execution.repository.integration.spec.ts`: 21 PostgreSQL tests passed. Coverage includes valid/invalid prepared reservations, provenance and numeric rejections before insert, external-ID/UUID binding, concurrent idempotency and claims, DB-time renewal/expiry, expired lease recovery, stale owner rejection, duplicate finalization, snapshot/hash immutability, successful test-fixture finalization and transaction rollback after an allocation foreign-key failure.
- The rollback case uses `TEST_FIXTURE_ONLY` only to force a foreign-key failure inside a transaction; that transaction rolled back and persisted no solver result or allocation.
- One `TEST_FIXTURE_ONLY` successful result is temporarily finalized in the isolated PostgreSQL test database to verify assignment writes and duplicate-finalization protection; test cleanup deletes its plan, attempts and allocations. It is not a solver run or application result.
- Full Backend unit suite: 207 passed; opt-in PostgreSQL cases are skipped without the test URL. Prisma generate/validate/datamodel diff, ESLint, TypeScript and NestJS build passed. The integration suite requires explicit `PLANNING_DURABLE_TEST_DATABASE_URL` pointing at an isolated loopback database whose name ends `_test`.
- Local legacy-schema test DB still contains the three pre-existing plan statuses (`queued`, `running`, `succeeded`) and all nine durable plan columns. This checks preservation on the existing isolated fixture; it is not a clean full historical migration-chain run.

## Worker implementation verification — initial iteration — 2026-12-04

- Added an opt-in internal worker that polls and atomically claims only `queued` plans, verifies the leased snapshot digest, invokes the injected F5 adapter outside a transaction, periodically renews the lease, and delegates validated terminal persistence to the existing atomic repository finalizer.
- Startup is disabled by default and requires explicit worker ID/configuration plus `OPTIMIZER_INTEGRATION_VERIFIED=true`. This flag is a deployment gate only; Python interoperability remains unverified. HTTP timeout/network ambiguity maps to `failed`; a valid solver `TIMEOUT` response remains mapped by the adapter/repository to `timed_out`.
- Worker-specific recovery is limited to still-queued plans after restart. Expired `running` attempts are not redispatched because durable state lacks a dispatch-start marker. Safe automated recovery needs an additive attempt dispatch marker and policy to fail ambiguous dispatched attempts without sending again. Existing lower-level repository expiry reclaim is not used by this worker.
- No schema or migration changed. Focused worker/config/repository unit tests: 22 passed. Full Backend unit suite: 29 suites passed, 224 tests passed; one opt-in PostgreSQL suite (24 tests) skipped without a DB URL. Prisma generate/validate, ESLint, TypeScript, Nest build, and `git diff --check` passed.
- PostgreSQL/PostGIS integration was unavailable: `pg_isready` returned no response on ports 5432 and 55432, and Docker failed with permission denied for the user Docker socket. The four new queue-claim/recovery PostgreSQL integration cases are present but not runtime-verified in this environment.

## Dispatch tracking and safe recovery verification — 2026-12-04

- Added additive migration `20261204000000_planning_dispatch_safety_v1` with nullable `KeHoachAttempt.dispatchStartedAt` and a PostgreSQL trigger enforcing lease-gated one-way set, immutability, and prevention of abandoning an attempt after dispatch. Existing running attempts are backfilled as possibly dispatched; no `PlanStatus`, D1–D14, assignment, or output semantics were changed.
- `PlanningExecutionRepository.claimNext` now terminalizes ambiguous expired/legacy attempts with `failed` + `EXECUTION_OUTCOME_UNKNOWN`, safely reclaims only an expired current attempt whose dispatch marker is null, and leaves valid leases alone. Direct claim, renewal, dispatch, result finalization and transport finalization are fenced by plan/request/worker/DB time; result finalization requires a committed dispatch marker.
- `PlanningWorker` writes the marker after snapshot/provenance validation and before calling the adapter. Marker failure means no HTTP call. HTTP remains outside DB transactions; the adapter retains sole retry ownership. On restart, a dispatched attempt never triggers a second F5 request. Ambiguous results contain a sanitized durable diagnostic and no solver assignments/metrics.
- Manual reconciliation: inspect plan/attempt/request IDs, diagnostic, Backend logs and Optimizer audit logs; never clear marker or requeue the same plan. If outcome cannot be established, retain failed state; create a new plan only after operator verifies duplicate-solve and business impact.
- Verification for this iteration: `npm run prisma:generate`, `npx prisma validate`, ESLint, TypeScript typecheck, NestJS build, the full Backend unit suite and `git diff --check` pass. Full Backend Jest result: 29 suites passed, one opt-in PostgreSQL suite skipped; 225 tests passed and 34 integration tests skipped. The focused worker tests are included in the full run. Local PostgreSQL at `127.0.0.1:5432` and `:55432` returned no response; Docker is installed but its daemon socket returned permission denied. Therefore the new PostgreSQL concurrency/recovery tests and SQL migration were not executed locally. The PostGIS CI job applies the complete chain to an empty database, checks database objects, upgrades a legacy plan plus a legacy running attempt, and runs the repository integration suite; its result remains pending CI.
