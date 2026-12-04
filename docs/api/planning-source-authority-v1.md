# Planning Source Authority v1

**Status: TV5 Backend foundation — review draft.** This document and verifier do not approve a research package, production source, tariff conversion, or Planning POST. No endpoint or database write is introduced.

## 1. What the pinned artifacts prove

The current BASE package is useful as a schema and reproducibility fixture, but it is not a currently authorized source package for a Backend reservation:

- `research-dataset-v1-2026-11-24/runs/base-control-approved-v1-2026-11-24/manifest.json` records `research_approved=true`, `logistics_ready=false`, and `milp_executed=false`. Its `f5_input.json` hash is `0afcf30a84cb44aabe048ed3e40180d52b29c654d2640e6e280c0433c364a524`; the run source-lock hash is `28ba703d7631be78b2f29937211b36617201639af71682d7e6cc4f03b8628a`.
- The same run's `decision.json` says `APPROVED_RESEARCH_ONLY`, decision `USER_TV1_TV2_BASE_RESEARCH_SIGNOFF_20261124`, and scope `BASE_CONTROL_SYNTHETIC_COST_RISK_EMISSIONS_COMPARISON_NOT_OPERATIONAL`.
- The later `tv1-scenario-signoff-v1-2026-11-24/manifest.json` says `research_approved=false`; `signoff.csv` marks `EXPORT_SIGNOFF` as `BLOCKED`; and its report concludes export is blocked pending an owner decision. Its audit says `logistics_ready=false` and does not claim a MILP run.
- `tv1-scenario-signoff-v1-2026-11-24/field_audit.csv` lists all 53 F5 paths as schema `PASS`, but approval `PROPOSED_NOT_SIGNED`.

These artifacts are not silently reconciled. The run's conditional research decision remains evidence of a prior synthetic scope; the later signoff blocks a currently exported configuration. The new verifier therefore requires a separate server-owned trust anchor matching exact scenario/version, manifest/source-lock/approval digests and field-evidence digest. No trust anchor for the real BASE package is supplied by this Backend change.

### Evidence classification

| Evidence | Present and machine-checkable | Documented, not machine-authoritative | Missing or unapproved |
|---|---|---|---|
| F5 input and schema | `f5-offline.1` schema, pinned `f5_input.json`, JCS/file hashes, fixed seed, structure and exact integer types | Source catalog, field audit and cost reconciliation describe sources/assumptions | Current approval to export/use the combined source package is blocked; no operational readiness or solver execution |
| Provenance | Run, dataset, source-lock, signoff and approval artifact files with hashes | Some bindings identify dataset/field/target/conversion and scenario versions | Field audit is unsigned; latest signoff has `research_approved=false`; several numeric values are conditional research assumptions |
| Prechecks | Road/ICD/gross checks are recorded in `validation.json` and `tv1_input.approved.json` | Their scope and assumptions are described in reports | Evidence is for this frozen synthetic input only; it is not recalculated from current PostgreSQL rows |
| DB binding | Prisma has UUID primary keys, codes, labels, source names/URLs/timestamps and relational links | Test fixture builds explicit UUID ↔ external-ID bindings | No production source-binding or research-approval records; fixture UUIDs are test IDs |

The hashes above identify files; a matching hash proves byte identity only. It does not prove source truth, approval authority, logistics readiness, or commercial applicability.

## 2. Coverage matrix for all `f5-offline.1` paths

`READY` below means the schema/field format is implemented or a direct domain field exists; it does not mean current rows are approved or present. `MISSING` means no authoritative Backend source/mapping exists. `UNAPPROVED` means data exists in a research artifact but its current use/export or semantics lacks approval. The latest field audit is `PROPOSED_NOT_SIGNED` for every row below.

