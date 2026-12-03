# Durable Planning Execution Foundation v1

Status: **TV5 Backend Foundation — implementation draft; no public Planning POST or live worker**.

This document describes the additive persistence foundation in migration `20261203000000_planning_durable_execution_v1`. It does not change the accepted `planning-optimizer-http.v1` semantics and does not claim Python compatibility.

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
| Attempt `status` + `finished_at`                        | `running` has no finish time; all terminal or `abandoned` attempts have one. A partial unique index allows at most one running attempt per plan.                                                                                                                                       |
| `finalized_at`                                          | Set in the same transaction as terminal plan status, output snapshot/hash and attempt completion. Once set, the database trigger blocks changes to terminal status/output/metrics/solver version. Duplicate finalization and stale leases update zero rows.                            |
| Attempt result hash                                     | SHA-256 over canonicalized validated result or sanitized error snapshot; null when there is no result snapshot. This is audit metadata, not a solver authenticity claim.                                                                                                               |

The migration is additive: all new fields are nullable except `attempt_count` (default zero); existing plans and the current `PlanStatus` enum remain valid. Existing `running` plans without lease metadata are **not** eligible for automatic reclaim. They require manual review because their worker state is unknown.

Reservation accepts only a `PlanningPreparationResult`. Before any insert, the repository checks the actual snapshot keys, canonical JCS bytes and digests; re-runs `validateF5InputBoundary` against the snapshot’s research approval, source lineage, prechecks and UUID bindings; compares request UUIDs to the bound database IDs; and verifies the persisted request fields against F5 model constraints. Fractional emission caps are rejected. The validation result is not inferred from a caller flag or hash alone.

## State transitions

Implemented transitions:

```text
queued -> running
running with unexpired lease -> running with renewed lease (same owner/request)
running with expired lease -> running with new owner/request and incremented attempt
running with valid active lease -> succeeded | feasible | infeasible | timed_out
running with valid active lease -> failed | timed_out (transport/execution failure)
running attempt whose lease expires and is reclaimed -> abandoned
```

`succeeded`, `feasible`, `infeasible`, `timed_out`, and `failed` are terminal. No transition back to `queued`/`running` is accepted by the repository. Lease expiration alone does not change the plan state; a future worker must claim it conditionally. A transport timeout/failure is finalized as `timed_out`/`failed`, never `infeasible`.

Claim and recovery use a parameterized conditional PostgreSQL `UPDATE` inside a short Prisma transaction. `clock_timestamp()` is the lease time authority: claim calculates expiration from DB time; renew compares against DB time and calculates the new expiration there; finalization checks expiry against DB time in the same conditional update that sets terminal state. Caller-supplied historical timestamps are not accepted by these methods. The transaction updates plan lease/count, closes the prior expired attempt as `abandoned`, and creates the new attempt. It ends before any HTTP call. Claim generates a new request UUID per worker attempt and an idempotency key stable for the attempt; the HTTP adapter keeps that key/payload while changing request UUID for its one safe retry.

Finalization requires the same plan, worker, active request, unexpired lease and non-finalized state. Validated F5 responses are checked against the canonical input digest and explicit UUID bindings, whole-shipment assignment coverage, unique IDs, status mapping and trip references. Allocation rows, plan output/status/metrics, and attempt result status/hash commit in one transaction. Fixed trip cost remains in the plan-level result snapshot/total, not duplicated across shipment allocations. Exact VND values that do not fit `Decimal(18,0)` as integers remain null in the typed column and retain their exact string in the result snapshot; no rounding is applied.

## Database migration and rollback

- Apply only after review to the intended environment; do not use `prisma migrate dev` against a shared or production database.
- Roll out the additive migration before application code that writes the new fields. Old code can continue reading existing plan columns during a staged rollout.
- Monitor constraint/index creation and table locks. `ke_hoach` is expected to be small; for a large production table, schedule this migration and consider online index creation as a separately reviewed change.
- Application rollback may leave additive fields/tables in place. Do not drop the migration after idempotency/attempt data has been written: dropping it loses replay ownership and recovery history. Recovery from an application rollback must preserve rows and avoid dispatching legacy `running` records without lease metadata.
- Validation used an ephemeral PostgreSQL 18 cluster bound to loopback and databases `planning_durable_test` / `planning_durable_legacy_test`; current database names and loopback address were checked before execution. The migration SQL executed successfully on an isolated prior-schema fixture with queued/running/terminal rows; the integration suite ran on the separate `*_test` database. The local PostgreSQL build lacked PostGIS, so this validates the additive migration and repository against the relevant pre-existing tables, not the full historical PostGIS migration chain. No shared or production database was used.

## Limits before public POST

- No controller, public POST, worker loop, scheduling, cancellation, or durable dispatch/outbox exists.
- Python F5 endpoint compatibility remains pending; this repository layer does not call Python.
- DB-side hash syntax and immutability are enforced. Hash-to-JSON correctness is calculated and checked by Backend, not by a database cryptographic extension.
- Legacy `running` plans with null leases cannot be auto-recovered safely.
- No auth/tenant model exists to determine idempotency ownership scope.
- Lease duration/renewal scheduling, retry policy after a worker crash, key retention, and operations/alerting need deployment policy before production.
- This foundation provides at-most-once durable finalization, not exactly-once solver execution.

## Verification record

- `planning-execution.repository.integration.spec.ts`: 21 PostgreSQL tests passed. Coverage includes valid/invalid prepared reservations, provenance and numeric rejections before insert, external-ID/UUID binding, concurrent idempotency and claims, DB-time renewal/expiry, expired lease recovery, stale owner rejection, duplicate finalization, snapshot/hash immutability, successful test-fixture finalization and transaction rollback after an allocation foreign-key failure.
- The rollback case uses `TEST_FIXTURE_ONLY` only to force a foreign-key failure inside a transaction; that transaction rolled back and persisted no solver result or allocation.
- One `TEST_FIXTURE_ONLY` successful result is temporarily finalized in the isolated PostgreSQL test database to verify assignment writes and duplicate-finalization protection; test cleanup deletes its plan, attempts and allocations. It is not a solver run or application result.
- Full Backend unit suite: 207 passed; opt-in PostgreSQL cases are skipped without the test URL. Prisma generate/validate/datamodel diff, ESLint, TypeScript and NestJS build passed. The integration suite requires explicit `PLANNING_DURABLE_TEST_DATABASE_URL` pointing at an isolated loopback database whose name ends `_test`.
- Local legacy-schema test DB still contains the three pre-existing plan statuses (`queued`, `running`, `succeeded`) and all nine durable plan columns. This checks preservation on the existing isolated fixture; it is not a clean full historical migration-chain run.
