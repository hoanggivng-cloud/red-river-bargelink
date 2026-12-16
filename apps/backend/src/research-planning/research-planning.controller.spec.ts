import { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { Server } from 'node:http';
import request from 'supertest';
import { validateEnvironment } from '../config/environment';
import { setupApp } from '../setup';
import { ResearchPlanningController } from './research-planning.controller';
import { ResearchPlanningService } from './research-planning.service';

describe('research planning HTTP boundary', () => {
  let app: INestApplication<Server>;
  const create = jest.fn().mockResolvedValue({ id: 'test-plan' });
  const breakeven = jest
    .fn()
    .mockResolvedValue({ status: 'INSUFFICIENT_DATA' });
  const breakevenOptions = jest.fn().mockResolvedValue({ trips: [] });
  let config: ConfigService;
  beforeAll(async () => {
    config = new ConfigService(
      validateEnvironment({
        NODE_ENV: 'test',
        RESEARCH_PLANNING_ENABLED: true,
        RESEARCH_SCENARIO_READ_ENABLED: true,
      }),
    );
    const module = await Test.createTestingModule({
      controllers: [ResearchPlanningController],
      providers: [
        { provide: ConfigService, useValue: config },
        {
          provide: ResearchPlanningService,
          useValue: {
            create,
            breakeven,
            breakevenOptions,
            listScenarios: () => [],
          },
        },
      ],
    }).compile();
    app = module.createNestApplication<INestApplication<Server>>();
    setupApp(app);
    await app.init();
  });
  afterAll(async () => app.close());
  it('validates lot IDs, unique selection, mode and beta before calling the service', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/research-planning/plans')
      .set('Origin', 'http://127.0.0.1:5173')
      .send({
        scenarioId: 'HYB_MEDIUM_WET_R3',
        shipmentIds: ['invalid'],
        mode: 'cheapest',
        betaBps: 10001,
        idempotencyKey: 'invalid',
        arbitraryPayload: {},
      })
      .expect(400);
    expect(create).not.toHaveBeenCalled();
  });
  it('keeps the feature disabled by default and unavailable in production', async () => {
    expect(validateEnvironment({}).RESEARCH_PLANNING_ENABLED).toBe(false);
    expect(() =>
      validateEnvironment({
        NODE_ENV: 'production',
        RESEARCH_PLANNING_ENABLED: true,
      }),
    ).toThrow();
    config.set('RESEARCH_PLANNING_ENABLED', false);
    config.set('RESEARCH_SCENARIO_READ_ENABLED', false);
    await request(app.getHttpServer())
      .get('/api/v1/research-planning/scenarios')
      .expect(403);
    config.set('RESEARCH_SCENARIO_READ_ENABLED', true);
    await request(app.getHttpServer())
      .get('/api/v1/research-planning/scenarios')
      .expect(200, []);
    expect(config.get('RESEARCH_PLANNING_ENABLED')).toBe(false);
    config.set('RESEARCH_PLANNING_ENABLED', true);
  });
  it('F4 accepts IDs only, blocks arbitrary prices and validates options queries', async () => {
    const body = {
      scenarioId: 'HYB_MEDIUM_WET_R3',
      shipmentId: 'f4f4f4f4-0000-4000-8000-000000000001',
      tripId: 'f4f4f4f4-0000-4000-8000-000000000002',
      betaBps: 1000,
    };
    await request(app.getHttpServer())
      .post('/api/v1/research-planning/breakeven')
      .set('Origin', 'http://127.0.0.1:5173')
      .send({ ...body, cost_items: [] })
      .expect(400);
    expect(breakeven).not.toHaveBeenCalled();
    await request(app.getHttpServer())
      .post('/api/v1/research-planning/breakeven')
      .set('Origin', 'http://127.0.0.1:5173')
      .send(body)
      .expect(201);
    const query = {
      scenarioId: body.scenarioId,
      shipmentId: body.shipmentId,
      betaBps: '1000',
    };
    await request(app.getHttpServer())
      .get('/api/v1/research-planning/breakeven/options')
      .query(query)
      .expect(200);
    expect(breakevenOptions).toHaveBeenCalledWith(
      expect.objectContaining({ betaBps: 1000 }),
    );
    await request(app.getHttpServer())
      .get('/api/v1/research-planning/breakeven/options')
      .query({ ...query, betaBps: '10001' })
      .expect(400);
    config.set('RESEARCH_PLANNING_ENABLED', false);
    config.set('RESEARCH_SCENARIO_READ_ENABLED', false);
    await request(app.getHttpServer())
      .post('/api/v1/research-planning/breakeven')
      .send(body)
      .expect(403);
    await request(app.getHttpServer())
      .get('/api/v1/research-planning/breakeven/options')
      .query(query)
      .expect(403);
    config.set('RESEARCH_PLANNING_ENABLED', true);
    config.set('RESEARCH_SCENARIO_READ_ENABLED', true);
  });
});