| F5 field path(s) | Current source or derivation | Unit / precision | Provenance, approval and validation | Availability / owner |
|---|---|---|---|---|
| `contract_version` | Constant from F5 schema | Version string | Must equal `f5-offline.1`; schema validator enforces | READY for schema / TV1 |
| `scenario_id` | BASE `decision.json`, run manifest | Identifier string | Must match package, approval and input; latest export signoff conflicts/blocks | UNAPPROVED / TV1 + TV2 |
| `data_status` | F5 schema requires literal `synthetic` | Enum string | Synthetic label is not approval; production/real rows must not be relabeled | READY for schema; UNAPPROVED package / TV1 |
| `generation_method` | BASE preparation/decision artifact | Description string | Must identify the synthetic method and scope; not a source of numeric authority | UNAPPROVED / TV1 |
| `seed` | BASE run and approved parameter artifact | Integer `0..2,147,483,647` | Exact integer; no coercion/rounding | Value present, export UNAPPROVED / TV1 |
| `model.status`, `model.reason` | F5 schema plus scenario decision | Literal `synthetic`; text | `status` must match root; reason must retain limitations, not imply operations | READY for schema; reason/approval UNAPPROVED / TV1 |
| `model.industrial_parks[]`, `model.icd`, `model.terminal` | Identity/routing artifacts; possible DB `DiemNut.code` bindings | External IDs | Requires explicit role/scope mapping; names are not join keys; research approval unresolved | UNAPPROVED; runtime UUID mapping MISSING / TV2 + TV5 |
| `model.beta_bps` | BASE parameter artifact | Integer basis points `0..10000` | Exact bps; risk policy is a synthetic stress heuristic, not calibrated probability | UNAPPROVED / TV1 |
| `model.max_chartered_trips` | BASE parameter/candidate trips | Non-negative integer trips | Exact integer; charter semantics and `null` mapping need approved rule | UNAPPROVED / TV1 |
| `model.emission_cap_kgco2e` | BASE synthetic emissions scenario | Integer kgCO2e | Exact integer; not GLEC/ISO operational inventory; no rounding | UNAPPROVED / TV1 |
| `model.shipments[].id` | BASE external ID; candidate DB `LoHang.id` is UUID and `referenceCode` nullable | External ID string ↔ UUID | Must have explicit one-to-one binding; UUID is not inferred as F5 ID | MISSING for operational binding / TV5 |
| `model.shipments[].park`, `model.shipments[].terminal` | Identity/routing artifacts; `LoHang.originNodeId`/`destinationNodeId` link to `DiemNut` | External node ID | Requires approved node role and facility mapping; don't join by label/name | UNAPPROVED / TV2 + TV5 |
| `model.shipments[].n20`, `model.shipments[].n40` | Direct candidate `LoHang.containers20ft`/`containers40ft` | Whole container counts | Non-negative exact integers; must match source row; mixed-size cost semantics still unresolved | READY as columns; approved package binding MISSING / TV5 + TV1 |
| `model.shipments[].ready_at`, `model.shipments[].cutoff_at` | Direct candidate `LoHang.readyAt`/`cutoffAt`; BASE schedule artifacts | UTC timestamps | Convert to UTC without rounding beyond the F5 timestamp contract; prechecks must be recomputed | READY as columns; package lineage UNAPPROVED / TV5 + TV2 |
| `model.shipments[].truck_vnd_per_container` | Research road/cost artifacts; possible `BieuPhi.amountVnd` only after applicable tariff mapping | Exact integer VND/container | No authoritative row-to-field mapping; `per_teu` is not implicitly `per_container` | MISSING / UNAPPROVED; TV1 + TV2 + TV5 |
| `model.shipments[].penalty_vnd_per_container` | Synthetic expected-risk penalty parameter | Exact integer VND/container | Distinct from transport cash cost; penalty policy not an operational fee | UNAPPROVED / TV1 |
| `model.shipments[].truck_kgco2e` | Synthetic author coefficients in research input | Exact integer kgCO2e/lot | Not operational emissions or a verified GLEC factor | UNAPPROVED / TV1 + TV2 |
| `model.trips[].id` | BASE external trip IDs; possible DB `ChuyenSaLan.code` binding | External ID string ↔ UUID | Require explicit binding and exact selected-trip membership | MISSING for operational binding / TV5 |
| `model.trips[].icd`, `model.trips[].terminal` | Trip route relation `ChuyenSaLan.routeId` → `Tuyen` → node UUIDs; identity artifacts | External node IDs | Requires approved ICD/terminal role and exact binding | UNAPPROVED / TV2 + TV5 |
| `model.trips[].departure_at`, `model.trips[].arrival_at` | Direct `ChuyenSaLan.departsAt`/`arrivesAt`; BASE schedule artifacts | UTC timestamps | Exact source times; schedule evidence and route/trip identity must match | READY as columns; current schedule source MISSING/UNAPPROVED / TV2 + TV5 |
| `model.trips[].capacity_teu` | DB `ChuyenSaLan.capacityTeu`; research CAPACITY has available/assumed capacity distinctions | Exact integer TEU | DB field may be nominal capacity, not available/bookable TEU; no substitution without rule | Field READY; semantics UNAPPROVED / TV1 + TV2 |
| `model.trips[].fixed_vnd` | DB `BieuPhi` may hold `fixed_trip`; BASE sets fixed cost to zero under no-charter assumption | Exact integer VND/trip | `0` is not proof of a free trip; attribution and fee coverage need approval | UNAPPROVED / TV1 + TV2 |
| `model.trips[].chartered` | Candidate `ChuyenSaLan.fullCharter` | Boolean | Requires explicit semantic equivalence and source binding | Field READY; mapping UNAPPROVED / TV1 + TV5 |
| `model.pairs[].shipment`, `model.pairs[].trip` | Explicit BASE pair list / Cartesian selection; no pair model in Prisma | External IDs | Must be unique and cover the exact schema-required pairs; feasibility is not inferred from Cartesian presence | MISSING as DB source / TV1 + TV5 |
| `model.pairs[].multimodal_vnd_per_container` | Synthetic barge cost scenarios; possible tariffs only with approved formulas | Exact integer VND/container | `per_teu`, bundled charges and mixed sizes require explicit conversion approval | MISSING / UNAPPROVED / TV1 + TV2 |
| `model.pairs[].p_bps` | Synthetic risk scenario parameters | Integer basis points `0..10000` | No calibrated or operational probability source; exact bps only | MISSING / UNAPPROVED / TV1 |
| `model.pairs[].drayage_h`, `model.pairs[].terminal_buffer_h` | Synthetic schedule-time inputs; some derived windows in research files | Exact integer hours | Fractional values cannot be rounded; buffer inclusion/counting must be approved | MISSING as current DB fields / UNAPPROVED / TV1 + TV2 |
| `model.pairs[].kgco2e` | Synthetic multimodal emissions coefficients | Exact integer kgCO2e/lot | No operational mode-specific emissions factor or approved derivation | MISSING / UNAPPROVED / TV1 + TV2 |
| `model.locks[].shipment`, `model.locks[].option` | BASE locks are empty; no lock model exists in Prisma | External ID / enum text | Empty fixture does not establish production lock policy or locked shipment mapping | MISSING for non-empty locks / TV1 + TV5 |
| `road_costs[].shipment`, `multimodal_costs[].shipment`, `multimodal_costs[].trip`, `trip_costs[].trip` | Explicit cost breakdowns in BASE artifacts; DB tariff rows have optional route and validity interval | External IDs | Exact ID/binding and source row required; no client monetary values | Artifact present, DB projection MISSING / TV2 + TV5 |
| `road_costs[].basis`, `multimodal_costs[].basis`, `trip_costs[].basis` | F5 schema literals | `VND/container` or `VND/trip` | Basis must match component semantics exactly | READY for schema; tariff conversions UNAPPROVED / TV1 + TV5 |
| `road_costs[].components[].code`, `multimodal_costs[].components[].code`, `trip_costs[].components[].code` | Research cost ledgers or approved DB tariff component mapping | Non-empty component code | Unique within alternative; code must bind to source evidence, not be fabricated | Artifact codes exist; operational mapping MISSING / TV2 + TV5 |
| `road_costs[].components[].amount_vnd`, `multimodal_costs[].components[].amount_vnd`, `trip_costs[].components[].amount_vnd` | Research reconciliation/cost artifacts; candidate DB `BieuPhi.amountVnd` | Exact integer VND | Sum must match coefficient; `per_teu` conversion, coverage, bundles, VAT treatment and fixed-trip attribution are not inferred | Values present in synthetic run; operational authority UNAPPROVED / TV1 + TV2 |

