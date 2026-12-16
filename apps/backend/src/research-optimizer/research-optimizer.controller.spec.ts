import { ConfigService } from '@nestjs/config';
import type { Request } from 'express';
import { ResearchOptimizerController } from './research-optimizer.controller';
import { ResearchOptimizerService } from './research-optimizer.service';

describe('ResearchOptimizerController', () => {
  const service = {
    solveF5: jest.fn().mockResolvedValue({ solve_status: 'OPTIMAL' }),
    calculateF4: jest.fn().mockResolvedValue({ status: 'OK' }),
  };
  const loopbackRequest = {
    socket: { remoteAddress: '127.0.0.1' },
  } as Request;

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('accepts a loopback execution request when explicitly enabled', async () => {
    const controller = new ResearchOptimizerController(
      new ConfigService({
        NODE_ENV: 'test',
        OPTIMIZER_RESEARCH_DEMO_ENABLED: true,
      }),
      service as unknown as ResearchOptimizerService,
    );
    await expect(
      controller.solveF5(loopbackRequest, {
        optimization_mode: 'cheapest',
      }),
    ).resolves.toEqual({ solve_status: 'OPTIMAL' });
    expect(service.solveF5).toHaveBeenCalledWith({
      optimization_mode: 'cheapest',
    });
  });

  it('rejects requests when disabled, in production, or from a non-loopback peer', () => {
    const disabled = new ResearchOptimizerController(
      new ConfigService({
        NODE_ENV: 'test',
        OPTIMIZER_RESEARCH_DEMO_ENABLED: false,
      }),
      service as unknown as ResearchOptimizerService,
    );
    expect(() =>
      disabled.solveF5(loopbackRequest, { optimization_mode: 'cheapest' }),
    ).toThrow(/disabled/);

    const production = new ResearchOptimizerController(
      new ConfigService({
        NODE_ENV: 'production',
        OPTIMIZER_RESEARCH_DEMO_ENABLED: true,
      }),
      service as unknown as ResearchOptimizerService,
    );
    expect(() =>
      production.solveF5(loopbackRequest, { optimization_mode: 'cheapest' }),
    ).toThrow(/disabled/);

    const remote = new ResearchOptimizerController(
      new ConfigService({
        NODE_ENV: 'development',
        OPTIMIZER_RESEARCH_DEMO_ENABLED: true,
      }),
      service as unknown as ResearchOptimizerService,
    );
    expect(() =>
      remote.solveF5({ socket: { remoteAddress: '10.1.2.3' } } as Request, {
        optimization_mode: 'cheapest',
      }),
    ).toThrow(/loopback/);
    expect(service.solveF5).not.toHaveBeenCalled();
  });
});
