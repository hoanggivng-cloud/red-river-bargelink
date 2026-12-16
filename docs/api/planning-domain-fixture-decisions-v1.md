# Planning Research Domain Fixture Decisions v1

Status: **APPROVED CONFIGURATION — research-only fixture; recorded from project-owner instruction**

This record finalizes the concrete implementation values for `planning-domain-fixture.v1`. It does not change the approved BASE CONTROL input, D1–D14, Prisma schema, or operational data. The project-owner instruction for this task confirms that PDF-03 through PDF-07 are approved for research-fixture use and requires compatibility with the current Backend research UUID bindings.

Approval provenance available in this workspace: the current project-owner instruction states that the concrete PDF-03 through PDF-07 decisions have been approved and directs their implementation. No named approver, approval date, team-message permalink, or PR review ID was supplied. None is inferred or fabricated here. This is a Backend implementation record of that instruction, not a claim that another owner authored a separately archived approval.

## 1. Scope and evidence boundary

The source scenario is `TV1_BASE_CONTROL_APPROVED_20261124`, run `base-control-approved-v1-2026-11-24`, decision `USER_TV1_TV2_BASE_RESEARCH_SIGNOFF_20261124`, and input contract `f5-offline.1`. The approved package is research-only and has `logistics_ready=false`. Its F5 input SHA-256 is `0afcf30a84cb44aabe048ed3e40180d52b29c654d2640e6e280c0433c364a524`.

The source package provides shipment and trip identifiers, their F5 values, and research coordinates in `data/research/identity-routing-v1-2026-11-22/nodes.csv`. That coordinate file labels the points `RESEARCH_APPROVED`, while each row remains `verification_status=PENDING` and `logistics_ready=false`. Those facts support a synthetic test proposal only; they do not establish operational identities, gates, berths, navigable routes, or seasons.

The Prisma enum and required fields were checked in `apps/backend/prisma/schema.prisma`. `NodeType` is `industrial_cluster | icd | seaport | inland_port | other`; it has no `gate` or `berth`. `Season` is `dry | wet | all_year`. `ChuyenSaLan.season` is non-null. No schema change is proposed.

## 2. Decision register

| ID | Final fixture configuration | Status | Compatibility note |
|---|---|---|---|
| PDF-03 | Map each F5 `park=KCNnnn` shipment origin to the matching `KCNnnn` reference point. Map F5 `terminal=PORT001` shipment destination to `PORT001_GATE`. Retain gate and berth as separate fixture nodes; persist `NodeType.icd` for ICD points and `NodeType.seaport` for port points, with point roles in fixture metadata. | APPROVED_BY_PROJECT_OWNER_INSTRUCTION | Node roles are fixture metadata; Prisma-supported facility types are persisted. |
| PDF-04 | Create synthetic route `SYN_ROUTE_ICD001_PORT001_WATERWAY_V1` from `ICD001_BERTH` to `PORT001_BERTH`, `mode=waterway`, with `distanceKm=null` and `durationHours=null`. | APPROVED_BY_PROJECT_OWNER_INSTRUCTION | Test relationship only; not a navigable or operational route. |
| PDF-05 | Set fixture-only `season=all_year` on `SYN_J1` and `SYN_J2`. | APPROVED_BY_PROJECT_OWNER_INSTRUCTION | Research fixture rows only. Operational D4 remains unresolved. |
| PDF-06 | Generate node/route UUIDs with UUIDv5 namespace `7df34950-fd49-5d0d-88cf-9f047a9c2b61` and canonical name `planning-domain-fixture.v1/TV1_BASE_CONTROL_APPROVED_20261124/{entity_type}/{external_id}`. For shipment/trip IDs, preserve existing Backend `baseResearchUuid()` UUIDv8/SHA-256 bindings. Record all entity classes in one versioned crosswalk; reject duplicate bindings and conflicting existing rows. | APPROVED_BY_PROJECT_OWNER_INSTRUCTION — Backend compatibility resolution | The previous UUIDv5-for-all proposal conflicts with existing BASE adapter validation. Shipment/trip UUIDs are preserved to keep prepared snapshots compatible; UUIDv5 is used only for nodes/routes. |
| PDF-07 | Require `PLANNING_DOMAIN_FIXTURE_ENABLE=1` and `PLANNING_DOMAIN_FIXTURE_DATABASE_URL` resolving to loopback and exact database `bargelink_planning_fixture_test`. Use disposable PostGIS, transactional loading, exact-content idempotency, and cleanup restricted to deterministic fixture IDs and fixture `sourceName`. | APPROVED_BY_PROJECT_OWNER_INSTRUCTION | Application startup and production worker never load the fixture. |

