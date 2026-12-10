# TV5 F5 v2 Internal Optimizer Adapter v1

## Scope and source baseline

This is an internal NestJS client for the TV1 HTTP v2 endpoint. It adds no controller,
Planning Write route, persistence path, or operational data admission. The upstream source
used for contract review and real HTTP verification is `origin/feature/tv1-10-http-v2`
at `2197e028d7485199928ed6f056f6aba7c6c03b9e` (`2197e02`).

The wire contract is `planning-optimizer-http.v2`, input schema `f5-offline.1`,
`POST /internal/v2/f5/solve`. The source implements multi-stage epsilon-constraint over
the existing single F5 MILP core. It is not identified as AUGMECON.

## Admission boundary

The client accepts only the exact RFC 8785/JCS hash of the pinned BASE CONTROL fixture:

`090ff43bc98f7feb8903035f46f37ed62e48d37d41c53414bb1350c25721c036`

The fixture is `data/research/research-dataset-v1-2026-11-24/runs/base-control-approved-v1-2026-11-24/f5_input.json`.
It remains `synthetic`, `APPROVED_RESEARCH_ONLY`, and `logistics_ready=false`; the adapter
does not promote it to operational data. Only `risk_source=precomputed` is emitted. Other
inputs, Monte Carlo, and non-BASE provenance are rejected before HTTP transport.

## Request contract

The internal `F5V2SolveInput` requires `plan_id`, `idempotency_key`, `optimization_mode`,
`objective_params`, `time_budget_s`, pinned `provenance`, and `f5_input`.

Supported modes and exact parameters:

| Mode       | Required `objective_params`                                  |
| ---------- | ------------------------------------------------------------ |
| `cheapest` | `{}`                                                         |
| `balanced` | `{ "epsilon_kgco2e": <explicit non-negative safe integer> }` |
| `green`    | `{ "delta_vnd": <explicit non-negative safe integer> }`      |

The client does not choose or default epsilon/delta. `time_budget_s` is explicit, integer
1–60. The client builds `request_id`, computes `input_sha256 = SHA256(JCS(f5_input))`,
then `request_sha256 = SHA256(JCS(request without request_id and request_sha256))`. These
hashes are integrity/correlation fields, not plan fingerprints.

## Response reconciliation and numeric handling

The adapter enforces exact top-level response keys, contract/schema versions, request/plan/
idempotency/hash echoes, mode/parameters, `effective_input_sha256`, result status semantics,
required nested object/array shapes, numeric string representations, and exact result
reconciliation. The implementation follows TV1 `f5_input.assignment_values()` at
`2197e02` and canonical contract §4 / §6 / §7:

- ROAD cost: `(n20 + n40) * truck_vnd_per_container`.
- MULTIMODAL cost: `(n20 + n40) * (multimodal_vnd_per_container + penalty_vnd_per_container * p_bps / 10000)`.
- `expected_penalty_vnd`: sum of the probability-weighted penalty term for selected
  MULTIMODAL assignments.
- Each assignment CO2e equals the selected ROAD `truck_kgco2e` or MULTIMODAL pair `kgco2e`;
  `total_kgco2e` is the exact sum. No trip-level CO2e is added in Mode A.
- `total_cost_vnd` is the exact sum of all assignment costs and exactly one `fixed_vnd` for
  each used/opened trip. Trip IDs, assignment coverage, pair/schedule eligibility, per-trip
  capacity, `beta_bps`, and `max_chartered_trips` are checked against the pinned input.
- The response risk summary and emission breakdown are reconciled to the selected assignments.

VND values use reduced rational arithmetic with `bigint`; integer CO2e and probability basis
points are checked without floating-point equality or monetary rounding. Wire VND fractions
such as `"a/b"`, integer CO2e strings, and four-decimal miss probabilities remain strings.
Malformed or mathematically inconsistent results raise the typed
`F5V2InvalidResponseError`; response content is not included in error messages.

