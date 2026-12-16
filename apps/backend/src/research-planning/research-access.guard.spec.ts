import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { setupApp } from '../setup';
import { validateEnvironment } from '../config/environment';
import { CapabilitiesController } from '../capabilities/capabilities.controller';
import { ResearchPlanningController } from './research-planning.controller';
import { ResearchPlanningService } from './research-planning.service';
import { ResearchTotalCostController } from './research-total-cost.controller';
import { ResearchTotalCostService } from './research-total-cost.service';
import {
  ResearchPlanningWriteGuard,
  ResearchScenarioReadGuard,
} from './research-access.guard';

const origin = 'http://127.0.0.1:5173';
const body = {
  scenarioId: 'HYB_MEDIUM_WET_R3',
  shipmentIds: ['00000000-0000-4000-8000-000000000001'],
  mode: 'cheapest',
  betaBps: 1000,
  idempotencyKey: '00000000-0000-4000-8000-000000000002',
};
const context = (
  peer: string,
  browserOrigin?: string,
  forwarded = '127.0.0.1',
) =>
  ({
    switchToHttp: () => ({
      getRequest: () => ({
        socket: { remoteAddress: peer },
        ip: forwarded,
        headers: {
          origin: browserOrigin,
          'x-forwarded-for': forwarded,
          forwarded: `for=${forwarded}`,
        },
      }),
    }),
  }) as unknown as ExecutionContext;

describe('research access authorization', () => {
  const config = () =>
    new ConfigService(
      validateEnvironment({
        NODE_ENV: 'test',
        RESEARCH_SCENARIO_READ_ENABLED: true,
        RESEARCH_PLANNING_ENABLED: true,
        FRONTEND_ORIGINS: `${origin},http://192.168.1.50:5173`,
      }),
    );

  it.each(['127.0.0.1', '::1', '::ffff:127.0.0.1'])(
    'accepts a direct %s peer for explicitly enabled research reads/writes',
    (peer) => {
      const c = config();
      expect(new ResearchScenarioReadGuard(c).canActivate(context(peer))).toBe(
        true,
      );
      expect(
        new ResearchPlanningWriteGuard(c).canActivate(context(peer, origin)),
      ).toBe(true);
    },
  );

  it.each(['10.0.0.2', '192.168.65.1', '::ffff:10.0.0.2'])(
    'rejects non-loopback %s even with spoofed forwarding headers',
    (peer) => {
      const c = config();
      expect(() =>
        new ResearchScenarioReadGuard(c).canActivate(context(peer)),
      ).toThrow(ForbiddenException);
      expect(() =>
        new ResearchPlanningWriteGuard(c).canActivate(context(peer, origin)),
      ).toThrow(ForbiddenException);
    },
  );

  it('does not trust request.ip or forwarded headers over the actual peer', () => {
    expect(
      new ResearchPlanningWriteGuard(config()).canActivate(
        context('127.0.0.1', origin, '10.0.0.2'),
      ),
    ).toBe(true);
  });

  it.each([
    undefined,
    'null',
    'https://evil.example',
    'http://localhost:5173',
    'http://192.168.1.50:5173',
  ])('rejects missing/null/unapproved/non-loopback Origin %s', (value) => {
    expect(() =>
      new ResearchPlanningWriteGuard(config()).canActivate(
        context('127.0.0.1', value),
      ),
    ).toThrow(ForbiddenException);
  });

  it('parses independent flags strictly and refuses either opt-in outside development/test', () => {
    expect(validateEnvironment({}).RESEARCH_SCENARIO_READ_ENABLED).toBe(false);
    expect(validateEnvironment({}).RESEARCH_PLANNING_ENABLED).toBe(false);
    for (const key of [
      'RESEARCH_SCENARIO_READ_ENABLED',
      'RESEARCH_PLANNING_ENABLED',
    ]) {
      expect(() =>
        validateEnvironment({ NODE_ENV: 'production', [key]: true }),
      ).toThrow();
      expect(() =>
        validateEnvironment({ NODE_ENV: 'test', [key]: 'yes' }),
      ).toThrow();
    }
    const c = config();
    c.set('NODE_ENV', 'production');
    expect(() =>
      new ResearchScenarioReadGuard(c).canActivate(context('127.0.0.1')),
    ).toThrow(ForbiddenException);
    expect(() =>
      new ResearchPlanningWriteGuard(c).canActivate(
        context('127.0.0.1', origin),
      ),
    ).toThrow(ForbiddenException);
  });

  it('enforces read/write separation and Origin before invoking any POST service', async () => {
    const c = config();
    c.set('RESEARCH_PLANNING_ENABLED', false);
    const create = jest.fn().mockResolvedValue({ id: 'test-plan' });
    const calculate = jest.fn();
    const options = jest.fn();
    const breakeven = jest.fn();
    const mod = await Test.createTestingModule({
      controllers: [
        ResearchPlanningController,
        ResearchTotalCostController,
        CapabilitiesController,
      ],
      providers: [
        { provide: ConfigService, useValue: c },
        {
          provide: ResearchPlanningService,
          useValue: { create, breakeven, listScenarios: () => [] },
        },
        { provide: ResearchTotalCostService, useValue: { calculate, options } },
      ],
    }).compile();
    const app = mod.createNestApplication();
    setupApp(app);
    await app.init();
    const http = () =>
      request(app.getHttpServer() as Parameters<typeof request>[0]);
    try {
      await http().get('/api/v1/research-planning/scenarios').expect(200, []);
      const caps = await http().get('/api/v1/capabilities').expect(200);
      expect(caps.body).toMatchObject({
        researchScenarioRead: true,
        researchPlanningWrite: false,
        authentication: 'none',
        planCreate: false,
      });
      for (const path of [
        'plans',
        'breakeven',
        'total-cost',
        'total-cost/options',
      ]) {
        await http()
          .post('/api/v1/research-planning/' + path)
          .set('Origin', origin)
          .send(body)
          .expect(403);
      }
      c.set('RESEARCH_SCENARIO_READ_ENABLED', false);
      await http().get('/api/v1/research-planning/scenarios').expect(403);
      c.set('RESEARCH_PLANNING_ENABLED', true);
      // A write opt-in does not silently grant read access.
      await http().get('/api/v1/research-planning/scenarios').expect(403);
      for (const value of [undefined, 'null', 'https://evil.example']) {
        for (const path of [
          'plans',
          'breakeven',
          'total-cost',
          'total-cost/options',
        ]) {
          let r = http().post('/api/v1/research-planning/' + path);
          if (value) r = r.set('Origin', value);
          await r.send(body).expect(403);
        }
      }
      expect(create).not.toHaveBeenCalled();
      expect(breakeven).not.toHaveBeenCalled();
      expect(calculate).not.toHaveBeenCalled();
      expect(options).not.toHaveBeenCalled();
      await http()
        .post('/api/v1/research-planning/plans')
        .set('Origin', origin)
        .send(body)
        .expect(201, { id: 'test-plan' });
      expect(create).toHaveBeenCalledTimes(1);
    } finally {
      await app.close();
    }
  });
});
