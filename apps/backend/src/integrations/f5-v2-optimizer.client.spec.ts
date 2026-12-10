import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';
import canonicalize from 'canonicalize';
import {
  addF5V2ExactVndAmounts,
  createF5V2Request,
  F5V2InvalidResponseError,
  F5V2OptimizerClient,
  F5V2RequestValidationError,
  type F5V2Mode,
  type F5V2Request,
  type F5V2SolveInput,
} from './f5-v2-optimizer.client';
import type {
  F5HttpTransport,
  F5TransportRequest,
  F5TransportResponse,
} from './f5-http.adapter';

const runDirectory = resolve(
  __dirname,
  '../../../../data/research/research-dataset-v1-2026-11-24/runs/base-control-approved-v1-2026-11-24',
);
const base = JSON.parse(
  readFileSync(resolve(runDirectory, 'f5_input.json'), 'utf8'),
) as Record<string, unknown>;
const provenance = {
  data_status: 'synthetic' as const,
  approval_status: 'APPROVED_RESEARCH_ONLY' as const,
  scenario_id: 'TV1_BASE_CONTROL_APPROVED_20261124' as const,
  decision_id: 'USER_TV1_TV2_BASE_RESEARCH_SIGNOFF_20261124' as const,
  input_snapshot_sha256: 'a'.repeat(64),
  source_lock_sha256: 'b'.repeat(64),
  precheck_evidence_sha256: 'c'.repeat(64),
};
const input = (
  mode: 'cheapest' | 'balanced' | 'green' = 'cheapest',
): F5V2SolveInput => ({
  plan_id: '22222222-2222-4222-8222-222222222222',
  idempotency_key: 'f5-v2-contract-test',
  optimization_mode: mode,
  objective_params:
    mode === 'balanced'
      ? { epsilon_kgco2e: 3024 }
      : mode === 'green'
        ? { delta_vnd: 500000 }
        : {},
  time_budget_s: 45,
  provenance,
  f5_input: base,
});

const sha = (value: unknown): string =>
  createHash('sha256').update(canonicalize(value)!, 'utf8').digest('hex');

function success(
  request: F5V2Request,
  mode = request.optimization_mode,
): Record<string, unknown> {
  const responseFile = resolve(__dirname, `fixtures/base-control-${mode}.json`);
  const response = JSON.parse(readFileSync(responseFile, 'utf8')) as Record<
    string,
    unknown
  >;
  return {
    ...response,
    request_id: request.request_id,
    plan_id: request.plan_id,
    idempotency_key: request.idempotency_key,
    input_sha256: request.input_sha256,
    request_sha256: request.request_sha256,
    optimization_mode: mode,
    objective_params: request.objective_params,
  };
}

class MockTransport implements F5HttpTransport {
  request?: F5TransportRequest;
  reply: F5TransportResponse = { statusCode: 200, headers: {}, body: '{}' };
  fail?: Error;
  post(request: F5TransportRequest): Promise<F5TransportResponse> {
    this.request = request;
    if (this.fail) return Promise.reject(this.fail);
    const body = JSON.parse(request.body) as F5V2Request;
    if (this.reply.body === '__success__')
      this.reply.body = JSON.stringify(success(body));
    return Promise.resolve(this.reply);
  }
}

function client(transport: MockTransport): F5V2OptimizerClient {
  return new F5V2OptimizerClient(
    {
      get: (key: string, fallback?: unknown) =>
        ({
          OPTIMIZER_URL: 'http://127.0.0.1:8001',
          OPTIMIZER_ALLOW_INSECURE_LOOPBACK: true,
        })[key] ?? fallback,
    } as never,
    transport,
  );
}

function solveWithResponseMutation(
  mode: F5V2Mode,
  mutate: (body: Record<string, unknown>) => void,
  solveInput: F5V2SolveInput = input(mode),
): Promise<unknown> {
  const transport = new MockTransport();
  transport.post = (request) => {
    const requestBody = JSON.parse(request.body) as F5V2Request;
    const body = success(requestBody, mode);
    mutate(body);
    return Promise.resolve({
      statusCode: 200,
      headers: {},
      body: JSON.stringify(body),
    });
  };
  return client(transport).solve(solveInput);
}

