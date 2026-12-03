import canonicalize from 'canonicalize';
import { createHash } from 'node:crypto';
import {
  computePlanningRequestFingerprint,
  type PlanningInputSnapshotV1,
  type PlanningPreparationResult,
} from './planning-preparation';
import { PlanningExecutionRepository } from './planning-execution.repository';
import { preparedPlanningSnapshot } from './planning-preparation.test-fixture';

function resealPreparedSnapshot(
  prepared: PlanningPreparationResult,
  mutate: (snapshot: Record<string, unknown>) => void,
  updateFingerprint = false,
): PlanningPreparationResult {
  const snapshot = structuredClone(prepared.snapshot) as unknown as Record<
    string,
    unknown
  >;
  mutate(snapshot);
  const typedSnapshot = snapshot as unknown as PlanningInputSnapshotV1;
  let requestFingerprint = prepared.requestFingerprint;
  if (updateFingerprint) {
    requestFingerprint = computePlanningRequestFingerprint(
      typedSnapshot.request,
    );
    snapshot.requestFingerprint = requestFingerprint;
  }
  const snapshotJson = canonicalize(snapshot);
  if (snapshotJson === undefined) throw new Error('Test snapshot is not JSON.');
  return {
    snapshot: typedSnapshot,
    snapshotJson,
    snapshotSha256: createHash('sha256')
      .update(snapshotJson, 'utf8')
      .digest('hex'),
    requestFingerprint,
  };
}

describe('PlanningExecutionRepository reservation boundary', () => {
  function repositoryWithCreate() {
    const prisma = {
      keHoach: { create: jest.fn().mockResolvedValue({ id: 'plan-id' }) },
    };
    return {
      prisma,
      repository: new PlanningExecutionRepository(prisma as never),
    };
  }

  it('accepts a snapshot actually produced by Planning Preparation', async () => {
    const { prisma, repository } = repositoryWithCreate();
    const prepared = preparedPlanningSnapshot();
    const result = await repository.reserve({
      idempotencyScope: 'test-scope',
      idempotencyKey: 'key-1',
      prepared,
    });
    expect(result).toMatchObject({ kind: 'created', planId: 'plan-id' });
    expect(prisma.keHoach.create).toHaveBeenCalledTimes(1);
  });

  it('rejects missing provenance before writing', async () => {
    const { prisma, repository } = repositoryWithCreate();
    const prepared = resealPreparedSnapshot(
      preparedPlanningSnapshot(),
      (snapshot) => {
        delete snapshot.sourceLineage;
      },
    );
    await expect(
      repository.reserve({
        idempotencyScope: 'test-scope',
        idempotencyKey: 'key-2',
        prepared,
      }),
    ).rejects.toThrow();
    expect(prisma.keHoach.create).not.toHaveBeenCalled();
  });

  it('rejects fractional emission caps without rounding', async () => {
    const { prisma, repository } = repositoryWithCreate();
    const prepared = resealPreparedSnapshot(
      preparedPlanningSnapshot(),
      (snapshot) => {
        (snapshot.request as Record<string, unknown>).emissionLimitKg =
          '3024.5';
      },
      true,
    );
    await expect(
      repository.reserve({
        idempotencyScope: 'test-scope',
        idempotencyKey: 'key-3',
        prepared,
      }),
    ).rejects.toThrow();
    expect(prisma.keHoach.create).not.toHaveBeenCalled();
  });

  it('rejects raw snapshot input instead of a prepared reservation', async () => {
    const { prisma, repository } = repositoryWithCreate();
    const prepared = preparedPlanningSnapshot();
    await expect(
      repository.reserve({
        idempotencyScope: 'test-scope',
        idempotencyKey: 'key-4',
        snapshot: prepared.snapshot,
      } as never),
    ).rejects.toThrow(/prepared planning snapshot/i);
    expect(prisma.keHoach.create).not.toHaveBeenCalled();
  });

  it('refuses an invalid lease duration before opening a transaction', async () => {
    const prisma = { $transaction: jest.fn() };
    const repository = new PlanningExecutionRepository(prisma as never);
    await expect(
      repository.claim('00000000-0000-4000-8000-000000000001', 'worker-a', 0),
    ).rejects.toThrow(/positive safe integer/i);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });
});
