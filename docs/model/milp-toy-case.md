# P0.4 — MILP toy case (SYNTHETIC, isolated sandbox)

TV1 preparation, 2026-10-28. No production integration or approval of D1–D12 is implied. Every parameter in `services/optimizer/tests/fixtures/milp_toy_synthetic.json` is **synthetic**, hand-selected for arithmetic verification; IDs denote fictional facilities, not actual tariffs, schedules, capacity or emissions. Parameter-level evidence is registered as `SYN_P04_*` in `data/source_registry.csv`; local repository paths are intentional synthetic source URLs, not claimed external evidence.

## Review and approval boundary

Reviewed `milp-spec.md`, `../api/optimizer-contract.md`, `data-contract-proposal.md`, F4 specification, implementation and tests. Existing `milp.py` and `validator.py` remain unimplemented production placeholders. F4 is a separate exact-arithmetic calculation, with fee bases, COMMON fees, mixed boxes and discrete trip counts. It cannot be used as a multi-lot objective by summing results: that would charge shared trip fixed costs repeatedly.

| Rule | Mathematically specified | Still awaiting approval/data for production |
|---|---|---|
| R1 | Binary whole-lot assignment to exactly one option | Shipment payload/IDs; D5 cost quantity units |
| R2 | TEU load ≤ seasonal capacity × open flag | Sourced seasonal capacities, D4 seasons, D5 units, D12 packing policy |
| R3 | Incompatible destination/time pair forbidden | Exact gate/berth relationships, ready/cut-off milestones, drayage, handling/buffer and truck feasibility policy |
| R4 | Exclude only p > beta; equality allowed | Probability generation, distributions, penalty units and source data |
| R5 | Sum opened chartered trips ≤ K | Charter classification, explicit K and D6 null semantics |
| R6 | Fix selected option; contradictory locks infeasible | F8/P1 representation and backend validation |
| R7 | E ≤ epsilon when activated | Emission boundary, coefficients, trip-vs-load allocation, epsilon and D6 activation/null semantics |

R1/R2/R4 have clear algebra, but none has a finalized production data interface. R3/R5/R6/R7 have structural intent without complete operational semantics. No approval is inferred from this sandbox.

**D11 remains open:** toy input contains already aggregated door-to-door variable coefficients excluding trip fixed cost and penalty; no fee-item adapter, COMMON classification or production aggregation rule is implemented. **D12 remains open:** odd capacities are rejected, not silently rounded or governed by an added production packing rule. In this whole-lot, trip-indexed TEU model, `sum(n40*x) ≤ floor(Q/2)` already follows from integer nonnegative loads and R2. F4's aggregated trip-count calculation has different packing semantics. TV5 must reconcile this distinction rather than assume that adding the proposed inequality resolves all physical stowage questions.

## Local mathematical model

All variables are binary: y[l] truck, x[l,j] multimodal via the single ICD on trip j, z[j] opened trip. Lots cannot split. n[l]=n20+n40; t[l]=n20+2*n40. Costs use VND/container, fixed cost VND/trip, emissions kgCO2e/whole lot. Probabilities use integer basis points divided by 10000; this is a local fixture encoding, not D9 approval.

```text
min sum(n[l]*cR[l]*y[l]) + sum(F[j]*z[j])
    + sum(n[l]*(cB[l,j] + penalty[l]*p[l,j])*x[l,j])
R1: y[l] + sum_j x[l,j] = 1
R2: sum_l t[l]*x[l,j] <= Q[j]*z[j]; x[l,j] <= z[j]
R3: x[l,j] = 0 if destination differs, or
    ready[l] + drayage[l,j] > departure[j], or
    arrival[j] + terminal_buffer[l,j] > cutoff[l]
R4: x[l,j] = 0 if p[l,j] > beta
R5: sum_{chartered j} z[j] <= K
R6: each explicit locked option variable = 1
R7: sum(eR[l]*y[l]) + sum(eB[l,j]*x[l,j]) <= epsilon
```