Repeated field paths above enumerate the 53 entries in `field_audit.csv`. The research package includes source catalogs, cost audits and pair audits, but those artifacts currently identify proposed values and assumptions; they do not furnish a signed per-field approval. `data_contract/source_field_mapping.csv` is research mapping guidance, not a DB migration or automatic export rule (`automatic_export=false`).

## 3. Versioned research source package contract

The Backend verifier accepts only `planning-research-source-package.v1`. It is a content-addressed evidence envelope, separate from both the Planning HTTP request and `planning-optimizer-http.v1`.

Required package fields are defined by `PlanningResearchSourcePackageV1` in `apps/backend/src/plans/planning-source-authority.ts`:

- `scenario.id/version`, `dataset.id/version`, `f5_input_schema_version`.
- Exact UTF-8 dataset manifest and source-lock contents plus SHA-256; every source-lock entry must have matching artifact bytes in `source_artifacts`.
- `approval` status, decision ID, scope, evidence bytes and digest.
- Complete `f5_input` plus SHA-256 of its RFC 8785 JCS canonical bytes.
- One `source_binding` for each of the 53 F5 field paths. A binding identifies dataset, field, F5 target, source key, artifact path/hash, authority class (`source`, `approved_derivation`, `approved_scenario`), unit, precision and conversion identifier.
- Scenario/source bindings and solver-external prechecks. `precheck_evidence.content` is the exact JCS representation of prechecks and is bound to the exact F5 input digest.
- Explicit F5 external ID → DB UUID maps for shipments and trips.
- `package_sha256`: JCS hash of every package field except `package_sha256` itself.

