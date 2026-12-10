import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { ConfigService } from '@nestjs/config';
import {
  F5V2OptimizerClient,
  type F5V2ObjectiveParams,
  type F5V2SolveInput,
} from './f5-v2-optimizer.client';
import { NodeF5HttpTransport } from './f5-http.adapter';

const enabled = process.env.F5_V2_OPTIMIZER_INTEGRATION_TEST === '1';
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

const runMode = async (
  mode: 'cheapest' | 'balanced' | 'green',
  params: F5V2ObjectiveParams,
  expectedCost: string,
  expectedCo2: string,
) => {
  const timeoutMs = Number(process.env.F5_V2_OPTIMIZER_TIMEOUT_MS ?? 60_000);
  const client = new F5V2OptimizerClient(
    new ConfigService({
      OPTIMIZER_URL: process.env.OPTIMIZER_URL ?? 'http://127.0.0.1:8001',
      OPTIMIZER_ALLOW_INSECURE_LOOPBACK: true,
    }),
    new NodeF5HttpTransport(),
  );
  const input: F5V2SolveInput = {
    plan_id: '22222222-2222-4222-8222-222222222222',
    idempotency_key: `f5-v2-real-http-${mode}`,
    optimization_mode: mode,
    objective_params: params,
    time_budget_s: Math.floor((timeoutMs - 15_000) / 1000),
    provenance,
    f5_input: base,
  };
  const result = await client.solve(input);
  expect(result.solve_status).toBe('OPTIMAL');
  expect(result.total_cost_vnd).toBe(expectedCost);
  expect(result.total_kgco2e).toBe(expectedCo2);
  expect(result.input_sha256).toBe(
    '090ff43bc98f7feb8903035f46f37ed62e48d37d41c53414bb1350c25721c036',
  );
  expect(result.effective_input_sha256).toBe(result.input_sha256);
  expect(result.optimization_mode).toBe(mode);
};

(enabled ? describe : describe.skip)(
  'F5 v2 real Python HTTP integration',
  () => {
    jest.setTimeout(
      Number(process.env.F5_V2_OPTIMIZER_TIMEOUT_MS ?? 60_000) + 10_000,
    );

    it('calls TV1 2197e02 with cheapest BASE CONTROL', async () => {
      await runMode('cheapest', {}, '151915200', '3360');
    });
    it('calls TV1 2197e02 with explicit balanced epsilon', async () => {
      await runMode('balanced', { epsilon_kgco2e: 3024 }, '152556800', '3000');
    });
    it('calls TV1 2197e02 with explicit green delta', async () => {
      await runMode('green', { delta_vnd: 500000 }, '152236000', '3180');
    });

    it('maps a real BASE solve below the epsilon frontier to infeasible', async () => {
      const timeoutMs = Number(
        process.env.F5_V2_OPTIMIZER_TIMEOUT_MS ?? 60_000,
      );
      const client = new F5V2OptimizerClient(
        new ConfigService({
          OPTIMIZER_URL: process.env.OPTIMIZER_URL ?? 'http://127.0.0.1:8001',
          OPTIMIZER_ALLOW_INSECURE_LOOPBACK: true,
        }),
        new NodeF5HttpTransport(),
      );
      const result = await client.solve({
        plan_id: '33333333-3333-4333-8333-333333333333',
        idempotency_key: 'f5-v2-real-http-infeasible',
        optimization_mode: 'balanced',
        objective_params: { epsilon_kgco2e: 0 },
        time_budget_s: Math.floor((timeoutMs - 15_000) / 1000),
        provenance,
        f5_input: base,
      });

      expect(result.solve_status).toBe('INFEASIBLE');
      expect(result.pipeline_status).toBe('NO_PLAN');
      expect(result.total_cost_vnd).toBeNull();
      expect(result.total_kgco2e).toBeNull();
      expect(result.assignments).toEqual([]);
    });
  },
);