The sandbox requires explicit K and epsilon, with neither disabled nor null. Trip capacities are explicit scenario values, not a seasonal lookup. All direct truck options are assumed feasible, with no truck risk penalty. Times are UTC and exact equality at a milestone is feasible. Drayage and terminal buffer are deterministic toy durations; no Monte Carlo or real reliability claim. Emissions are supplied whole-lot coefficients with no fixed trip term, **not a GLEC/ISO implementation**. Only cost minimization is implemented; no balanced/greenest weighting or production tie-break policy. An unused trip may be open if its fixed cost is zero; no business rule forbidding that is invented.

## Synthetic dataset

Topology: S1/S3 originate at SYN-IP-A, S2 at SYN-IP-B; multimodal passes SYN-ICD to SYN-PORT. Truck travels directly from its park to SYN-PORT. Two parks, one ICD, one destination and two trips; no coordinates/distances are required by this coefficient model.

| Shipment | Containers | TEU | Truck VND/container | Penalty VND/container | Truck kgCO2e/lot | Multimodal kgCO2e/lot |
|---|---:|---:|---:|---:|---:|---:|
| S1 | 2 × 20ft | 2 | 10,000,000 | 10,000,000 | 200 | 80 |
| S2 | 1 × 40ft | 2 | 9,000,000 | 10,000,000 | 100 | 40 |
| S3 | 1 × 20ft | 1 | 8,000,000 | 10,000,000 | 100 | 40 |

Both trips have synthetic capacity 4 TEU and are chartered. J1 fixed cost 4,000,000 VND; J2 5,000,000 VND. All six pair records have variable multimodal cost 3,000,000 VND/container, drayage 2 h, terminal buffer 2 h. S1/S3 p=0.10, S2 p=0.05. beta=0.10, K=2, epsilon=250 kgCO2e.

| Entity | Ready/departure UTC | Cut-off/arrival UTC |
|---|---|---|
| S1 | 2026-11-02 00:00Z | 2026-11-04 00:00Z |
| S2 | 2026-11-02 00:00Z | 2026-11-03 00:00Z |
| S3 | 2026-11-03 00:00Z | 2026-11-05 00:00Z |
| J1 | 2026-11-02 12:00Z | 2026-11-02 18:00Z |
| J2 | 2026-11-03 12:00Z | 2026-11-03 18:00Z |

S3 cannot reach J1; J2 misses S2's cut-off. Every other pair passes R3 and R4.

## Manual optimum and proof

Expected multimodal variable costs per whole lot are S1=8,000,000, S2=3,500,000, S3=4,000,000 VND. Truck totals are 20,000,000 + 9,000,000 + 8,000,000 = **37,000,000 VND**, with 400 kgCO2e; this cost baseline violates this scenario's emission cap and is not represented as feasible.

Enumerate the loads carried on J1, accounting for its capacity and forbidden S3 pair. For each load, choose the cheapest permitted remaining options:

| J1 load | Cheapest remaining choices | Total expected VND | kgCO2e |
|---|---|---:|---:|
| Empty | S1+S3 on J2; S2 truck | 26,000,000 | 220 |
| S1 | S2 truck; S3 truck | 29,000,000 | 280 (fails cap) |
| S2 | S1+S3 on J2 | 24,500,000 | 160 |
| S1+S2 | S3 truck | **23,500,000** | **220** |

For the S1-only row, sending S3 by J2 instead costs 30,000,000 and emits 220, so it cannot beat the optimum. In the last row, sending S3 on J2 adds 1,000,000 to the objective and reduces emissions to 160. This establishes the unique base optimum: **S1→J1, S2→J1, S3→ROAD; only J1 open**, using exactly 4 TEU on J1.

```text
2*(3,000,000 + 10,000,000*0.10)
+ (3,000,000 + 10,000,000*0.05)
+ 4,000,000 + 8,000,000 = 23,500,000 VND
80 + 40 + 100 = 220 kgCO2e
```

