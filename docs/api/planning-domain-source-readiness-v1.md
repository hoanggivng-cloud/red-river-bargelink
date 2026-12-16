# Planning Domain Source Readiness v1

Status: **BLOCKED — research data is not an operational domain projection**  
Reviewed against repository HEAD `2f277ab` on 2026-12-05.

This review covers the approved synthetic run `TV1_BASE_CONTROL_APPROVED_20261124` and the PostgreSQL records required to persist its solver assignments. `APPROVED_RESEARCH_ONLY` approves the stated research scope; it does not approve operational rows, node identity, vessel schedule, season, or public Planning input.

## Classification

- **SUPPORTED** — directly present in the pinned approved run, with semantics and unit intact. This classification is limited to research use; it does not make a value operational.
- **DERIVABLE** — deterministic transformation is defined by an existing contract and does not add a business fact.
- **MISSING** — required source value or database row is absent.
- **UNVERIFIED** — a candidate, synthetic assumption, or unresolved semantic exists, but has no approved operational source binding.

## Source package evidence

The reviewed package is `data/research/research-dataset-v1-2026-11-24/runs/base-control-approved-v1-2026-11-24/`:

- `decision.json`: `APPROVED_RESEARCH_ONLY`, scenario `TV1_BASE_CONTROL_APPROVED_20261124`, decision `USER_TV1_TV2_BASE_RESEARCH_SIGNOFF_20261124`, `logistics_ready=false`, `milp_executed=false` at approval capture.
- `manifest.json`, `run_manifest.json`, `source_lock.json`, `verification.json`, `f5_input.json`, `preparation.json`, and the approved TV1 parameter evidence provide pinned hashes, F5 input, provenance, and research prechecks.
- The run contains 16 synthetic shipments and 2 synthetic trips. Its external IDs (`SYN_KCN...`, `SYN_J1`, `SYN_J2`) are not PostgreSQL UUIDs and do not prove that matching domain rows exist.
- `data/research/capacity-v1-2026-11-23/model_config.json` says `status: synthetic`, `logistics_ready: false`; season, current capacity/bookings, physical limits, and certification remain missing or unverified. The 48 TEU in the BASE F5 trips is a research input, not evidence of an operational sailing.

The research adapter's `baseResearchUuid(kind, externalId)` hashes the pinned scenario ID with the object kind and external ID to provide a deterministic research binding. It does not query, seed, or attest a row in `diem_nut`, `tuyen`, `lo_hang`, or `chuyen_sa_lan`.

## Domain binding matrix

### `DiemNut` — required parent for shipment endpoints and route endpoints

| Required field / relationship | Candidate source | DB requirement | Status | Gap |
|---|---|---|---|---|
| `id` | No DB UUID in F5; research UUID is deterministic from scenario and external ID | UUID primary key referenced by other rows | DERIVABLE (research only) | Must bind to an existing approved node row; deterministic generation alone is insufficient. |
| `code`, `name`, `nodeType` | F5 `park`, `icd`, `terminal`; identity/routing research catalogs | Unique code; name and node type are required | UNVERIFIED | Research codes do not approve an operational identity or the exact KCN gate, ICD berth, or port terminal. `PORT001` does not resolve a physical berth/gate. |
| `geom` | Identity/routing candidate evidence | Required `geometry(Point,4326)`; non-empty and coordinate-range checks | UNVERIFIED | Candidate/reference access points remain pending for operational access. No approved geometry-to-domain binding for all required endpoints was found. |
| `dataLabel`, `sourceName` | Pinned package provenance | Required enum and source label | SUPPORTED (research only) | The package supports a synthetic research label, not an operational label. |
| `province`, `address`, `sourceUrl`, `sourceRetrievedAt` | Node identity/source artifacts | Nullable | UNVERIFIED / optional | Nullability avoids an FK blocker but does not resolve identity or authorization to route from/to the point. |

### `Tuyen` — required parent for `ChuyenSaLan`

| Required field / relationship | Candidate source | DB requirement | Status | Gap |
|---|---|---|---|---|
| `id` | No route UUID in the F5 trip | UUID primary key | MISSING | A database row and explicit binding are required. |
| `code` | Could use a source route identifier only if one is approved | Unique code, max 64 characters | UNVERIFIED | No operational route identity is approved for the BASE pair of ICD and port. Do not invent a composite code as an authority. |
| `originNodeId`, `destinationNodeId` | Trip `icd`, `terminal` and identity artifacts | Required FKs to two distinct `DiemNut` rows | UNVERIFIED | External IDs do not resolve to approved endpoint rows; exact berth/gate and route direction remain unverified. |
| `mode` | Trip semantics imply a barge/waterway leg in the research case | Required `road` or `waterway` | SUPPORTED (research only) | This describes the synthetic run; it does not establish an operational navigable route. |
| `distanceKm`, `durationHours` | Research route/time artifacts | Nullable; if present, nonnegative distance and positive duration | UNVERIFIED / optional | Do not derive from straight-line distance or an unapproved speed formula. Can remain null only if the production projection does not require them. |
| `dataLabel`, `sourceName` | Pinned research provenance | Required | SUPPORTED (research only) | Not evidence of operational route validity. |

