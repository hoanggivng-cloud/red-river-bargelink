# Planning Research Domain Fixture v1

Status: **APPROVED RESEARCH FIXTURE — see `planning-domain-fixture-decisions-v1.md` for accepted PDF-03–PDF-07 values**

This document defines a research-only fixture contract for testing allocation persistence with the pinned BASE CONTROL scenario. It does not approve operational domain data, change D1–D14, alter the Prisma schema, or authorize writes to a shared or production database.

## 1. Purpose and boundary

`planning-domain-fixture.v1` describes an explicitly synthetic, versioned projection of approved research inputs into FK-valid rows in a disposable PostgreSQL/PostGIS database. The fixture exists only to test Backend persistence and Planning GET readback after a real solver run. It is not a source of operational records and must never be loaded by the application seed command or a production worker.

The fixture must preserve the pinned F5 input byte-for-byte and retain its source lineage. It must not modify solver inputs, generate a solver result, or repair missing source fields.

## 2. Evidence and scope

The existing research approval is:

- Scenario: `TV1_BASE_CONTROL_APPROVED_20261124`
- Decision: `USER_TV1_TV2_BASE_RESEARCH_SIGNOFF_20261124`
- Scope: `BASE_CONTROL_SYNTHETIC_COST_RISK_EMISSIONS_COMPARISON_NOT_OPERATIONAL`
- Input contract: `f5-offline.1`
- Research result: `PASS_RESEARCH_ONLY`
- Operational readiness: `logistics_ready=false`

The pinned run is `data/research/research-dataset-v1-2026-11-24/runs/base-control-approved-v1-2026-11-24/`. Its manifest, F5 input digest, source lock, decision, preparation artifact, and verification record are evidence for the research input only. They do not approve domain row creation or a season mapping.

The coordinate evidence in `data/research/identity-routing-v1-2026-11-22/nodes.csv` distinguishes 12 research points. The supplemental ledger reviewed at `origin/test/optimizer-f5-base-audit` commit `47dbb401d2aea2d2c60374c15da26a995a5a87a5`, path `notebooks/tv2_research_workflow/source_ledger/coordinates_ledger.csv`, records coordinate roles and continues to mark them `verification_status=PENDING` and `logistics_ready=false`. These source statuses remain unchanged by the fixture approval.

## 3. Contract structure

An approved fixture package must contain these versioned sections:

| Section | Required content |
|---|---|
| `contract_version` | Literal `planning-domain-fixture.v1`. |
| `classification` | Literal `synthetic_research_fixture`; never `real` or `operational`. |
| `scenario` | Exact BASE CONTROL scenario ID, run version, decision ID, and approved scope. |
| `source_artifacts` | Repository-relative path, immutable SHA-256, source version, and the role of each artifact. Include the run manifest, decision, source lock, F5 input, preparation evidence, coordinate source, and the fixture decision record. |
| `nodes` | External identity, fixture UUID, facility identity, point role, source coordinate reference, CRS, DB `NodeType`, and provenance. Roles must distinguish industrial-cluster reference points, ICD gate, ICD berth, terminal gate, and terminal berth. |
| `routes` | External route ID, fixture UUID, mode, origin and destination node bindings, source classification, and whether route existence is a synthetic test assumption. |
| `shipments` | F5 shipment external ID, `LoHang` UUID, origin and destination node bindings, and the exact F5-to-Prisma field mapping. |
| `trips` | F5 trip external ID, `ChuyenSaLan` UUID, route binding, explicit Prisma `Season`, and the exact F5-to-Prisma field mapping. There is no default season. |
| `crosswalk` | Versioned, one-to-one `(entity_type, external_id, database_uuid)` entries for every node, route, shipment, and trip. No external ID may be treated as a UUID implicitly. |
| `cleanup_scope` | Exact fixture-owned IDs/codes and permitted cleanup operation, limited to the disposable database. |

The fixture loader verifies the accepted decisions in section 6 and rejects incomplete or non-unique crosswalks before database writes.

## 4. Approved research-fixture mapping

The following mapping is approved for isolated synthetic fixture testing by the project-owner instruction recorded in `planning-domain-fixture-decisions-v1.md`. It does not establish operational identities or routes.

| Research identity | Fixture role | Prisma projection |
|---|---|---|
| `KCN001`–`KCN008` | Synthetic industrial-cluster reference nodes using the pinned coordinates. `KCN005` remains scoped only to Yên Phong II-C. | `DiemNut.nodeType=industrial_cluster`; no point is represented as a verified truck gate. |
| `ICD001_GATE` | Synthetic truck-gate point at ICD Quế Võ. | A separate `DiemNut` row whose facility type is ICD; gate role retained in the fixture package because Prisma has no gate `NodeType`. |
| `ICD001_BERTH` | Synthetic barge-berth point at ICD Quế Võ. | A separate `DiemNut` row whose facility type is ICD; berth role retained in the fixture package because Prisma has no berth `NodeType`. |
| `PORT001_GATE` | Synthetic truck-gate point at TC-HICT. | A separate `DiemNut` row whose facility type is seaport; gate role retained in the fixture package. |
| `PORT001_BERTH` | Synthetic barge-berth point at TC-HICT. | A separate `DiemNut` row whose facility type is seaport; berth role retained in the fixture package. |
| `SYN_J1`, `SYN_J2` | Research trips from the F5 input, not actual sailings. | `ChuyenSaLan` rows referencing the synthetic `Tuyen` with `mode=waterway`. Route endpoints are the two approved fixture berth points. |
| F5 `model.shipments[].id` | One research `LoHang` per F5 shipment. Preserve the exact container counts, timestamps, and external reference. | `LoHang` FKs bind to the fixture's approved origin/destination node choices. The F5 facility alias `PORT001` does not itself choose gate versus berth. |