Expected penalty is 2,500,000 VND; transport plus trip charges total 21,000,000 VND. Synthetic cost saving against all-truck is 13,500,000 VND. These are expected costs, not actual payable invoices.

## Structures, solver and independent verification

`toy_milp.py` defines frozen local Pydantic structures (extra fields forbidden): `ToyInput`, `Shipment`, `Trip`, `Pair`, `Lock`; `ToyPlan` holds binary road/barge/open vectors in fixture order. Duplicate IDs/pairs, missing coefficients, non-UTC times, invalid references and unsupported odd capacities are rejected. Only literal `status=synthetic` is accepted. `ToyResult` contains status, optional plan/cost and actual solver version. There is no HTTP route, database access, change to official API contract or production adapter.

OR-Tools linear solver with SCIP is an experiment using an existing dependency, not the project's final solver choice. Objective coefficients are scaled by 10000 for basis-point probabilities. Backend arithmetic remains floating-point; independent cost comparison uses exact Fraction arithmetic. The toy's coefficient magnitudes are small enough for this test; no production numeric bounds or performance claim is made.

Statuses: OPTIMAL has a proven optimum; FEASIBLE has an incumbent without optimality proof; INFEASIBLE has no plan; NOT_SOLVED under the configured time budget maps locally to TIMEOUT with no plan; abnormal/unbounded/unknown status maps ERROR with no plan. Missing SCIP raises RuntimeError; invalid input raises validation error. FEASIBLE is never relabeled OPTIMAL. No artificial real-time timeout is asserted: termination-path tests inject solver codes, while feasible and infeasible tests run the actual solver. Default local budget is 10000 ms, configurable; production budget/seed remain pending.

`toy_validator.py` uses arithmetic predicates independent of model construction, recomputes objective exactly and checks R1–R7. It does not prove optimality. Base test enumerates all 27 assignments × 4 opened-trip patterns and checks the unique minimum separately from SCIP. Corrupted plans cover missing/duplicate/nonbinary assignments, unopened/overloaded trips, readiness/cut-off mismatch, beta, charter limit, locks and emission cap. It imports structures but never invokes the solver or shares solver eligibility helpers. Solver output is checked by this validator before return.

Feasibility cases include epsilon below minimum emissions, K=0 under a binding cap, late locked trip, contradictory locks, reduced/zero capacity, beta equality/exclusion and exact time boundaries. With epsilon=160 the optimum is 24,500,000 VND, all lots barge on both trips; S1 may be on either trip, so tests do not invent a tie-break rule. K=1 then makes that case infeasible.

## Verification and remaining dependencies

Run from `services/optimizer` using its Python 3.11 environment:

```powershell
.\.venv\Scripts\python.exe -m pytest -q -p no:cacheprovider
.\.venv\Scripts\python.exe -m ruff check . --no-cache
.\.venv\Scripts\python.exe -m mypy --cache-dir .mypy_cache_p04
```

Recorded result: see `milp-toy-result.json` for actual solver output (SCIP 10.0.0). Executed full optimizer suite: **82 tests PASS**, **Ruff PASS**, **mypy PASS (10 source files)**. Existing F4 tests are included. Four dependency deprecation warnings (Starlette/httpx and OR-Tools SWIG) remain; no failed checks. Cache writes were disabled/redirected because the existing pytest cache directory was not writable. Timeout/error code paths were simulated; production-scale performance and real timeout behavior remain TODO.

TV5 still needs to approve D1–D12, request/response fields and enums, IDs, errors, null semantics, objective scaling and modes, cost boundaries and units, capacity/packing policy, locks, timing milestones, source/provenance handling, synthetic gating and solver budget. TV2 supplies operational cost, capacity, timing and emissions evidence; TV4 confirms UAT and risk/lock/scenario semantics. Monte Carlo, seasonal parameter derivation, production validator/API adapters, 120-lot performance and production acceptance remain TODO. No backend, Prisma, official contract, commit or push is part of this change.