For `MULTIMODAL` rows, `miss_probability` must equal the exact four-decimal rendering of
the matching input pair's `p_bps / 10000`, and must remain in `[0, 1]`. VND response fields
that carry exact amounts must use integer or reduced rational form; non-canonical fractions
such as `"2/4"` are rejected.

Mode bounds follow the TV1 response stages:

- `cheapest`: payload emission cap is not applied; final cost must equal its tie-break cost
  cap, with no `constraints.cost_cap_applied_vnd` or `c_min_vnd` claim.
- `balanced`: `total_kgco2e <= epsilon_kgco2e`; both stage epsilon caps and the final
  tie-break cost cap must reconcile with the returned plan.
- `green`: the required `c_min_vnd` must match TV1's pinned BASE CONTROL known-answer
  reference `151915200` from canonical contract §11. The applied cap must equal
  `c_min_vnd + delta_vnd`; the plan cost must be between that reference and the cap, and
  stage caps must agree. The Backend does not solve a substitute baseline.

TV1's external gross-weight and ICD-loading checks depend on protected service-side datasets
that are not part of `f5_input` or the HTTP response. Those checks remain TV1-owned; this
adapter validates the input-expressible assignment and optimization invariants above.

HTTP `200` may represent `OPTIMAL`, `INFEASIBLE`, or `TIMEOUT`. Non-optimal results must not
contain assignments, opened trips, totals, emission summary, or plan risk totals. `INFEASIBLE`
is accepted only at the first stage; `TIMEOUT` must be a valid stage prefix whose last row
matches `failed_stage`, with earlier rows proven `OPTIMAL`. A green timeout before the
reference stage may legitimately have null `c_min_vnd` and cost cap. The adapter returns the
validated wire result without mapping it into Prisma or activating a plan workflow.

## Transport and errors

The client reuses the configured optimizer URL, loopback-only HTTP development setting,
and existing F5 HTTP transport. HTTPS requires the existing client certificate/key/CA
configuration. The HTTP deadline is `time_budget_s * 1000 + 15000`, matching the v2 contract.
No request is automatically retried. Timeout, network, malformed JSON/schema, contract
correlation, and upstream HTTP errors use typed `F5V2ClientError` subclasses/codes. Error
messages do not echo payloads or optimizer response content.

## Verification

Unit/contract responses use checked-in successful response fixtures captured from the real
TV1 service at `2197e02`; the client test rewrites only request-correlated echo values. The
tests mutate one result field at a time for assignment cost, probability-weighted cost, plan
totals, trip fixed cost, reference cost and mode bounds. Separate exact-arithmetic cases cover
fractions, zero and integers above JavaScript's safe integer range. The opt-in real HTTP test
is enabled with `F5_V2_OPTIMIZER_INTEGRATION_TEST=1` and targets a loopback TV1 service. It
checks all three modes against the contract's BASE results:

| Mode       |            Parameters |  Cost (VND) | CO2e (kg) |
| ---------- | --------------------: | ----------: | --------: |
| `cheapest` |                  `{}` | `151915200` |    `3360` |
| `balanced` | `epsilon_kgco2e=3024` | `152556800` |    `3000` |
| `green`    |    `delta_vnd=500000` | `152236000` |    `3180` |

These are research fixture results, not operational estimates. Test execution status is
recorded in the implementation report and project memory; skipped opt-in tests are not
counted as real HTTP passes. The stricter mathematical validator accepted all three genuine
responses in the final loopback run (3/3 PASS). This is local verification, not a CI result.

## Explicit non-goals and remaining dependencies

- No F5 v1 adapter changes and no public `POST /api/v1/plans`.
- No optimizer algorithm or Python source changes.
- No Planning persistence, request fingerprint changes, or operational tariff mapping.
- No admission of pending TV2 data, time models, Monte Carlo, or unverified sources.
- No rule for choosing balanced/green, no organization-wide epsilon/delta policy.
- No claim that F5 v2 is AUGMECON or production-ready.

F5B operational planning remains blocked on TV2 operational data/provenance readiness,
team-approved objective parameter policy, and a separately reviewed Backend planning
workflow/persistence integration.