Raw artifact hashes use exact UTF-8 bytes. F5 input and package hashes use JCS bytes. Hashes prove byte identity only. Conversion identifiers and approval status are accepted only when they match a **server-owned** `TrustedPlanningResearchApproval` entry, including exact scenario/dataset versions, decision, approval evidence, manifest, source lock, field-evidence digest and allowlisted conversions. The package cannot nominate or create its own trust anchor.

The verifier reuses `validateF5InputBoundary` for actual `f5-offline.1` structure, integer/bps limits, whole-shipment/container math, required pair/cost structure, provenance, prechecks and UUID bindings. It rejects missing field evidence, unknown targets, unknown/duplicate bindings, hash mismatch, unapproved conversion, missing approval, precision/unit mismatch, or package/precheck/input mismatch. It never constructs or repairs an input and never performs DB or solver operations.

Test approvals in `planning-source-authority.spec.ts` are explicitly `TEST_ONLY`; they test the verifier mechanics, not BASE approval or acceptance of production data. No production or BASE trust entry is installed.

## 4. PostgreSQL projection and transaction strategy

### Values readable from current models

- `LoHang`: UUID, optional `referenceCode`, origin/destination node UUIDs, 20/40 counts, ready/cutoff timestamps, data label and limited source metadata.
- `DiemNut`: UUID/code/type/active flag/data label and limited source metadata.
- `Tuyen`: UUID/code/mode/endpoints, nullable distance/duration and limited source metadata.
- `ChuyenSaLan`: UUID/code/route, schedule, nominal `capacityTeu`, season, `fullCharter`, data label and limited source metadata.
- `BieuPhi`: amount `Decimal(18,0)`, `FeeBasis`, `FeeKind`, mode, optional route, validity interval, data label and limited source metadata.

These are row values, not proof the rows are approved, current, uniquely applicable or sufficient for F5. A source projector must reject absent/inactive references, ambiguous route/tariff coverage, stale/overlapping tariffs, provenance mismatch and any unapproved conversion. Existing Prisma seed inserts no domain data.

### Values requiring approved derivations or separate source records

No current model stores penalty, truck/multimodal emissions, miss probability, drayage, terminal buffer, available (rather than nominal) trip TEU, pair eligibility, approved locks, scenario version, source-field bindings, or complete precheck evidence. These must arrive as separately approved source rows/artifacts or use exact derivations whose conversion IDs and semantics are approved. Do not derive emissions from distance, probability from slack, drayage from travel time, or cost from `per_teu` by assumption.

### Narrow future transaction boundary

