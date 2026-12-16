import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';
import type { ConfigService } from '@nestjs/config';
import canonicalize from 'canonicalize';
import {
  F5HttpAdapter,
  F5HttpNonRetryableError,
  F5HttpTimeoutError,
  F5InvalidResponseError,
  F5NetworkUnavailableError,
  F5RequestValidationError,
  F5RetryableNotAcceptedError,
  type F5HttpRequest,
  type F5HttpTransport,
  type F5SolveInput,
  type F5TransportRequest,
  type F5TransportResponse,
} from './f5-http.adapter';
import type { F5BoundaryContext } from '../plans/f5-input-boundary';
import type { F5InputV1 } from '../plans/f5-input-mapper';

const runDirectory = resolve(
  __dirname,
  '../../../../data/research/research-dataset-v1-2026-11-24/runs/base-control-approved-v1-2026-11-24',
);
const readJson = <T>(file: string): T =>
  JSON.parse(readFileSync(resolve(runDirectory, file), 'utf8')) as T;
const wrapper = readJson<{
  f5_input: F5InputV1;
  source_bindings: Array<Record<string, unknown>>;
  sidecar: {
    scenario_bindings: NonNullable<
      F5BoundaryContext['sourceLineage']
    >['scenarioBindings'];
  };
  external_checks: {
    road_times: NonNullable<F5BoundaryContext['prechecks']>['roadTimes'];
    shipment_gross: NonNullable<
      F5BoundaryContext['prechecks']
    >['shipmentGross'];
    trip_weight_budgets: NonNullable<
      F5BoundaryContext['prechecks']
    >['tripWeightBudgets'];
  };
}>('tv1_input.approved.json');
const decision = readJson<{
  status: 'APPROVED_RESEARCH_ONLY';
  scenario_id: string;
  decision_id: string;
}>('decision.json');
const sourceLock =
  readJson<Record<string, { sha256: string }>>('source_lock.json');
const validation = readJson<{
  icd_loading_checks: Array<{
    shipment: string;
    trip: string;
    status: string;
    basis: string;
  }>;
}>('validation.json');

function fixtureContext(): F5BoundaryContext {
  return {
    usage: 'research',
    inputSource: 'planning-request',
    researchApproval: {
      status: decision.status,
      scenarioId: decision.scenario_id,
      decisionId: decision.decision_id,
    },
    sourceLineage: {
      sourceLock: Object.fromEntries(
        Object.entries(sourceLock).map(([path, record]) => [
          path,
          record.sha256,
        ]),
      ),
      sourceBindings: wrapper.source_bindings,
      scenarioBindings: wrapper.sidecar.scenario_bindings,
    },
    prechecks: {
      roadTimes: wrapper.external_checks.road_times,
      shipmentGross: wrapper.external_checks.shipment_gross,
      tripWeightBudgets: wrapper.external_checks.trip_weight_budgets,
      icdLoadingChecks: validation.icd_loading_checks.map((check) => ({
        shipment: check.shipment,
        trip: check.trip,
        status: check.status,
        basis: check.basis,
      })),
    },
  };
}

const uuid = (index: number) =>
  `10000000-0000-4000-8000-${index.toString().padStart(12, '0')}`;

function fixtureInput(): F5SolveInput {
  const input = wrapper.f5_input;
  const context = fixtureContext();
  return {
    request_id: '11111111-1111-4111-8111-111111111111',
    plan_id: '22222222-2222-4222-8222-222222222222',
    idempotency_key: 'mock-fixture-plan-attempt-1',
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
    boundary_context: context,
    uuid_bindings: {
      shipments: Object.fromEntries(
        input.model.shipments.map((shipment, index) => [
          shipment.id,
          uuid(index + 1),
        ]),
      ),
      trips: Object.fromEntries(
        input.model.trips.map((trip, index) => [trip.id, uuid(index + 101)]),
      ),
    },
  };
}

