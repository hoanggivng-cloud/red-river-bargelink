import { allRoadBoundary } from './saved-all-road.config';
import { SavedAllRoadService } from './saved-all-road.service';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../prisma/prisma.service';
import { validateEnvironment } from '../config/environment';

const local = {
  NODE_ENV: 'development',
  DATABASE_URL:
    'postgresql://x:x@127.0.0.1:55440/bargelink_tv2_live_research_20261214',
  AUTH_ENABLED: true,
  AUTH_LOCAL_RESEARCH_DATABASE: 'bargelink_tv2_live_research_20261214',
  AUTH_LOCAL_RESEARCH_CONFIRM: 'ENABLE_LOCAL_RESEARCH_AUTH',
  ALL_ROAD_COMPARISON_LOCAL_ENABLED: true,
};

describe('explicit local ALL_ROAD rollout', () => {
  it('accepts the approved authenticated loopback development DB', () => {
    expect(allRoadBoundary(local)).toBe(true);
  });
  it.each([
    { ALL_ROAD_COMPARISON_LOCAL_ENABLED: false },
    { NODE_ENV: 'production' },
    { NODE_ENV: 'test' },
    { AUTH_ENABLED: false },
    { AUTH_LOCAL_RESEARCH_CONFIRM: '' },
    { AUTH_LOCAL_RESEARCH_DATABASE: 'other' },
    { DATABASE_URL: local.DATABASE_URL.replace('127.0.0.1', '192.168.1.2') },
    { DATABASE_URL: local.DATABASE_URL.replace('55440', '55434') },
    { DATABASE_URL: local.DATABASE_URL.replace('20261214', '20261215') },
  ])('rejects an unapproved local target: %j', (change) => {
    expect(allRoadBoundary({ ...local, ...change })).toBe(false);
  });
  it('retains the independent isolated-test rollout', () => {
    expect(
      allRoadBoundary({
        NODE_ENV: 'test',
        DATABASE_URL: 'postgresql://x:x@127.0.0.1:55450/allroad_test',
        ALL_ROAD_COMPARISON_TEST_ENABLED: true,
      }),
    ).toBe(true);
  });
  it('rejects a local flag outside its boundary during configuration validation', () => {
    expect(() =>
      validateEnvironment({ ...local, NODE_ENV: 'production' }),
    ).toThrow('Local ALL_ROAD');
  });
  it('automatically computes after saving when enabled', async () => {
    const svc = new SavedAllRoadService(
      {} as PrismaService,
      new ConfigService(local),
    );
    const compute = jest
      .spyOn(svc, 'compute')
      .mockResolvedValue({ status: 'AVAILABLE' } as never);
    await svc.afterPlanSaved('plan-id');
    expect(compute).toHaveBeenCalledWith('plan-id');
  });
  it('does not turn a saved MILP plan into a failure if the comparison service is down', async () => {
    const svc = new SavedAllRoadService(
      {} as PrismaService,
      new ConfigService(local),
    );
    jest.spyOn(svc, 'compute').mockRejectedValue(new Error('upstream down'));
    await expect(svc.afterPlanSaved('plan-id')).resolves.toEqual({
      planId: 'plan-id',
      status: 'RETRY_REQUIRED',
    });
  });
  it('does not attempt automatic writes while disabled', async () => {
    const svc = new SavedAllRoadService(
      {} as PrismaService,
      new ConfigService({ ...local, ALL_ROAD_COMPARISON_LOCAL_ENABLED: false }),
    );
    const compute = jest.spyOn(svc, 'compute');
    await svc.afterPlanSaved('plan-id');
    expect(compute).not.toHaveBeenCalled();
  });
});