No PR or team-message approval record was accessible from the current checkout. Provenance above is limited to the project-owner instruction in this task; no reviewer names, date, or external reference are added.

## 3. Final PDF-03 mapping

The proposed shipment endpoint rule is direct from the F5 facility aliases and the source point IDs:

| F5 field | External source ID | `DiemNut.code` | Prisma `NodeType` | Point role carried in fixture metadata |
|---|---|---|---|---|
| `shipment.park=KCN001` … `KCN008` | Same `KCNnnn` ID | Same `KCNnnn` | `industrial_cluster` | `reference_access_point` |
| `model.icd=ICD001` | `ICD001_GATE` | `ICD001_GATE` | `icd` | `truck_gate` |
| `model.icd=ICD001` | `ICD001_BERTH` | `ICD001_BERTH` | `icd` | `barge_berth` |
| `shipment.terminal=PORT001` | `PORT001_GATE` | `PORT001_GATE` | `seaport` | `truck_gate` |
| `shipment.terminal=PORT001` | `PORT001_BERTH` | `PORT001_BERTH` | `seaport` | `barge_berth` |

For every BASE shipment, `LoHang.originNodeId` binds to the matching `KCNnnn` node and `destinationNodeId` binds to `PORT001_GATE`. `PORT001_BERTH` is reserved as the waterway route endpoint, not substituted as the shipment road-access endpoint. `ICD001_GATE` and `ICD001_BERTH` remain separate rows to preserve the source point distinction. This is a synthetic FK-test mapping; it does not claim the research reference points are verified truck-access facilities.

Coordinates are copied without transformation from `data/research/identity-routing-v1-2026-11-22/nodes.csv`, columns `latitude`, `longitude`, and `coordinate_crs` (`EPSG:4326`). The candidate rows and values are:

| Code | Latitude | Longitude | Proposed `NodeType` |
|---|---:|---:|---|
| `KCN001` | 21.154216 | 106.130375 | `industrial_cluster` |
| `KCN002` | 21.124054 | 106.222169 | `industrial_cluster` |
| `KCN003` | 21.138441 | 106.178677 | `industrial_cluster` |
| `KCN004` | 21.202861 | 106.000222 | `industrial_cluster` |
| `KCN005` | 21.209353 | 105.963097 | `industrial_cluster` |
| `KCN006` | 21.119255 | 105.999263 | `industrial_cluster` |
| `KCN007` | 21.101399 | 105.988489 | `industrial_cluster` |
| `KCN008` | 21.130999 | 106.098371 | `industrial_cluster` |
| `ICD001_GATE` | 21.118366 | 106.257466 | `icd` |
| `ICD001_BERTH` | 21.116497 | 106.258879 | `icd` |
| `PORT001_GATE` | 20.796887 | 106.903123 | `seaport` |
| `PORT001_BERTH` | 20.790485 | 106.912229 | `seaport` |

Required Prisma values are `dataLabel=synthetic`, `sourceName=planning-domain-fixture.v1/TV1_BASE_CONTROL_APPROVED_20261124`, and `isActive=true` only inside the disposable fixture DB. `sourceUrl` and `sourceRetrievedAt` remain null unless the approved source package supplies them. The role values above belong in the fixture package; they must not be written into `NodeType` or treated as operational gate/berth classifications.

## 4. Final PDF-04 route and trip projection

The proposed `Tuyen` has `code=SYN_ROUTE_ICD001_PORT001_WATERWAY_V1`, origin UUID bound to `ICD001_BERTH`, destination UUID bound to `PORT001_BERTH`, `mode=waterway`, `dataLabel=synthetic`, and the fixture `sourceName` above. `distanceKm`, `durationHours`, `sourceUrl`, and `sourceRetrievedAt` are null. The `Tuyen` code is a fixture identity, not an existing route source identifier and not evidence of navigation.

