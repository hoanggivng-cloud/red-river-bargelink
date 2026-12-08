'use strict';
/**
 * TV1-10 interop client for HTTP v2 (planning-optimizer-http.v2).
 *
 * The Backend has no v2 adapter yet (contract section 14, B1/B10), so this is NOT the
 * Backend adapter. It builds the v2 request the way the Backend will: RFC 8785 via the
 * Backend's own `canonicalize` dependency and SHA-256 via `node:crypto`, exactly as
 * apps/backend/src/integrations/f5-http.adapter.ts does for `input_sha256`. A client
 * written in another language and another JCS library must be accepted by the Python
 * service, and must compute the same digests. Nothing in apps/backend is modified.
 *
 *   node f5_v2_client.cjs <base-url|-> <scenario> [mode] [param]
 *
 *   scenario  fixed   print the hashes of the fixed request (no network)
 *             solve   build, POST, print status + request + response
 *             retry   POST the same request twice with different request_id
 *             tamper  POST a request whose time_budget_s was changed after hashing
 *   mode      cheapest | balanced | green        param  epsilon_kgco2e / delta_vnd
 *
 * Prints ONE JSON line. Repo-relative paths only.
 */
const { createRequire } = require('node:module');
const { createHash, randomUUID } = require('node:crypto');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');

const ROOT = resolve(__dirname, '../../../..');
const backendRequire = createRequire(resolve(ROOT, 'apps/backend/package.json'));
const loaded = backendRequire('canonicalize');
const canonicalize = loaded.default || loaded;
const RUN = resolve(
  ROOT,
  'data/research/research-dataset-v1-2026-11-24/runs/base-control-approved-v1-2026-11-24',
);
const f5Input = JSON.parse(readFileSync(resolve(RUN, 'f5_input.json'), 'utf8'));

const sha256 = (value) => {
  const canonical = canonicalize(value);
  if (typeof canonical !== 'string') throw new Error('value is not canonicalizable');
  return createHash('sha256').update(canonical, 'utf8').digest('hex');
};

const provenance = () => ({
  data_status: 'synthetic',
  approval_status: 'APPROVED_RESEARCH_ONLY',
  scenario_id: 'TV1_BASE_CONTROL_APPROVED_20261124',
  decision_id: 'USER_TV1_TV2_BASE_RESEARCH_SIGNOFF_20261124',
  input_snapshot_sha256: 'a'.repeat(64),
  source_lock_sha256: 'b'.repeat(64),
  precheck_evidence_sha256: 'c'.repeat(64),
});

/** Section 3.1 order: input_sha256, then request_sha256 over the body without
 * request_id / request_sha256, then add both. */
function buildRequest({ mode, params, requestId, planId, key, budget }) {
  const body = {
    contract_version: 'planning-optimizer-http.v2',
    input_schema_version: 'f5-offline.1',
    plan_id: planId,
    idempotency_key: key,
    input_sha256: sha256(f5Input),
    optimization_mode: mode,
    objective_params: params,
    risk_source: 'precomputed',
    risk: null,
    time_budget_s: budget,
    provenance: provenance(),
    f5_input: f5Input,
  };
  return { ...body, request_id: requestId, request_sha256: sha256(body) };
}

const [baseUrl, scenario, mode = 'cheapest', param] = process.argv.slice(2);
const paramsFor = (m, p) => {
  if (m === 'balanced') return { epsilon_kgco2e: Number(p) };
  if (m === 'green') return { delta_vnd: Number(p) };
  return {};
};
const post = async (body) => {
  const response = await fetch(`${baseUrl}/internal/v2/f5/solve`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify(body),
  });
  return { status: response.status, body: await response.json() };
};

async function main() {
  if (scenario === 'fixed') {
    const request = buildRequest({
      mode: 'green',
      params: { delta_vnd: 500000 },
      requestId: '11111111-1111-4111-8111-111111111111',
      planId: '22222222-2222-4222-8222-222222222222',
      key: 'plan-22222222-attempt-1',
      budget: 45,
    });
    return { input_sha256: request.input_sha256, request_sha256: request.request_sha256 };
  }
  const make = (requestId) =>
    buildRequest({
      mode,
      params: paramsFor(mode, param),
      requestId,
      planId: randomUUID(),
      key: `interop-${randomUUID()}`,
      budget: 45,
    });
  if (scenario === 'solve') {
    const request = make(randomUUID());
    const { status, body } = await post(request);
    return { status, request_sha256: request.request_sha256, input_sha256: request.input_sha256, response: body };
  }
  if (scenario === 'retry') {
    const first = make(randomUUID());
    const retry = { ...first, request_id: randomUUID() };
    const [one, two] = [await post(first), await post(retry)];
    return {
      sent_request_sha256: [first.request_sha256, retry.request_sha256],
      statuses: [one.status, two.status],
      echoed_request_sha256: [one.body.request_sha256, two.body.request_sha256],
      echoed_request_id: [one.body.request_id, two.body.request_id],
      sent_request_id: [first.request_id, retry.request_id],
    };
  }
  if (scenario === 'tamper') {
    const request = make(randomUUID());
    const { status, body } = await post({ ...request, time_budget_s: 44 });
    return { status, response: body };
  }
  throw new Error(`unknown scenario ${scenario}`);
}

main()
  .then((result) => console.log(JSON.stringify(result)))
  .catch((error) => {
    console.error(String(error && error.stack ? error.stack : error));
    process.exit(1);
  });