function mockSuccess(request: F5HttpRequest): F5TransportResponse {
  const selectedTrip = request.f5_input.model.trips[0];
  const assignments = request.f5_input.model.shipments.map((shipment) => {
    const pair = request.f5_input.model.pairs.find(
      (candidate) =>
        candidate.shipment === shipment.id &&
        candidate.trip === selectedTrip.id,
    )!;
    const count = BigInt(shipment.n20 + shipment.n40);
    const numerator =
      count *
      (BigInt(pair.multimodal_vnd_per_container) * 10000n +
        BigInt(shipment.penalty_vnd_per_container) * BigInt(pair.p_bps));
    const denominator = 10000n;
    const divisor = (left: bigint, right: bigint): bigint => {
      while (right !== 0n) [left, right] = [right, left % right];
      return left;
    };
    const common = divisor(numerator, denominator);
    const reducedNumerator = numerator / common;
    const reducedDenominator = denominator / common;
    return {
      shipment_id: shipment.id,
      option: 'MULTIMODAL',
      trip_id: selectedTrip.id,
      assignment_cost_vnd:
        reducedDenominator === 1n
          ? reducedNumerator.toString()
          : `${reducedNumerator}/${reducedDenominator}`,
      co2e_kg: String(pair.kgco2e),
      miss_probability: (pair.p_bps / 10000).toFixed(4),
    };
  });
  const add = (
    left: { n: bigint; d: bigint },
    right: { n: bigint; d: bigint },
  ) => {
    const numerator = left.n * right.d + right.n * left.d;
    const denominator = left.d * right.d;
    let a = numerator;
    let b = denominator;
    while (b !== 0n) [a, b] = [b, a % b];
    return { n: numerator / a, d: denominator / a };
  };
  const totalCostExact = assignments.reduce(
    (sum, assignment) => {
      const [n, d = '1'] = assignment.assignment_cost_vnd.split('/');
      return add(sum, { n: BigInt(n), d: BigInt(d) });
    },
    { n: 0n, d: 1n },
  );
  const tripFixed = request.f5_input.trip_costs
    .find((row) => row.trip === selectedTrip.id)!
    .components.reduce(
      (sum, component) => sum + BigInt(component.amount_vnd),
      0n,
    );
  const totalCost = add(totalCostExact, { n: tripFixed, d: 1n });
  const totalCo2 = assignments.reduce(
    (sum, assignment) => sum + BigInt(assignment.co2e_kg),
    0n,
  );
  // This is a controlled test fixture, not an output from the Python solver.
  return {
    statusCode: 200,
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      contract_version: request.contract_version,
      input_schema_version: request.input_schema_version,
      request_id: request.request_id,
      plan_id: request.plan_id,
      idempotency_key: request.idempotency_key,
      input_sha256: request.input_sha256,
      solver_version: 'mock-fixture-only',
      solve_status: 'OPTIMAL',
      termination_reason: 'OPTIMALITY_PROVEN',
      assignments,
      metrics: {
        total_cost_vnd:
          totalCost.d === 1n
            ? totalCost.n.toString()
            : `${totalCost.n}/${totalCost.d}`,
        total_co2e_kg: totalCo2.toString(),
      },
      opened_trip_costs: [
        { trip_id: selectedTrip.id, cost_vnd: tripFixed.toString() },
      ],
      diagnostics: [],
    }),
  };
}

class ControlledTransport implements F5HttpTransport {
  calls: F5TransportRequest[] = [];
  replies: Array<
    | F5TransportResponse
    | Error
    | ((
        request: F5TransportRequest,
      ) => F5TransportResponse | Promise<F5TransportResponse>)
  > = [];

  post(request: F5TransportRequest): Promise<F5TransportResponse> {
    this.calls.push(request);
    const reply = this.replies.shift();
    if (reply instanceof Error) return Promise.reject(reply);
    if (typeof reply === 'function') return Promise.resolve(reply(request));
    if (!reply)
      return Promise.resolve(
        mockSuccess(JSON.parse(request.body) as F5HttpRequest),
      );
    return Promise.resolve(reply);
  }
}

function createAdapter(transport: ControlledTransport): F5HttpAdapter {
  const config = {
    get: (key: string, fallback?: unknown) =>
      ({
        OPTIMIZER_URL: 'http://localhost:8001',
        OPTIMIZER_ALLOW_INSECURE_LOOPBACK: true,
      })[key] ?? fallback,
  } as unknown as ConfigService;
  return new F5HttpAdapter(config, transport);
}

function makeError(
  request: F5HttpRequest,
  retryable: boolean,
): F5TransportResponse {
  return {
    statusCode: 503,
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      contract_version: request.contract_version,
      request_id: request.request_id,
      plan_id: request.plan_id,
      idempotency_key: request.idempotency_key,
      input_schema_version: request.input_schema_version,
      input_sha256: request.input_sha256,
      error: {
        code: 'OPTIMIZER_UNAVAILABLE',
        message: 'Mock fixture only.',
        retryable,
        details: [],
      },
    }),
  };
}