1. Begin a short PostgreSQL `REPEATABLE READ` or `SERIALIZABLE` transaction.
2. Read selected source rows, route/trip/tariff rows, source labels and all evidence bindings in the same MVCC snapshot; validate eligibility and exact units.
3. Build the immutable source package and planning snapshot, verify source/package hashes, then call Preparation and F5 Boundary Validator.
4. Reserve idempotency and insert `KeHoach(queued)` using the **same transaction client**. Commit before returning `202`; do not hold a transaction across Optimizer HTTP.
5. Persist source artifact IDs/versions/hashes and prechecks in the immutable input snapshot. Later source mutation does not rewrite the plan snapshot. If reservation serialization conflicts, retry the entire read/prepare/reserve transaction a bounded number of times; re-read sources and recompute hashes.

Current `PlanningExecutionRepository.reserve()` owns its own create/replay transaction and does not accept a caller's transaction client. To atomically link source reads and reservation, a future change needs a repository transaction-client entry point that preserves the same unique key/fingerprint CAS logic. No in-memory idempotency or global scope is acceptable.

No Prisma migration is added in this foundation. If source packages must be centrally registered in PostgreSQL, the narrow minimum is:

- `PlanningResearchApproval(scenarioId, scenarioVersion, datasetId, datasetVersion, decisionId, approvalStatus, approvalScope, evidenceSha256, manifestSha256, sourceLockSha256, fieldEvidenceSha256, approvedConversionIds, approvedAt, revokedAt)` with unique `(scenarioId, scenarioVersion, datasetId, datasetVersion, decisionId)`, immutable evidence digests and explicit revocation semantics.
- `PlanningSourceArtifact(datasetId, datasetVersion, artifactPath, sha256, mediaType, capturedAt)` unique on dataset/version/path; immutable content identity.
- If row-level DB projection is persisted separately: `PlanningSourceBinding(artifactId, sourceRowKey, sourceField, f5Target, unit, precision, conversionId, approvalId)` with FK restrictions and unique `(approvalId, f5Target, sourceRowKey)`; do not duplicate full artifact bytes per plan because the canonical input snapshot already contains verified digests.
- Precheck evidence must be scoped to exact input hash/scenario and carry checker version and outcome; never reuse it when shipment, trip, source or time input changes.

These are requirements for a reviewed schema proposal, not authorized migrations. Existing `KeHoach.inputSnapshot` can retain verified package hashes without adding these tables, if an approved immutable registry is supplied from a separately governed source.

## 5. Authentication and idempotency scope

Repository inspection found no auth guard, JWT/OIDC principal, user/tenant model or principal ownership in Backend. Existing GET/CRUD routes do not establish a caller identity. A shared literal idempotency scope would allow cross-caller key replay and is rejected. Derive scope from a verified principal/tenant only after the auth contract exists; until then public Planning POST must remain disabled. CORS, UUIDs, an idempotency key and feature flags are not authentication.

## 6. Decisions required to unblock Planning POST

| Owner | Concrete decision/evidence needed |
|---|---|
| TV1 | Approve one versioned F5 research source-package/field-evidence mapping; define cost component semantics, `per_teu` conversion, fixed trip cost, expected penalty, p-bps, emissions, hours, mixed-size support and exact precision/conversion IDs. Resolve the current BASE signoff conflict. |
| TV2 | Publish the signed source/assumption mapping and row keys for every F5 path; state which source rows are real/estimated/synthetic and refresh/version policy; approve any dataset package export. |
| Backend | Provide source projector reads from actual DB, explicit DB UUID ↔ F5 ID bindings, exact source hashes, and same-transaction reservation entry point. Do not trust request-supplied cost/provenance. |
| Security/Technical Lead | Establish authentication and principal/tenant ownership so the idempotency scope and GET access are caller-bound; define research-only route access and deployment gate. |
| TV1/Backend operations | Verify Python HTTP interoperability, private-network/mTLS, worker availability/recovery and deployment configuration before accepting anything that claims executable queued work. |

Planning POST remains blocked until field evidence and approval are trusted, required values can be projected from authoritative sources, auth scope exists, and the worker/Optimizer gates are verified. `APPROVED_RESEARCH_ONLY` is not production approval or HTTP interoperability approval.