`Tuyen` has no route geometry column, but it requires a code, distinct node FKs, and a transport mode. A synthetic waterway route row would therefore assert only a test relationship; it would not assert a surveyed or navigable path. This row must not be described as an approved real route.

The current Prisma `NodeType` enum has `industrial_cluster`, `icd`, `seaport`, `inland_port`, and `other`; it has no `gate` or `berth`. The approved fixture mapping keeps facility type in `NodeType` and point role in the versioned fixture sidecar. This representation does not add a schema field.

## 5. Field projection rules

For the approved synthetic fixture mapping above:

- `LoHang.containers20ft` and `containers40ft` map exactly from F5 `n20` and `n40`. Do not recompute or store a duplicate TEU value; TEU is `n20 + 2 * n40` for validation only.
- `LoHang.readyAt` and `cutoffAt` map from the pinned UTC instants without timezone reinterpretation.
- `ChuyenSaLan.departsAt`, `arrivesAt`, and `capacityTeu` map from the pinned synthetic trip values. These must remain labeled synthetic and must not be interpreted as real schedule or available capacity.
- `ChuyenSaLan.season` is mandatory in Prisma but absent from F5. It must be supplied explicitly by an approved fixture decision for each trip. The loader must reject missing values and must not derive season from a date.
- `dataLabel` must be `synthetic`. `sourceName` must identify the fixture package/version. Optional URLs and retrieval timestamps must not be fabricated.
- `PhanBo` rows are created only from the real, validated response returned by the real Python F5 service during the dedicated test. No fixture package may contain precomputed allocations or a solver result.
- Preserve exact integer VND and exact representable decimal metrics. Reject values outside Prisma precision; never round to fit.

## 6. Fixture decisions and operational boundary

The project owner has approved the concrete research-only fixture configuration in `planning-domain-fixture-decisions-v1.md`. The BASE CONTROL approval itself remains research-only, and D4 remains unresolved for operational use. The decision record states the available approval provenance and does not invent reviewer names, dates, or GitHub references.

| ID | Decision requiring explicit answer | Required approver(s) | Current state |
|---|---|---|---|
| `PDF-01` | Authorize a separate `planning-domain-fixture.v1` for synthetic records in disposable research/test databases only. Confirm it does not change the `APPROVED_RESEARCH_ONLY` scope into operational approval. | Project owner instruction accepts this research-only approach. | Accepted at research-fixture scope only. |
| `PDF-02` | Approve the 12 node identities/coordinates for fixture use, including the exact facility/point-role interpretation and the `KCN005` scope. | Project owner instruction accepts the fixture scope; source points remain research-only and `logistics_ready=false`. | Accepted for isolated fixture use only. |
| `PDF-03` | F5 park origins map to matching KCN reference points; shipment destination `PORT001` maps to `PORT001_GATE`; gates/berths are separate fixture identities with Prisma-supported facility types. | See decision record. | Accepted for fixture use. |
| `PDF-04` | Synthetic `SYN_ROUTE_ICD001_PORT001_WATERWAY_V1` route from `ICD001_BERTH` to `PORT001_BERTH`; `waterway`; nullable distance/duration. | See decision record. | Accepted for fixture use; not operational route approval. |
| `PDF-05` | `SYN_J1` and `SYN_J2` use fixture-only `all_year`. | See decision record. | Accepted for fixture use; operational D4 remains pending. |
| `PDF-06` | UUIDv5 node/route IDs; existing Backend UUIDv8 shipment/trip bindings; one checked crosswalk and fail-closed conflict handling. | See decision record. | Accepted and reconciled with current Backend adapter. |
| `PDF-07` | Explicit opt-in and loopback-only `bargelink_planning_fixture_test` PostGIS database; transactional load and scoped cleanup. | See decision record. | Accepted for test-only use. |

The fixture approval evidence is the project-owner instruction recorded by the current decision record. A caller-supplied flag, synthetic label, or notebook QA result is not approval. The loader additionally verifies the recorded decision-document SHA-256.

## 7. Loader and database safety after approval

The fixture loader implements these invariants:

1. Require `PLANNING_DOMAIN_FIXTURE_ENABLE=1` and a database URL on loopback with exact database name `bargelink_planning_fixture_test`; fail before opening a transaction otherwise.
2. Verify all pinned source hashes and approval records before any write.
3. Validate complete node, route, shipment, trip, and crosswalk coverage; UUID uniqueness; endpoint relationships; enum values; numeric bounds; and existing-row conflicts before writes.
4. In one bounded transaction, insert only fixture-owned parent rows in FK order: `DiemNut`, `Tuyen`, `LoHang`, `ChuyenSaLan`. Do not insert plans or allocations as fixture data.
5. Make loading idempotent by exact fixture code/UUID and content comparison. If an existing row differs, fail closed; never overwrite it.
6. Run the real Planning Worker and Python service outside database transactions. Persist allocations only through the existing atomic finalization path.
7. Verify all 16 allocations and FKs, then read them through the existing Planning GET path.
8. Cleanup only rows matching the verified crosswalk UUIDs and exact fixture `sourceName` in the disposable database, in reverse FK order. Capture cleanup completion and assert zero residual fixture-owned rows.

The loader is implemented behind the test-only environment guard. No Prisma schema/migration change, fixture seed command, worker activation, or solver execution occurs outside the dedicated integration test.
