# Experimental F4–F5–F7 TLC alignment

Status: **EXPERIMENTAL_RESEARCH_ONLY**, not an approved operational cost model.
The user authorized this experimental baseline on 2026-12-14. This is not approval
of terminal inclusion, toll, storage, charter prices, or research readiness.

The original `inputs.json` remains the immutable R3 archive. Active runtime uses
`multi-scenario-v1/registry.json`, with pinned dataset/profile/manifest versions,
source-input hashes and per-scenario artifact hashes for 19 source-admitted Hybrid
scenarios and nine cost variants. Eleven gross-admission rejections remain blocked.
Original Hybrid and BASE fixtures are unchanged; technical admission is not business approval.

Rebuild from repository root:

```powershell
apps/backend/node_modules/.bin/tsx apps/backend/scripts/build-cost-alignment.ts
```

Build the active multi-scenario registry with fresh TV1 source admission:

```powershell
apps/backend/node_modules/.bin/tsx apps/backend/scripts/build-cost-alignment-registry.ts
```

Both adapters pin the registry SHA and verify the referenced scenario artifact,
dataset version, original source hash and cost profile. Backend regenerates the
F4 ledger and reconciles the full compiled input hash. Python still runs original
source admission and selected-input admission plus the independent result validator.

The compiler uses the existing pinned F4 TLC profile and ledger, never recorded
solver outputs. `inputs.json` contains inputs and line provenance only, no optimal
assignments, savings or other solver results. Both adapters pin the artifact byte
hash. Backend additionally reconciles each ledger against the current F4 builder;
Optimizer checks original Hybrid admission before selecting this overlay. Arbitrary
client coefficients and unsupported scenarios are rejected. Changing an artifact
requires review and explicit adapter pin updates, not silently accepting drift.

Cost boundary: loaded dry container at KCN gate → TC-HICT yard receipt plus
declared storage and expected miss risk. Road receiving/fuel and multimodal lift
events are separate in BASE **by assumption**. TTL toll/wait inclusion, terminal
coverage, ICD billing period, one HICT billed day, historical tariff validity, FX,
VAT/infrastructure applicability and charter proxy remain unverified research
assumptions. See the F4 profile/source registry and `F4-F5-cost-matrix.csv`.
Missing event tariffs are not zero prices; optional event counts and bundled
coverage assumptions must remain visible. No automatic infrastructure discount.

Scheduled trips use the slot rate, without a charter fee. Charter replaces the
slot with a fixed fee once per opened trip and variable handling/feeder costs.
F5 retains original per-pair p and π, adds expected risk once and shares F_j over
the selected trip cohort without allocating it arbitrarily to lots. MILP and the
frozen `f5-offline.1` schema are unchanged. Only coefficients and the additive
research adapter envelope change. Original request envelopes still select original
Hybrid costs; old plans are never repriced.

Aligned F4 is opt-in via the same cost model ID. One-lot F4 and F5 costs reconcile.
For same-lane/common-penalty cohorts, the adapter can aggregate exact expected risk
using container-weighted original pair probabilities, only if representable at
f4.1 precision. Nonrepresentable cases fail closed rather than round a recommendation.
Heterogeneous risk cohorts receive a correct selected-quantity cost comparison but
no certified scalar threshold for a changed mix. Mixed sizes and heterogeneous
lanes retain existing restrictions. Original F4 retains the conservative max-p
reference. This distinction is explicit in responses/UI, not a MILP formula change.

F7 compares the same immutable input, selected lots, cost variant, mode, β and
epsilon/delta context. ALL_ROAD runs the existing independent validator; when it
violates R7 it remains a reference labelled infeasible under that cap. Heuristic
baseline is NOT_IMPLEMENTED, not fabricated. CO₂e includes existing Hybrid transport
WTW only; yard/handling/storage emissions are MISSING, not zero and not full TLC CO₂e.

Backend stores the input, profile/manifest/artifact hashes, original source hash,
assumptions, ledger and result/ALL_ROAD validation in existing JSON snapshots. Read
endpoint `/api/v1/research-planning/plans/:id/cost-comparison` never reprices from a
current catalog. Experimental F7 view is separate from the legacy F7 surface.

Live acceptance probe (requires the existing imported research DB and enabled
development research gate): `python apps/backend/scripts/check-cost-alignment.py`.
This explicitly creates three synthetic research plans on its first run and reuses
saved idempotency keys on rerun. Evidence, detailed cost CSVs and comparison JSON
are written to ignored `.cache/cost-alignment/live/`. No migration/import is run.
Use Backend mode → Planning → HYB_MEDIUM_WET_R3 → cost scope "TLC thử nghiệm · BASE"
→ optimize/save → experimental F7. Legacy Hybrid remains the default selection.

Before official acceptance: TV1 confirms heterogeneous cohort threshold/risk
policy and objective interpretation; TV2 verifies inclusion, payer/event scope,
validity, storage denominator, charter quote and missing emissions; TV5 reviews
experimental admission, persisted snapshot integrity and operational release gates.
This package supports evaluation, not an operational-savings claim.