Both `SYN_J1` and `SYN_J2` would bind to this same route. Trip departure/arrival, capacity, and charter flag are copied exactly from `f5_input.json`; no trip fields are inferred from the route. `sourceUrl` and `sourceRetrievedAt` remain null. `code` remains the exact F5 trip ID. The route and trip rows are `synthetic`, and the fixture must never be loaded into operational seed paths.

## 5. Final PDF-05 season semantics

`Season` values are `all_year` for `SYN_J1` and `all_year` for `SYN_J2`. This value is limited to research-only FK persistence: the BASE trips are otherwise identical in schedule/capacity and F5 carries no season field. It is not derived from the November timestamps, does not assert year-round service, and must not be reused for production or treated as a resolution of D4.

This decision does not edit `docs/api/optimizer-contract-decisions.md` or mark D4 complete. No season default is permitted outside this pinned fixture projection.

## 6. Final PDF-06 UUID and crosswalk rules

For node and route IDs, use UUIDv5 with the fixed namespace in the decision register and UTF-8 canonical names. Entity type is part of the name, so equal external strings in those classes cannot alias. For shipment and trip IDs, use the existing Backend `baseResearchUuid('shipments' | 'trips', externalId)` function exactly. This preserves the UUIDv8/SHA-256 IDs validated by the approved BASE research adapter and embedded in planning snapshots. External IDs are case-sensitive and must match the pinned source exactly; do not trim, case-fold, or normalize them.

The generated fixture package `crosswalk` includes `contract_version`, `scenario_id`, `run_version`, UUID algorithm/namespace details, `entity_type`, `external_id`, `database_uuid`, source package SHA-256, and crosswalk SHA-256. It includes every expected node, route, shipment, and trip exactly once. Recompute UUIDs during validation and reject mismatches before writes.

An existing row is reusable only when both deterministic UUID and unique code match and every fixture-owned field is value-equivalent to the expected projection. A matching UUID with a different code/content, or matching code with another UUID, is a hard conflict. Never update, overwrite, or delete a conflicting row. Deterministic UUID derivation prevents repeated-run drift; the dedicated DB and conflict check provide collision safety.

## 7. Final PDF-07 database boundary and cleanup

Before importing Prisma or opening a connection, the loader must validate both opt-in environment variables. Parse the database URL and require an approved loopback hostname and exact database name `bargelink_planning_fixture_test`; reject URL query overrides that redirect through a proxy or select another database. Verify PostGIS is installed and Prisma migrations are applied before fixture writes. The test harness must print the resolved host/database (never credentials) and fail if it differs from the allowlist.

Fixture inserts must be all-or-nothing, ordered `DiemNut` → `Tuyen` → `LoHang` → `ChuyenSaLan`, with no `KeHoach` or `PhanBo` records created by the loader. Repeated load is a no-op only when all deterministic identities and content hashes match. On mismatch, fail without mutation.

The integration harness owns creation and destruction of the disposable DB. Cleanup must run in `finally`, delete only rows whose deterministic IDs and fixture `sourceName` both match the current package, in reverse FK order, and verify zero fixture-owned rows remain. CI should additionally drop only the exact disposable database it created. No shared development database, production database, application startup, or production worker may satisfy this contract.

## 8. Prisma compatibility and implementation status

The proposal fits existing scalar/enum/FK shapes without a migration:

- Node role is sidecar metadata; `NodeType` values stay within the existing enum.
- `Tuyen.mode=waterway` and distinct berth endpoint FKs fit the schema. Nullable distance/duration are valid.
- `LoHang` endpoint FKs bind to distinct `DiemNut` rows; container counts and UTC timestamps are copied without conversion.
- `ChuyenSaLan.routeId`, `capacityTeu`, timestamps, and `fullCharter` fit existing fields. `season=all_year` is schema-valid under the recorded fixture-only decision and does not resolve operational D4.
- No `PhanBo` is loaded as fixture data. Successful allocations must still be created only by the real validated solver result through durable finalization.

The loader implements this configuration behind the loopback/database opt-in guard. Its UUID strategy preserves existing shipment/trip bindings and uses UUIDv5 for node/route identities. No Prisma migration or D1–D14 change is required.

