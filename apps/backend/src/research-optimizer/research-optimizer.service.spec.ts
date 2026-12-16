import { BadRequestException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  BreakEvenInvalidResponseError,
  BreakEvenNetworkError,
  BreakEvenOptimizerClient,
  BreakEvenTimeoutError,
  BreakEvenUpstreamError,
} from '../integrations/breakeven-optimizer.client';
import type { F4ErrorResponse } from '../integrations/f4-wire';
import { F5V2OptimizerClient } from '../integrations/f5-v2-optimizer.client';
import type { F5V2SolveInput } from '../integrations/f5-v2-optimizer.client';
import { ResearchOptimizerService } from './research-optimizer.service';

describe('ResearchOptimizerService', () => {
  let service: ResearchOptimizerService;
  let f4: { calculate: jest.Mock };
  let f5: { solve: jest.Mock };

  beforeEach(() => {
    f4 = { calculate: jest.fn() };
    f5 = { solve: jest.fn().mockResolvedValue({ solve_status: 'OPTIMAL' }) };
    service = new ResearchOptimizerService(
      new ConfigService({ OPTIMIZER_RESEARCH_DEMO_ENABLED: true }),
      f4 as unknown as BreakEvenOptimizerClient,
      f5 as unknown as F5V2OptimizerClient,
    );
  });

  it.each([
    [{ optimization_mode: 'cheapest' }, 'cheapest', {}],
    [
      { optimization_mode: 'balanced', epsilon_kgco2e: 3024 },
      'balanced',
      { epsilon_kgco2e: 3024 },
    ],
    [
      { optimization_mode: 'green', delta_vnd: 500000 },
      'green',
      { delta_vnd: 500000 },
    ],
  ] as const)('uses pinned source for %s', async (dto, mode, params) => {
    await service.solveF5(dto);
    const call = f5.solve.mock.calls.at(0) as unknown as [F5V2SolveInput];
    const sent = call[0];
    expect(sent.optimization_mode).toBe(mode);
    expect(sent.objective_params).toEqual(params);
    expect(sent.f5_input.scenario_id).toBe(
      'TV1_BASE_CONTROL_APPROVED_20261124',
    );
    expect(sent.provenance).toMatchObject({
      data_status: 'synthetic',
      approval_status: 'APPROVED_RESEARCH_ONLY',
    });
    expect(sent.provenance.source_lock_sha256).toMatch(/^[a-f0-9]{64}$/);
    expect(sent.provenance.precheck_evidence_sha256).toMatch(/^[a-f0-9]{64}$/);
  });

  it('requires the mode-specific constraint and rejects extra constraints', async () => {
    await expect(
      service.solveF5({ optimization_mode: 'balanced' } as never),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      service.solveF5({
        optimization_mode: 'green',
        delta_vnd: 10,
        epsilon_kgco2e: 2,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(f5.solve).not.toHaveBeenCalled();
  });

  it('returns F4 integer amounts as lossless decimal strings', async () => {
    f4.calculate.mockResolvedValue({ road_cost_vnd: 160000000n });
    await expect(service.calculateF4()).resolves.toEqual({
      road_cost_vnd: '160000000',
    });
  });

  it('does not execute while the demo is disabled', async () => {
    service = new ResearchOptimizerService(
      new ConfigService({ OPTIMIZER_RESEARCH_DEMO_ENABLED: false }),
      f4 as unknown as BreakEvenOptimizerClient,
      f5 as unknown as F5V2OptimizerClient,
    );
    await expect(
      service.solveF5({ optimization_mode: 'cheapest' }),
    ).rejects.toThrow(/disabled/);
    expect(f5.solve).not.toHaveBeenCalled();
  });

  const upstream = (code: string) =>
    new BreakEvenUpstreamError(422, {
      contract_version: 'f4.1',
      request_id: 'r',
      status: 'ERROR',
      code,
      message: 'x',
      missing_inputs: [],
      details: {},
    } as unknown as F4ErrorResponse);
  it.each([
    [upstream('SYNTHETIC_NOT_ALLOWED'), 503, 'OPTIMIZER_SYNTHETIC_NOT_ALLOWED'],
    [upstream('INVALID_INPUT'), 502, 'OPTIMIZER_REJECTED'],
    [new BreakEvenTimeoutError('t'), 503, 'OPTIMIZER_TIMEOUT'],
    [new BreakEvenNetworkError('n', true), 503, 'OPTIMIZER_UNAVAILABLE'],
    [new BreakEvenInvalidResponseError('i'), 502, 'OPTIMIZER_INVALID_RESPONSE'],
  ])(
    'maps F4 failure %#/%s to %s with an explicit code',
    async (error, status, code) => {
      f4.calculate.mockRejectedValueOnce(error);
      await expect(service.calculateF4()).rejects.toMatchObject({
        status,
        response: { code },
      });
    },
  );
});