### `LoHang` — required parent for every `PhanBo`

| Required field / relationship | BASE field | DB requirement | Status | Gap |
|---|---|---|---|---|
| `id` | `model.shipments[].id` through `uuidBindings.shipments` | UUID primary key | DERIVABLE (research only) | No corresponding `LoHang` row is created or found by this binding. |
| `originNodeId`, `destinationNodeId` | `park`, `terminal` | Required FKs to distinct `DiemNut` rows | UNVERIFIED | External codes are not approved domain-node UUID bindings. |
| `containers20ft`, `containers40ft` | `n20`, `n40` | Required nonnegative integers; sum must be positive | SUPPORTED (research only) | Values are synthetic. Exact 20/40 mapping is direct; TEU is derived as `n20 + 2*n40`. |
| `readyAt`, `cutoffAt` | `ready_at`, `cutoff_at` | Required timestamps; cutoff must be after ready time | SUPPORTED (research only) | The times are scenario inputs, not customer/terminal operational appointments. |
| `referenceCode` | Shipment external ID | Nullable | SUPPORTED (research identifier only) | May retain an external identifier if an approved production source defines that relationship. It does not replace the UUID FK. |
| `dataLabel`, `sourceName` | Pinned research package | Required | SUPPORTED (research only) | Current approval scope requires synthetic labeling. |
| `sourceUrl`, `sourceRetrievedAt` | Package artifact lineage | Nullable | SUPPORTED for package lineage only | These fields cannot replace retaining the source package/version/hash in the planning snapshot. |

### `ChuyenSaLan` — required parent for a barge `PhanBo`

| Required field / relationship | BASE field | DB requirement | Status | Gap |
|---|---|---|---|---|
| `id` | `model.trips[].id` through `uuidBindings.trips` | UUID primary key | DERIVABLE (research only) | No corresponding trip row is created or found by this binding. |
| `code` | External trip ID (`SYN_J1`, `SYN_J2`) | Unique, max 64 characters | SUPPORTED (research identifier only) | These are expressly hypothetical voyage IDs, not current scheduled trips. |
| `routeId` | `icd`, `terminal` | Required FK to `Tuyen` | MISSING / UNVERIFIED | No source-backed operational `Tuyen` row is available. |
| `departsAt`, `arrivesAt` | `departure_at`, `arrival_at` | Required timestamps; arrival after departure | SUPPORTED (research only) | Synthetic fixture timestamps do not establish an actual departure or arrival. |
| `capacityTeu` | `capacity_teu` (48) | Required positive integer | SUPPORTED (research only) | `model_config.json` expressly describes hypothetical capacity scenarios; no operational slot/bookings evidence. |
| `season` | No F5 field or approved source field | Required non-null `Season` | **MISSING** | No approved season value or rule exists for either BASE trip. See “Season and D4”. |
| `fullCharter` | `chartered` (`false`) | Required boolean, DB default `false` | SUPPORTED (research only) | BASE approval says no charter for this synthetic comparison; do not treat this as a general operational default. |
| `dataLabel`, `sourceName` | Pinned research package | Required | SUPPORTED (research only) | Must remain synthetic for this package. |

### `PhanBo` and related records

| Required field / relationship | Source / mapping | DB requirement | Status | Gap |
|---|---|---|---|---|
| `planId` | Durable reservation | Required FK to `KeHoach` | SUPPORTED | Created plan is a valid parent. |
| `shipmentId` | Adapter maps F5 shipment external ID through `uuidBindings.shipments` | Required FK to `LoHang`; unique `(planId, shipmentId)` | DERIVABLE as an identifier; **MISSING as a persisted parent** | The bound UUID is not evidence of a `LoHang` row. Whole-shipment result must cover each shipment once. |
| `mode`, `bargeTripId` | `ROAD → truck` with null trip; `MULTIMODAL → barge` with bound trip | Check requires truck/null or barge/non-null; barge trip is FK | SUPPORTED (contract mapping) | For barge allocations the referenced `ChuyenSaLan` row is missing. |
| `costVnd` | Adapter's exact assignment VND | Nullable `Decimal(18,0)` | SUPPORTED (exact semantics) | Persist only exact integer VND that fits; retain any rational exact value in output snapshot, never round. |
| `co2eKg` | Assignment `kgco2e` | Nullable `Decimal(18,3)` | SUPPORTED (exact semantics) | Persist only within exact scale/range; input is synthetic research. |
| `missProbability` | `p_bps / 10000` for multimodal; null for road | Nullable `Decimal(5,4)`, check `[0,1]` | DERIVABLE (exact rational conversion) | Exact conversion is permitted only if representable at four places; no rounding. Source value is synthetic. |
| `id`, `createdAt` | DB-generated | UUID/default timestamp | SUPPORTED | No external source mapping required. |

