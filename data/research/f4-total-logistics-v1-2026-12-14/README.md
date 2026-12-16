# F4 Total Logistics Cost — research overlay

Additive profile for `hybrid-scenarios-v1-2026-12-11`. It does not rewrite Hybrid inputs, F5 coefficients, the MILP or the `f4.1` wire contract. Status: **RESEARCH_ASSUMED_NOT_VERIFIED**.

Boundary: loaded, sealed dry container at the KCN gate → received in TC-HICT yard, plus declared storage and expected late risk. Before-origin empty positioning, customs/packing and ocean services after this boundary are excluded. Ordinary truck waiting is assumed inside the transport packages; extra waiting/event charges require another input scenario.

## Cost catalogue

Amounts below are research reference amounts, not verified invoices. Each line in the API includes source IDs, applicability assumptions, unit, quantity, inclusion link and contribution; `source_registry.csv` and `calculation_evidence.json` provide the original quotes/formulas. The same 99 source records are registered additively in the root registry, preserving its original rows.

| Cost | 20ft | 40ft | Unit | Value / applicability |
| --- | ---: | ---: | --- | --- |
| Direct truck transport | By selected KCN | By selected KCN | VND/container | TTL SOURCE_BASED proxy; export direction, gross amount, HICT terminal and normal toll/wait inclusion ASSUMED |
| Toll/bridge charge separately | MISSING | MISSING | VND/container | Baseline ASSUMED_INCLUDED in truck quote, never interpreted as zero price; separate stress allowance is explicitly ASSUMED |
| HICT truck receipt | 1,242,000 | 1,728,000 | VND/container | Published 2026 VAT8 column; separate payer/event applicability ASSUMED |
| HICT truck fuel | 108,000 | 151,200 | VND/container | DERIVED: HF2 100,000/140,000 × assumed 1.08; historical tier, not a 2027 fuel forecast |
| Public infrastructure | 250,000 | 500,000 | VND/container | Historical SOURCE_BASED reference; scenario-year applicability ASSUMED, no automatic 50% reduction |
| KCN → ICD feeder | By selected Hybrid lot | By selected Hybrid lot | VND/container | DERIVED in Hybrid from TTL/distance/minimum-charge assumptions |
| ICD truck receipt | 820,800 | 1,209,600 | VND/container | DERIVED: published QV yard fee × assumed 1.08; assumed yard-based receiving flow |
| ICD load to barge | 507,600 | 745,200 | VND/container | DERIVED: published QV barge fee × assumed 1.08; applicability/direction not confirmed |
| ICD storage | 16,200 | 27,000 | VND/container per assumed billing block | ASSUMED one billed amount; daily denominator remains MISSING, not silently converted to /day |
| Scheduled slot | 1,820,000 | 2,600,000 | VND/container | DERIVED: MSC 70/100 USD × assumed FX26,000; source includes tax, no second VAT |
| HICT barge discharge | 461,160 | 677,160 | VND/container | Published VAT8 column; separate billing ASSUMED; bundled-lift sensitivity removes these charges |
| HICT storage | 43,200 | 64,800 | VND/container per modelled billed day | Published tier-1 /day; ASSUMED one billed day, no free-day credit silently granted |
| Charter fixed fee | Hybrid `fixed_vnd` | Same vessel charge | VND/trip | ASSUMED Hybrid proxy, not a charter quote. Charged once per required trip for the entire cohort, no slot fee |
| Extra weighing / internal transfer | Published candidate rates | Published candidate rates | VND/container/event | SOURCE_BASED candidate, ASSUMED event count 0; internal transfer already includes its lift/move/drop |
| Extra inspection / detention | MISSING | MISSING | Depends on actual event | Not incurred in the declared event profile, not assigned a zero tariff |
| Expected risk | π × max(pair p) | π × max(pair p) | VND/container | DERIVED conservative cohort envelope from Hybrid policy/MC estimates; not a confidence bound or new simulation |

## Mapping to unchanged f4.1

- ROAD `truck_kcn_port` is a **model-built** transport-to-yard aggregate: TTL + HICT truck receipt + fuel, not a claim that the supplier quote bundles them. Toll is an explicit `INCLUDED_IN` link by hypothesis, or a separate sensitivity item. Public infrastructure stays separate.
- MULTIMODAL: feeder → `truck_kcn_icd`; ICD receipt + load + storage → `lift_icd`; slot or whole-charter fixed fee → `barge_freight`; HICT barge discharge → `barge_discharge_port`; public infrastructure separately.
- COMMON `terminal_handling` holds the common declared HICT storage charge only. It is added once to each alternative, not double-counted inside either one.
- This is a documented research aggregation map. TV1/TV5 must review semantic mapping and operational applicability before any verified/operational release. No new cost code or contract field is introduced.
- Backend reconciles each applied aggregate with the itemized ledger; the Python core owns totals, recommendation and thresholds. Missing mandatory applied values remain null and suppress conclusions.

## Cohorts, thresholds and sensitivity

Cohorts must share one KCN/tariff lane and penalty policy; both 20ft and 40ft are supported for total comparison. Mixed sizes have no single scalar n_min. A heterogeneous-lane/heterogeneous-policy scalar threshold needs a TV1 contract decision; no weighted quote is silently invented. No per-lot charter allocation is exported.

F4 computes required trips from TEU/40ft packing and repeats fixed vessel cost accordingly. The selected physical sailing must fit the actual cohort. `CAPACITY_STEP` is only a hypothetical demand probe just above one vessel capacity, showing the second-trip cost step; it does not book another sailing or bypass F5 R5/admission.

Sensitivity is recomputed through the same HTTP F4 core: FX24k/28k, bundled loading/discharge, TTL already including HICT truck receipt/fuel, separate toll allowance, doubled storage, charter proxies of 48/72 twenty-foot slot equivalents, and the capacity step. These are deterministic design hypotheses, not market confidence intervals. Since trip cost is a step function, n ≥ n_min does not guarantee every larger quantity saves money. For Hybrid R3 L002, the TTL-terminal-bundled hypothesis reverses the cheaper mode; the nominal saving is therefore not a verified operational saving.

`build_profile.py` deterministically rebuilds the overlay from existing files using its recorded acquisition timestamp; `--register` only appends missing source IDs. Backend pins manifest/output/input hashes. Rebuilding changed inputs requires a reviewed profile/hash update; do not overwrite the original Hybrid package or promote any PENDING approval.