describe('F5 v2 internal optimizer adapter', () => {
  it.each([
    ['cheapest', {}, '151915200', '3360'],
    ['balanced', { epsilon_kgco2e: 3024 }, '152556800', '3000'],
    ['green', { delta_vnd: 500000 }, '152236000', '3180'],
  ] as const)(
    'serializes and maps %s without precision loss',
    async (mode, params, cost, co2) => {
      const transport = new MockTransport();
      transport.reply.body = '__success__';
      const result = await client(transport).solve(input(mode));
      const sent = JSON.parse(transport.request!.body) as F5V2Request;
      expect(transport.request?.url.pathname).toBe('/internal/v2/f5/solve');
      expect(sent.optimization_mode).toBe(mode);
      expect(sent.objective_params).toEqual(params);
      expect(sent.input_sha256).toBe(
        '090ff43bc98f7feb8903035f46f37ed62e48d37d41c53414bb1350c25721c036',
      );
      expect(sent.request_sha256).toBe(
        sha(
          Object.fromEntries(
            Object.entries(sent).filter(
              ([key]) => !['request_id', 'request_sha256'].includes(key),
            ),
          ),
        ),
      );
      expect(result.total_cost_vnd).toBe(cost);
      expect(result.total_kgco2e).toBe(co2);
      expect(transport.request?.timeoutMs).toBe(60_000);
    },
  );

  it('matches the TV1 known-answer RFC 8785 request hash', () => {
    const fixed = createF5V2Request(
      {
        ...input('green'),
        time_budget_s: 45,
        idempotency_key: 'plan-22222222-attempt-1',
      },
      '11111111-1111-4111-8111-111111111111',
    );
    expect(fixed.request_sha256).toBe(
      'fb539f26a8e58f5f7579969fc34d6693772678eec7312889760e828d933008c0',
    );
  });

  it('uses exact rational arithmetic beyond JavaScript safe integers', () => {
    expect(addF5V2ExactVndAmounts('1/3', '1/6')).toBe('1/2');
    expect(addF5V2ExactVndAmounts('9007199254740993', '1')).toBe(
      '9007199254740994',
    );
    expect(addF5V2ExactVndAmounts('0', '0')).toBe('0');
    expect(() => addF5V2ExactVndAmounts('2/4', '1')).toThrow(TypeError);
  });

  it('rejects a probability mismatch without rewriting the valid contract fixture', async () => {
    const sent = createF5V2Request(input());
    const good = success(sent);
    const firstMultimodal = (
      good.assignments as Record<string, unknown>[]
    ).find((row) => row.option === 'MULTIMODAL')!;
    const expected = String(firstMultimodal.miss_probability);
    await expect(
      solveWithResponseMutation('cheapest', (body) => {
        const row = (body.assignments as Record<string, unknown>[]).find(
          (assignment) => assignment.option === 'MULTIMODAL',
        )!;
        row.miss_probability = expected === '0.0000' ? '0.0001' : '0.0000';
      }),
    ).rejects.toBeInstanceOf(F5V2InvalidResponseError);
  });

  it.each([
    [
      'assignment coefficient',
      'cheapest',
      (body: Record<string, unknown>) => {
        (body.assignments as Record<string, unknown>[])[0].assignment_cost_vnd =
          '0';
      },
    ],
    [
      'plan total cost',
      'cheapest',
      (body: Record<string, unknown>) => {
        body.total_cost_vnd = (
          BigInt(String(body.total_cost_vnd)) + 1n
        ).toString();
      },
    ],
    [
      'plan total CO2e',
      'balanced',
      (body: Record<string, unknown>) => {
        body.total_kgco2e = (BigInt(String(body.total_kgco2e)) + 1n).toString();
      },
    ],
    [
      'trip fixed cost',
      'cheapest',
      (body: Record<string, unknown>) => {
        const trip = (body.opened_trips as Record<string, unknown>[])[0];
        trip.cost_vnd = (BigInt(String(trip.cost_vnd)) + 1n).toString();
      },
    ],
  ] as const)(
    'rejects a one-field mutation of %s',
    async (_name, mode, mutate) => {
      await expect(
        solveWithResponseMutation(mode, mutate),
      ).rejects.toBeInstanceOf(F5V2InvalidResponseError);
    },
  );

  it('rejects multimodal cost that omits the probability-weighted penalty', async () => {
    await expect(
      solveWithResponseMutation('cheapest', (body) => {
        const requestModel = base.model as {
          shipments: Array<Record<string, unknown>>;
          pairs: Array<Record<string, unknown>>;
        };
        const row = (body.assignments as Record<string, unknown>[]).find(
          (assignment) => assignment.option === 'MULTIMODAL',
        )!;
        const shipment = requestModel.shipments.find(
          (candidate) => candidate.id === row.shipment_id,
        )!;
        const pair = requestModel.pairs.find(
          (candidate) =>
            candidate.shipment === row.shipment_id &&
            candidate.trip === row.trip_id,
        )!;
        const count =
          BigInt(String(shipment.n20)) + BigInt(String(shipment.n40));
        row.assignment_cost_vnd = (
          BigInt(String(pair.multimodal_vnd_per_container)) * count
        ).toString();
      }),
    ).rejects.toBeInstanceOf(F5V2InvalidResponseError);
  });

  it('rejects a balanced plan outside the explicit epsilon boundary', async () => {
    await expect(
      solveWithResponseMutation('balanced', () => undefined, {
        ...input('balanced'),
        objective_params: { epsilon_kgco2e: 2999 },
      }),
    ).rejects.toBeInstanceOf(F5V2InvalidResponseError);
  });

  it('rejects a green plan outside the explicit delta from the TV1 reference cost', async () => {
    await expect(
      solveWithResponseMutation('green', () => undefined, {
        ...input('green'),
        objective_params: { delta_vnd: 320799 },
      }),
    ).rejects.toBeInstanceOf(F5V2InvalidResponseError);
  });

  it('requires and reconciles the green reference cost', async () => {
    await expect(
      solveWithResponseMutation('green', (body) => {
        (body.constraints as Record<string, unknown>).c_min_vnd = null;
      }),
    ).rejects.toBeInstanceOf(F5V2InvalidResponseError);
  });

  it('rejects non-canonical fractional VND in nested solver fields', async () => {
    const transport = new MockTransport();
    transport.post = (request) => {
      const sent = JSON.parse(request.body) as F5V2Request;
      const body = success(sent);
      (body.stages as Record<string, unknown>[])[0].cost_cap_vnd = '2/4';
      return Promise.resolve({
        statusCode: 200,
        headers: {},
        body: JSON.stringify(body),
      });
    };
    await expect(client(transport).solve(input())).rejects.toBeInstanceOf(
      F5V2InvalidResponseError,
    );
  });

  it('requires objective params explicitly and by exact mode', () => {
    expect(() =>
      createF5V2Request({ ...input('balanced'), objective_params: {} }),
    ).toThrow(F5V2RequestValidationError);
    expect(() =>
      createF5V2Request({
        ...input('green'),
        objective_params: { delta_vnd: 0, epsilon_kgco2e: 10 },
      }),
    ).toThrow(F5V2RequestValidationError);
    expect(() =>
      createF5V2Request({
        ...input('green'),
        objective_params: { delta_vnd: 1.2 },
      }),
    ).toThrow(F5V2RequestValidationError);
    expect(
      createF5V2Request({
        ...input('balanced'),
        objective_params: { epsilon_kgco2e: 0 },
      }).objective_params,
    ).toEqual({ epsilon_kgco2e: 0 });
    expect(
      createF5V2Request({
        ...input('green'),
        objective_params: { delta_vnd: 0 },
      }).objective_params,
    ).toEqual({ delta_vnd: 0 });
  });

  it('fails closed for non-pinned BASE and operational provenance', () => {
    expect(() =>
      createF5V2Request({ ...input(), f5_input: { ...base, extra: true } }),
    ).toThrow(F5V2RequestValidationError);
    expect(() =>
      createF5V2Request({
        ...input(),
        provenance: { ...provenance, approval_status: 'OPERATIONAL' } as never,
      }),
    ).toThrow(F5V2RequestValidationError);
  });

  it('rejects wrong snapshot/hash correlation, version and malformed response', async () => {
    for (const mutate of [
      (body: Record<string, unknown>) => {
        body.request_sha256 = 'f'.repeat(64);
      },
      (body: Record<string, unknown>) => {
        body.contract_version = 'planning-optimizer-http.v1';
      },
      (body: Record<string, unknown>) => {
        delete body.total_cost_vnd;
      },
    ]) {
      const transport = new MockTransport();
      transport.reply.body = '__success__';
      transport.post = (request) => {
        const body = JSON.parse(request.body) as F5V2Request;
        const result = success(body);
        mutate(result);
        return Promise.resolve({
          statusCode: 200,
          headers: {},
          body: JSON.stringify(result),
        });
      };
      await expect(client(transport).solve(input())).rejects.toBeInstanceOf(
        F5V2InvalidResponseError,
      );
    }
  });

  it('preserves an infeasible result without manufacturing numeric values', async () => {
    const transport = new MockTransport();
    transport.post = (request) => {
      const sent = JSON.parse(request.body) as F5V2Request;
      const body = success(sent);
      Object.assign(body, {
        solve_status: 'INFEASIBLE',
        pipeline_status: 'NO_PLAN',
        termination_reason: 'NO_FEASIBLE_SOLUTION',
        failed_stage: 'min_cost',
        total_cost_vnd: null,
        total_kgco2e: null,
        assignments: [],
        opened_trips: [],
        emission_summary: null,
        risk_summary: {
          ...(body.risk_summary as Record<string, unknown>),
          max_assigned_p_bps: null,
          expected_penalty_vnd: null,
        },
      });
      const firstStage = (body.stages as Record<string, unknown>[])[0];
      body.stages = [{ ...firstStage, solve_status: 'INFEASIBLE' }];
      return Promise.resolve({
        statusCode: 200,
        headers: {},
        body: JSON.stringify(body),
      });
    };
    await expect(client(transport).solve(input())).resolves.toMatchObject({
      solve_status: 'INFEASIBLE',
      total_cost_vnd: null,
    });
  });

  it('accepts a contract-valid timeout without returning a plan or risk totals', async () => {
    const transport = new MockTransport();
    transport.post = (request) => {
      const sent = JSON.parse(request.body) as F5V2Request;
      const body = success(sent);
      const firstStage = (body.stages as Record<string, unknown>[])[0];
      Object.assign(body, {
        solve_status: 'TIMEOUT',
        pipeline_status: 'NO_PLAN',
        termination_reason: 'TIME_LIMIT',
        failed_stage: firstStage.stage,
        total_cost_vnd: null,
        total_kgco2e: null,
        assignments: [],
        opened_trips: [],
        emission_summary: null,
        risk_summary: {
          ...(body.risk_summary as Record<string, unknown>),
          max_assigned_p_bps: null,
          expected_penalty_vnd: null,
        },
        diagnostics: [
          { code: 'STAGE_TIME_LIMIT', message: 'synthetic timeout fixture' },
        ],
        stages: [{ ...firstStage, solve_status: 'TIMEOUT' }],
      });
      return Promise.resolve({
        statusCode: 200,
        headers: {},
        body: JSON.stringify(body),
      });
    };
    await expect(client(transport).solve(input())).resolves.toMatchObject({
      solve_status: 'TIMEOUT',
      total_cost_vnd: null,
    });
  });

  it('accepts a green timeout before the reference stage produces c_min', async () => {
    const transport = new MockTransport();
    transport.post = (request) => {
      const sent = JSON.parse(request.body) as F5V2Request;
      const body = success(sent, 'green');
      const firstStage = (body.stages as Record<string, unknown>[])[0];
      (body.constraints as Record<string, unknown>).c_min_vnd = null;
      (body.constraints as Record<string, unknown>).cost_cap_applied_vnd = null;
      Object.assign(body, {
        solve_status: 'TIMEOUT',
        pipeline_status: 'NO_PLAN',
        termination_reason: 'TIME_LIMIT',
        failed_stage: 'c_min',
        total_cost_vnd: null,
        total_kgco2e: null,
        assignments: [],
        opened_trips: [],
        emission_summary: null,
        risk_summary: {
          ...(body.risk_summary as Record<string, unknown>),
          max_assigned_p_bps: null,
          expected_penalty_vnd: null,
        },
        diagnostics: [
          { code: 'STAGE_TIME_LIMIT', message: 'synthetic timeout fixture' },
        ],
        stages: [{ ...firstStage, solve_status: 'TIMEOUT' }],
      });
      return Promise.resolve({
        statusCode: 200,
        headers: {},
        body: JSON.stringify(body),
      });
    };
    await expect(
      client(transport).solve(input('green')),
    ).resolves.toMatchObject({ solve_status: 'TIMEOUT' });
  });

  it('rejects INFEASIBLE reported after the first optimization stage', async () => {
    await expect(
      solveWithResponseMutation('cheapest', (body) => {
        const stages = body.stages as Record<string, unknown>[];
        Object.assign(body, {
          solve_status: 'INFEASIBLE',
          pipeline_status: 'NO_PLAN',
          termination_reason: 'NO_FEASIBLE_SOLUTION',
          failed_stage: 'tie_break_min_co2e',
          total_cost_vnd: null,
          total_kgco2e: null,
          assignments: [],
          opened_trips: [],
          emission_summary: null,
          risk_summary: {
            ...(body.risk_summary as Record<string, unknown>),
            max_assigned_p_bps: null,
            expected_penalty_vnd: null,
          },
          stages: [
            { ...stages[0], solve_status: 'OPTIMAL' },
            { ...stages[1], solve_status: 'INFEASIBLE' },
          ],
        });
      }),
    ).rejects.toBeInstanceOf(F5V2InvalidResponseError);
  });

  it('normalizes upstream contract errors and never retries', async () => {
    const transport = new MockTransport();
    transport.post = (request) => {
      const sent = JSON.parse(request.body) as F5V2Request;
      return Promise.resolve({
        statusCode: 422,
        headers: {},
        body: JSON.stringify({
          contract_version: 'planning-optimizer-http.v2',
          input_schema_version: 'f5-offline.1',
          request_id: sent.request_id,
          plan_id: sent.plan_id,
          idempotency_key: sent.idempotency_key,
          input_sha256: sent.input_sha256,
          error: {
            code: 'PROVENANCE_NOT_ALLOWED',
            message: 'restricted',
            retryable: false,
            details: [],
          },
        }),
      });
    };
    await expect(client(transport).solve(input())).rejects.toMatchObject({
      code: 'PROVENANCE_NOT_ALLOWED',
      statusCode: 422,
    });
  });

  it('maps solver failures and rejects mismatched HTTP error codes', async () => {
    const makeErrorTransport = (statusCode: number, code: string) => {
      const transport = new MockTransport();
      let calls = 0;
      transport.post = (request) => {
        calls += 1;
        const sent = JSON.parse(request.body) as F5V2Request;
        return Promise.resolve({
          statusCode,
          headers: {},
          body: JSON.stringify({
            contract_version: 'planning-optimizer-http.v2',
            input_schema_version: 'f5-offline.1',
            request_id: sent.request_id,
            plan_id: sent.plan_id,
            idempotency_key: sent.idempotency_key,
            input_sha256: sent.input_sha256,
            error: {
              code,
              message: 'upstream failure',
              retryable: false,
              details: [],
            },
          }),
        });
      };
      return { transport, calls: () => calls };
    };
    const solver = makeErrorTransport(500, 'SOLVER_INTERNAL_ERROR');
    await expect(client(solver.transport).solve(input())).rejects.toMatchObject(
      {
        code: 'SOLVER_INTERNAL_ERROR',
        statusCode: 500,
      },
    );
    expect(solver.calls()).toBe(1);
    const mismatched = makeErrorTransport(500, 'PROVENANCE_NOT_ALLOWED');
    await expect(
      client(mismatched.transport).solve(input()),
    ).rejects.toBeInstanceOf(F5V2InvalidResponseError);
  });

  it('normalizes timeout, network and invalid JSON failures', async () => {
    const timeout = new MockTransport();
    timeout.fail = new Error('F5_V2_HTTP_TIMEOUT');
    await expect(client(timeout).solve(input())).rejects.toMatchObject({
      code: 'F5_V2_TIMEOUT',
    });
    const network = new MockTransport();
    network.fail = new Error('ECONNREFUSED');
    await expect(client(network).solve(input())).rejects.toMatchObject({
      code: 'F5_V2_NETWORK_UNAVAILABLE',
    });
    const malformed = new MockTransport();
    malformed.reply = { statusCode: 200, headers: {}, body: '{' };
    await expect(client(malformed).solve(input())).rejects.toMatchObject({
      code: 'F5_V2_INVALID_RESPONSE',
    });
  });
});
