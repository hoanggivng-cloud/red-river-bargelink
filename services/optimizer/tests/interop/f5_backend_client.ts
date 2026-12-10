/**
 * TV1-06E interop client: drives the REAL Backend `F5HttpAdapter` (apps/backend,
 * unmodified) against a running Python optimizer and prints ONE JSON line.
 *
 * Only the HTTP transport is supplied here (Node fetch, loopback, no mTLS), which
 * is the adapter's own injection point (F5_HTTP_TRANSPORT). Everything else —
 * request building, JCS hash, error-envelope validation, 429 retry policy — is the
 * Backend's code.
 *
 *   tsx f5_backend_client.ts <base-url> <scenario>
 *   scenario: base | nonbase | provenance
 *     base        the pinned approved BASE CONTROL input (the only solvable input)
 *     nonbase     same input with emission_cap_kgco2e = 0: a different digest, which the
 *                 pinned research service must refuse (422 UNSUPPORTED_F5_FEATURE);
 *                 it is NOT an INFEASIBLE result (contract decision D2 is pending)
 *     provenance  Backend-side decision_id replaced by one the service does not allow
 *
 * Repo-relative only (no scratchpad, no other worktree). Run from apps/backend so
 * its tsconfig and node_modules apply; see ./README.md.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { F5HttpAdapter } from '../../../../apps/backend/src/integrations/f5-http.adapter';

const ROOT = resolve(__dirname, '../../../..');
const RUN = resolve(
  ROOT,
  'data/research/research-dataset-v1-2026-11-24/runs/base-control-approved-v1-2026-11-24',
);
const readJson = (name: string): any =>
  JSON.parse(readFileSync(resolve(RUN, name), 'utf8'));

const [baseUrl, scenario = 'base'] = process.argv.slice(2);
if (!baseUrl) throw new Error('usage: f5_backend_client.ts <base-url> <scenario>');

const wrapper = readJson('tv1_input.approved.json');
const decision = readJson('decision.json');
const sourceLock = readJson('source_lock.json');
const validation = readJson('validation.json');
const ctx: any = {
  usage: 'research',
  inputSource: 'planning-request',
  researchApproval: {
    status: decision.status,
    scenarioId: decision.scenario_id,
    decisionId: decision.decision_id,
  },
  sourceLineage: {
    sourceLock: Object.fromEntries(
      Object.entries(sourceLock).map(([p, r]: any) => [p, r.sha256]),
    ),
    sourceBindings: wrapper.source_bindings,
    scenarioBindings: wrapper.sidecar.scenario_bindings,
  },
  prechecks: {
    roadTimes: wrapper.external_checks.road_times,
    shipmentGross: wrapper.external_checks.shipment_gross,
    tripWeightBudgets: wrapper.external_checks.trip_weight_budgets,
    icdLoadingChecks: validation.icd_loading_checks.map((c: any) => ({
      shipment: c.shipment,
      trip: c.trip,
      status: c.status,
      basis: c.basis,
    })),
  },
};
const uuid = (i: number) =>
  `10000000-0000-4000-8000-${i.toString().padStart(12, '0')}`;
const input = wrapper.f5_input;
const solveInput: any = {
  request_id: '11111111-1111-4111-8111-111111111111',
  plan_id: '22222222-2222-4222-8222-222222222222',
  idempotency_key: `interop-${scenario}-1`,
  objective_mode: 'cheapest',
  provenance: {
    data_status: 'synthetic',
    approval_status: 'APPROVED_RESEARCH_ONLY',
    scenario_id: input.scenario_id,
    decision_id: decision.decision_id,
    input_snapshot_sha256: 'a'.repeat(64),
    source_lock_sha256: 'b'.repeat(64),
    precheck_evidence_sha256: 'c'.repeat(64),
  },
  f5_input: structuredClone(input),
  boundary_context: ctx,
  uuid_bindings: {
    shipments: Object.fromEntries(
      input.model.shipments.map((s: any, i: number) => [s.id, uuid(i + 1)]),
    ),
    trips: Object.fromEntries(
      input.model.trips.map((t: any, i: number) => [t.id, uuid(i + 101)]),
    ),
  },
};
if (scenario === 'nonbase') solveInput.f5_input.model.emission_cap_kgco2e = 0;
if (scenario === 'provenance') solveInput.provenance.decision_id = 'INTEROP_NOT_ALLOWED';

const attempts: Array<{ status: number; request_id: string; retry_after: string | null }> = [];
const transport = {
  post: async (req: any) => {
    const r = await fetch(req.url.href, {
      method: 'POST',
      headers: req.headers,
      body: req.body,
      signal: AbortSignal.timeout(req.timeoutMs),
    });
    const text = await r.text();
    attempts.push({
      status: r.status,
      request_id: JSON.parse(req.body).request_id,
      retry_after: r.headers.get('retry-after'),
    });
    return {
      statusCode: r.status,
      headers: Object.fromEntries(r.headers.entries()),
      body: text,
    };
  },
};
const configLookup: Record<string, unknown> = {
  OPTIMIZER_URL: baseUrl,
  OPTIMIZER_ALLOW_INSECURE_LOOPBACK: true,
};
const config: any = { get: (k: string, d?: unknown) => configLookup[k] ?? d };

(async () => {
  const adapter = new F5HttpAdapter(config, transport as any);
  const result: any = await adapter.solve(solveInput);
  console.log(
    JSON.stringify({
      scenario,
      outcome: 'RESULT',
      solveStatus: result.solveStatus,
      planStatus: result.planStatus,
      assignments: result.assignments.length,
      expectedAssignments: input.model.shipments.length,
      metrics: result.metrics,
      echo: {
        requestId: result.requestId === solveInput.request_id,
        planId: result.planId === solveInput.plan_id,
        idempotencyKey: result.idempotencyKey === solveInput.idempotency_key,
      },
      inputSha256: result.inputSha256,
      attempts,
    }),
  );
})().catch((e) => {
  console.log(
    JSON.stringify({
      scenario,
      outcome: 'REJECTED',
      error: e.constructor.name,
      message: e.message,
      attempts,
    }),
  );
});