`KeHoach` has no shipment/trip FK for the frozen input snapshot; consequently reservation can succeed before those domain rows exist. `PhanBo` is where missing parent rows block finalization. `BieuPhi` is not a direct FK of `PhanBo`; EIR tables are optional for `LoHang` and are not required to persist a plan assignment. No additional mandatory parent table was found for the `PhanBo` insert beyond `KeHoach`, `LoHang`, and conditional `ChuyenSaLan`.

## Season and D4

`ChuyenSaLan.season` is mandatory because Prisma declares a required `Season` field and the historical SQL creates `mua season NOT NULL` without a default. The DB enum is `dry`, `wet`, `all_year`.

The only season-related item in `docs/api/optimizer-contract-decisions.md` is D4, whose text proposes `DRY`/`FLOOD` and a source-backed boundary configuration. Its status is **CHỜ TV2** for season boundaries; the decision log says no D1–D14 item is approved. The D4 proposed labels do not match the current DB enum (`wet` is not automatically equivalent to `FLOOD`; `all_year` is not a fallback). Do not choose a season from trip date, BASE label, or `LOW/BASE/HIGH` capacity case.

The approved BASE `decision.json` and `manifest.json` both retain `logistics_ready: false`. `model_config.json` explicitly lists season among missing/unverified operational facts. No accepted source/decision defines a season for `SYN_J1` or `SYN_J2`.

**Required owner action:** TV2 must provide the authoritative season/boundary source and per-trip application evidence (or confirm a season independent of date); TV1/TV4 must confirm its solver/business meaning; Backend/schema owner must reconcile the accepted values with the DB enum. D4 must be updated by its owner through the decision log. No schema enum change or mapping is authorized by this review.

## Exact blockers and next evidence

| Blocker | Evidence required | Owner(s) | Current state |
|---|---|---|---|
| External IDs do not identify existing DB rows | Approved, versioned crosswalk from scenario shipment/trip/node/route IDs to existing PostgreSQL UUIDs, with referential-integrity check | TV2 + Backend | MISSING |
| Shipment endpoints are candidates, not operational nodes | Approved node code/type/identity and surveyed/authoritative point geometry for each KCN/ICD/port endpoint; DB node row IDs | TV2 + domain owner | UNVERIFIED |
| No approved route row | Route direction and endpoint bindings for road/waterway rows, plus any non-null distance/time source or explicit nullable policy | TV2 + Backend | MISSING / UNVERIFIED |
| No operational shipment source rows | Source-owned records for container counts, ready/cutoff, endpoint IDs, provenance and stable external references | TV2 / source-system owner | MISSING |
| No operational sailing/trip rows | Actual voyage identity, route, departure/arrival, available capacity/booking and source lineage | TV2 / barge schedule owner | MISSING |
| `season` mandatory but absent | Approved season source, D4 boundary/application rule, and mapping compatible with DB enum | TV2; TV1/TV4 semantics; Backend schema owner | MISSING; D4 pending |
| Research costs/risk/emissions are not operational | Production-authorized cost, penalty, p, time and emissions sources/semantics with exact units and approval | TV2 + TV1 + TV4 | UNVERIFIED for production; approved research only |

## Persistence and concurrency boundary

Before any future public write flow, source rows and the prepared snapshot need a consistent read boundary: load the approved source version and UUID crosswalk, validate current row identities/versions, construct the snapshot with hashes/lineage, and reserve the plan in a transaction that prevents an unobserved source mutation from being represented as the captured state. A future implementation must choose row locks, source version columns, or an equivalent compare-and-set rule based on actual source ownership. This review does not add schema or claim that such source versioning currently exists.

The existing repository's FKs and `PhanBo` checks remain authoritative. The real BASE E2E previously demonstrated fail-closed behavior: solver result validates, but missing FK parents prevent allocation persistence and the transaction leaves no partial allocations. That proves rejection/rollback, **not** a successful 16-row allocation readback.

## Readiness

- Source-authority verification: **READY for the pinned research-only package**, subject to its existing allowlist/hash checks.
- Operational `LoHang`/`Tuyen`/`ChuyenSaLan` projection: **BLOCKED**.
- Successful allocation persistence/readback for the approved BASE run: **BLOCKED** until the crosswalk, source rows, and D4 season decision exist.
- No source-backed domain mapping or seed is implemented by this review. No Prisma schema, migration, research artifact, solver, or D1–D14 decision was changed.