describe('F5 HTTP adapter v1', () => {
  it.each([
    [404, JSON.stringify({ detail: 'Not Found' })],
    [422, JSON.stringify({ detail: [{ msg: 'Field required' }] })],
    [500, 'Internal Server Error'],
    [200, JSON.stringify({ status: 'ok' })],
  ])(
    'rejects a framework/default response (HTTP %s) without retry or fabricated results',
    async (statusCode, body) => {
      // Protocol fixtures only; these are not observed Python solve responses.
      const input = fixtureInput();
      const before = structuredClone(input);
      const transport = new ControlledTransport();
      transport.replies.push({ statusCode, headers: {}, body });

      await expect(
        createAdapter(transport).solve(input),
      ).rejects.toBeInstanceOf(F5InvalidResponseError);
      expect(transport.calls).toHaveLength(1);
      expect(input).toEqual(before);
    },
  );

  it('sends the strict envelope and pinned f5-offline.1 input with a verified JCS digest', async () => {
    const input = fixtureInput();
    const transport = new ControlledTransport();
    const result = await createAdapter(transport).solve(input);
    const sent = JSON.parse(transport.calls[0].body) as F5HttpRequest;
    const canonical = canonicalize(input.f5_input)!;
    expect(sent).toMatchObject({
      contract_version: 'planning-optimizer-http.v1',
      input_schema_version: 'f5-offline.1',
      request_id: input.request_id,
      plan_id: input.plan_id,
      objective_mode: 'cheapest',
      time_budget_s: 45,
      f5_input: input.f5_input,
    });
    expect(sent.input_sha256).toBe(
      createHash('sha256').update(canonical).digest('hex'),
    );
    // Pinned BASE interoperability vector: JCS payload hash, not raw file hash.
    expect(sent.input_sha256).toBe(
      '090ff43bc98f7feb8903035f46f37ed62e48d37d41c53414bb1350c25721c036',
    );
    expect(result.planStatus).toBe('succeeded');
    expect(result.assignments).toHaveLength(
      input.f5_input.model.shipments.length,
    );
    expect(transport.calls[0].url.pathname).toBe('/internal/v1/f5/solve');
  });

  it('produces deterministic canonical input hash and does not mutate caller input', async () => {
    const input = fixtureInput();
    const before = structuredClone(input);
    const first = new ControlledTransport();
    const second = new ControlledTransport();
    await createAdapter(first).solve(input);
    await createAdapter(second).solve(input);
    expect(
      (JSON.parse(first.calls[0].body) as F5HttpRequest).input_sha256,
    ).toBe((JSON.parse(second.calls[0].body) as F5HttpRequest).input_sha256);
    expect(input).toEqual(before);
  });

  it('rejects mismatched research provenance and invalid numeric bounds before transport', async () => {
    const transport = new ControlledTransport();
    const adapter = createAdapter(transport);
    const wrongScenario = fixtureInput();
    wrongScenario.provenance.scenario_id = 'OTHER_SCENARIO';
    await expect(adapter.solve(wrongScenario)).rejects.toBeInstanceOf(
      F5RequestValidationError,
    );
    const badSeed = fixtureInput();
    badSeed.f5_input.seed = 2_147_483_648;
    await expect(adapter.solve(badSeed)).rejects.toBeInstanceOf(
      F5RequestValidationError,
    );
    const badBudget = fixtureInput();
    badBudget.time_budget_s = 61;
    await expect(adapter.solve(badBudget)).rejects.toBeInstanceOf(
      F5RequestValidationError,
    );
    const extraField = Object.assign(fixtureInput(), { undocumented: true });
    await expect(adapter.solve(extraField)).rejects.toBeInstanceOf(
      F5RequestValidationError,
    );
    const missingCost = fixtureInput();
    missingCost.f5_input.road_costs = [];
    await expect(adapter.solve(missingCost)).rejects.toBeInstanceOf(
      F5RequestValidationError,
    );
    const missingPair = fixtureInput();
    missingPair.f5_input.model.pairs.pop();
    await expect(adapter.solve(missingPair)).rejects.toBeInstanceOf(
      F5RequestValidationError,
    );
    const mixedSize = fixtureInput();
    mixedSize.f5_input.model.shipments[0].n40 = 1;
    await expect(adapter.solve(mixedSize)).rejects.toBeInstanceOf(
      F5RequestValidationError,
    );
    const unsupportedObjective = fixtureInput();
    (unsupportedObjective as { objective_mode: string }).objective_mode =
      'green';
    await expect(adapter.solve(unsupportedObjective)).rejects.toBeInstanceOf(
      F5RequestValidationError,
    );
    expect(transport.calls).toHaveLength(0);
  });

  it('rejects response correlation, unsupported versions, missing fields and invalid assignments', async () => {
    const adapterFor = (edit: (body: JsonRecord) => void) => {
      const transport = new ControlledTransport();
      const input = fixtureInput();
      const request = JSON.parse(JSON.stringify(input)) as F5SolveInput;
      const responseRequest: F5HttpRequest = {
        contract_version: 'planning-optimizer-http.v1',
        input_schema_version: 'f5-offline.1',
        request_id: input.request_id,
        plan_id: input.plan_id,
        idempotency_key: input.idempotency_key,
        input_sha256: createHash('sha256')
          .update(canonicalize(input.f5_input)!)
          .digest('hex'),
        objective_mode: 'cheapest',
        time_budget_s: 45,
        provenance: input.provenance,
        f5_input: input.f5_input,
      };
      const response = JSON.parse(
        mockSuccess(responseRequest).body,
      ) as JsonRecord;
      edit(response);
      transport.replies.push({
        statusCode: 200,
        headers: {},
        body: JSON.stringify(response),
      });
      return { adapter: createAdapter(transport), transport, request };
    };
    const mismatch = adapterFor((body) => {
      body.request_id = '33333333-3333-4333-8333-333333333333';
    });
    await expect(
      mismatch.adapter.solve(mismatch.request),
    ).rejects.toBeInstanceOf(F5InvalidResponseError);
    const version = adapterFor((body) => {
      body.contract_version = 'planning-optimizer-http.v2';
    });
    await expect(version.adapter.solve(version.request)).rejects.toThrow(
      'Unsupported response contract_version',
    );
    const missing = adapterFor((body) => {
      delete body.metrics;
    });
    await expect(missing.adapter.solve(missing.request)).rejects.toBeInstanceOf(
      F5InvalidResponseError,
    );
    const invalid = adapterFor((body) => {
      const assignments = body.assignments as JsonRecord[];
      assignments[0].shipment_id = 'UNKNOWN_SHIPMENT';
    });
    await expect(invalid.adapter.solve(invalid.request)).rejects.toBeInstanceOf(
      F5InvalidResponseError,
    );
    const invalidStatus = adapterFor((body) => {
      body.solve_status = 'INFEASIBLE';
    });
    await expect(
      invalidStatus.adapter.solve(invalidStatus.request),
    ).rejects.toBeInstanceOf(F5InvalidResponseError);
    const extraField = adapterFor((body) => {
      body.unexpected = true;
    });
    await expect(
      extraField.adapter.solve(extraField.request),
    ).rejects.toBeInstanceOf(F5InvalidResponseError);
  });

  it('rejects duplicate and incomplete whole-shipment assignments and precision mismatches', async () => {
    const responseWith = (edit: (body: JsonRecord) => void) => {
      const transport = new ControlledTransport();
      const input = fixtureInput();
      const request: F5HttpRequest = {
        contract_version: 'planning-optimizer-http.v1',
        input_schema_version: 'f5-offline.1',
        request_id: input.request_id,
        plan_id: input.plan_id,
        idempotency_key: input.idempotency_key,
        input_sha256: createHash('sha256')
          .update(canonicalize(input.f5_input)!)
          .digest('hex'),
        objective_mode: 'cheapest',
        time_budget_s: 45,
        provenance: input.provenance,
        f5_input: input.f5_input,
      };
      const body = JSON.parse(mockSuccess(request).body) as JsonRecord;
      edit(body);
      transport.replies.push({
        statusCode: 200,
        headers: {},
        body: JSON.stringify(body),
      });
      return { adapter: createAdapter(transport), input };
    };
    const duplicate = responseWith((body) => {
      const rows = body.assignments as unknown[];
      rows.push(structuredClone(rows[0]));
    });
    await expect(
      duplicate.adapter.solve(duplicate.input),
    ).rejects.toBeInstanceOf(F5InvalidResponseError);
    const incomplete = responseWith((body) => {
      (body.assignments as unknown[]).pop();
    });
    await expect(
      incomplete.adapter.solve(incomplete.input),
    ).rejects.toBeInstanceOf(F5InvalidResponseError);
    const precision = responseWith((body) => {
      const metrics = body.metrics as JsonRecord;
      metrics.total_cost_vnd = '1.0000000000000000001';
    });
    await expect(
      precision.adapter.solve(precision.input),
    ).rejects.toBeInstanceOf(F5InvalidResponseError);
  });

  it('retries once only after confirmed not-accepted and uses a new request id', async () => {
    const input = fixtureInput();
    const transport = new ControlledTransport();
    const initial: F5HttpRequest = {
      contract_version: 'planning-optimizer-http.v1',
      input_schema_version: 'f5-offline.1',
      request_id: input.request_id,
      plan_id: input.plan_id,
      idempotency_key: input.idempotency_key,
      input_sha256: createHash('sha256')
        .update(canonicalize(input.f5_input)!)
        .digest('hex'),
      objective_mode: 'cheapest',
      time_budget_s: 45,
      provenance: input.provenance,
      f5_input: input.f5_input,
    };
    transport.replies.push(makeError(initial, true));
    const result = await createAdapter(transport).solve(input);
    const firstRequest = JSON.parse(transport.calls[0].body) as F5HttpRequest;
    const secondRequest = JSON.parse(transport.calls[1].body) as F5HttpRequest;
    expect(transport.calls).toHaveLength(2);
    expect(secondRequest.request_id).not.toBe(firstRequest.request_id);
    expect(secondRequest.idempotency_key).toBe(firstRequest.idempotency_key);
    expect(secondRequest.input_sha256).toBe(firstRequest.input_sha256);
    expect(secondRequest.f5_input).toEqual(firstRequest.f5_input);
    expect(result.requestId).toBe(secondRequest.request_id);
    expect(transport.calls[1].timeoutMs).toBeLessThanOrEqual(
      transport.calls[0].timeoutMs,
    );
  });

  it('does not retry unconfirmed 429/503, timeout, reset, malformed errors, or 504', async () => {
    const input = fixtureInput();
    const initial: F5HttpRequest = {
      contract_version: 'planning-optimizer-http.v1',
      input_schema_version: 'f5-offline.1',
      request_id: input.request_id,
      plan_id: input.plan_id,
      idempotency_key: input.idempotency_key,
      input_sha256: createHash('sha256')
        .update(canonicalize(input.f5_input)!)
        .digest('hex'),
      objective_mode: 'cheapest',
      time_budget_s: 45,
      provenance: input.provenance,
      f5_input: input.f5_input,
    };
    for (const statusCode of [429, 503]) {
      const unconfirmed = new ControlledTransport();
      const error = makeError(initial, false);
      const body = JSON.parse(error.body) as JsonRecord;
      (body.error as JsonRecord).code =
        statusCode === 429 ? 'OPTIMIZER_BUSY' : 'OPTIMIZER_UNAVAILABLE';
      unconfirmed.replies.push({
        ...error,
        statusCode,
        body: JSON.stringify(body),
      });
      await expect(
        createAdapter(unconfirmed).solve(input),
      ).rejects.toBeInstanceOf(F5HttpNonRetryableError);
      expect(unconfirmed.calls).toHaveLength(1);
    }
    for (const error of [
      new F5HttpTimeoutError('timeout'),
      new F5NetworkUnavailableError('reset'),
    ]) {
      const transport = new ControlledTransport();
      transport.replies.push(error);
      await expect(
        createAdapter(transport).solve(input),
      ).rejects.toBeInstanceOf(error.constructor);
      expect(transport.calls).toHaveLength(1);
    }
    const malformed = new ControlledTransport();
    malformed.replies.push({ statusCode: 503, headers: {}, body: 'not-json' });
    await expect(createAdapter(malformed).solve(input)).rejects.toBeInstanceOf(
      F5InvalidResponseError,
    );
    expect(malformed.calls).toHaveLength(1);
    const ambiguous504 = new ControlledTransport();
    const gatewayTimeout = makeError(initial, true);
    const gatewayBody = JSON.parse(gatewayTimeout.body) as JsonRecord;
    (gatewayBody.error as JsonRecord).code = 'OPTIMIZER_DEADLINE_EXCEEDED';
    ambiguous504.replies.push({
      ...gatewayTimeout,
      statusCode: 504,
      body: JSON.stringify(gatewayBody),
    });
    await expect(
      createAdapter(ambiguous504).solve(input),
    ).rejects.toBeInstanceOf(F5HttpNonRetryableError);
    expect(ambiguous504.calls).toHaveLength(1);
  });

  it('maps non-retryable HTTP failures to a typed error without retry', async () => {
    const input = fixtureInput();
    const transport = new ControlledTransport();
    const request: F5HttpRequest = {
      contract_version: 'planning-optimizer-http.v1',
      input_schema_version: 'f5-offline.1',
      request_id: input.request_id,
      plan_id: input.plan_id,
      idempotency_key: input.idempotency_key,
      input_sha256: createHash('sha256')
        .update(canonicalize(input.f5_input)!)
        .digest('hex'),
      objective_mode: 'cheapest',
      time_budget_s: 45,
      provenance: input.provenance,
      f5_input: input.f5_input,
    };
    const error = makeError(request, false);
    const body = JSON.parse(error.body) as JsonRecord;
    (body.error as JsonRecord).code = 'SOLVER_INTERNAL_ERROR';
    transport.replies.push({
      ...error,
      statusCode: 500,
      body: JSON.stringify(body),
    });
    await expect(createAdapter(transport).solve(input)).rejects.toBeInstanceOf(
      F5HttpNonRetryableError,
    );
    expect(transport.calls).toHaveLength(1);
  });

  it('retries a 429 only once after explicit not-accepted confirmation', async () => {
    const input = fixtureInput();
    const transport = new ControlledTransport();
    const request: F5HttpRequest = {
      contract_version: 'planning-optimizer-http.v1',
      input_schema_version: 'f5-offline.1',
      request_id: input.request_id,
      plan_id: input.plan_id,
      idempotency_key: input.idempotency_key,
      input_sha256: createHash('sha256')
        .update(canonicalize(input.f5_input)!)
        .digest('hex'),
      objective_mode: 'cheapest',
      time_budget_s: 45,
      provenance: input.provenance,
      f5_input: input.f5_input,
    };
    const busy = makeError(request, true);
    const body = JSON.parse(busy.body) as JsonRecord;
    (body.error as JsonRecord).code = 'OPTIMIZER_BUSY';
    transport.replies.push({
      ...busy,
      statusCode: 429,
      body: JSON.stringify(body),
    });
    const result = await createAdapter(transport).solve(input);
    expect(transport.calls).toHaveLength(2);
    expect(result.planStatus).toBe('succeeded');
  });

  it('stops after the single permitted retry even if the retry is also not accepted', async () => {
    const input = fixtureInput();
    const transport = new ControlledTransport();
    const firstRequest: F5HttpRequest = {
      contract_version: 'planning-optimizer-http.v1',
      input_schema_version: 'f5-offline.1',
      request_id: input.request_id,
      plan_id: input.plan_id,
      idempotency_key: input.idempotency_key,
      input_sha256: createHash('sha256')
        .update(canonicalize(input.f5_input)!)
        .digest('hex'),
      objective_mode: 'cheapest',
      time_budget_s: 45,
      provenance: input.provenance,
      f5_input: input.f5_input,
    };
    transport.replies.push(makeError(firstRequest, true));
    transport.replies.push((request) => {
      const transmitted = JSON.parse(request.body) as F5HttpRequest;
      const busy = makeError(transmitted, true);
      const body = JSON.parse(busy.body) as JsonRecord;
      (body.error as JsonRecord).code = 'OPTIMIZER_BUSY';
      return { ...busy, statusCode: 429, body: JSON.stringify(body) };
    });
    await expect(createAdapter(transport).solve(input)).rejects.toBeInstanceOf(
      F5RetryableNotAcceptedError,
    );
    expect(transport.calls).toHaveLength(2);
  });

  it('uses one absolute HTTP deadline and passes only remaining time to the retry', async () => {
    const input = fixtureInput();
    input.time_budget_s = 1;
    const transport = new ControlledTransport();
    const first: F5HttpRequest = {
      contract_version: 'planning-optimizer-http.v1',
      input_schema_version: 'f5-offline.1',
      request_id: input.request_id,
      plan_id: input.plan_id,
      idempotency_key: input.idempotency_key,
      input_sha256: createHash('sha256')
        .update(canonicalize(input.f5_input)!)
        .digest('hex'),
      objective_mode: 'cheapest',
      time_budget_s: 1,
      provenance: input.provenance,
      f5_input: input.f5_input,
    };
    transport.replies.push(async () => {
      await new Promise((resolve) => setTimeout(resolve, 100));
      return makeError(first, true);
    });
    await createAdapter(transport).solve(input);
    expect(transport.calls).toHaveLength(2);
    expect(transport.calls[0].timeoutMs).toBeLessThanOrEqual(16_000);
    expect(transport.calls[1].timeoutMs).toBeLessThan(
      transport.calls[0].timeoutMs - 50,
    );
  });
});

type JsonRecord = Record<string, unknown>;
