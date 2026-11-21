import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { ListAllocationsQueryDto } from './dto/list-allocations-query.dto';
import { ListPlansQueryDto } from './dto/list-plans-query.dto';
import { PlansService } from './plans.service';

const fixedDate = new Date('2026-11-21T10:00:00.000Z');

function planRecord() {
  return {
    id: '11111111-1111-4111-8111-111111111111',
    basedOnPlanId: null,
    status: 'succeeded',
    objectiveMode: 'balanced',
    riskBeta: new Prisma.Decimal('0.8000'),
    emissionLimitKg: new Prisma.Decimal('1250.125'),
    windowStart: fixedDate,
    windowEnd: new Date('2026-11-22T10:00:00.000Z'),
    randomSeed: 9007199254740993n,
    solverVersion: 'optimizer-0.2',
    totalCostVnd: new Prisma.Decimal('123456789012345678'),
    totalCo2eKg: new Prisma.Decimal('99.125'),
    createdAt: fixedDate,
    updatedAt: fixedDate,
  };
}

describe('PlansService', () => {
  it('filters and paginates plans with stable ordering and precise serialization', async () => {
    const findMany = jest.fn().mockResolvedValue([planRecord()]);
    const count = jest.fn().mockResolvedValue(21);
    const service = new PlansService({
      keHoach: { findMany, count },
    } as unknown as PrismaService);
    const query = Object.assign(new ListPlansQueryDto(), {
      page: 2,
      limit: 10,
      status: 'succeeded',
    });

    const result = await service.findAll(query);

    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { status: 'succeeded' },
        skip: 10,
        take: 10,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      }),
    );
    expect(result).toMatchObject({
      data: [
        {
          riskBeta: '0.8',
          emissionLimitKg: '1250.125',
          randomSeed: '9007199254740993',
          totalCostVnd: '123456789012345678',
          totalCo2eKg: '99.125',
          windowStart: '2026-11-21T10:00:00.000Z',
        },
      ],
      meta: { page: 2, limit: 10, total: 21, totalPages: 3 },
    });
  });

  it('rejects an unsafe pagination offset as a bad request', async () => {
    const service = new PlansService({
      keHoach: { findMany: jest.fn(), count: jest.fn() },
    } as unknown as PrismaService);

    await expect(
      service.findAll(
        Object.assign(new ListPlansQueryDto(), {
          page: Number.MAX_SAFE_INTEGER,
          limit: 100,
        }),
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('returns original JSON snapshots and related allocation rows without precision loss', async () => {
    const snapshot = {
      contractVersion: 'draft-test-fixture',
      containers: { containers20ft: 2, containers40ft: 1 },
    };
    const record = {
      ...planRecord(),
      inputSnapshot: snapshot,
      outputSnapshot: { status: 'test-fixture-only' },
      assignments: [
        {
          id: '22222222-2222-4222-8222-222222222222',
          shipmentId: '33333333-3333-4333-8333-333333333333',
          mode: 'truck',
          bargeTripId: null,
          costVnd: new Prisma.Decimal('123456789012345678'),
          co2eKg: new Prisma.Decimal('10.125'),
          missProbability: new Prisma.Decimal('0.1250'),
          createdAt: fixedDate,
        },
      ],
    };
    const findUnique = jest.fn().mockResolvedValue(record);
    const service = new PlansService({
      keHoach: { findUnique },
    } as unknown as PrismaService);

    const result = await service.findOne(record.id);

    expect(result.inputSnapshot).toEqual(snapshot);
    expect(result.outputSnapshot).toEqual({ status: 'test-fixture-only' });
    expect(result.assignments).toEqual([
      {
        id: record.assignments[0].id,
        shipmentId: record.assignments[0].shipmentId,
        mode: 'truck',
        bargeTripId: null,
        costVnd: '123456789012345678',
        co2eKg: '10.125',
        missProbability: '0.125',
        createdAt: fixedDate.toISOString(),
      },
    ]);
  });

  it('returns 404 when a plan does not exist', async () => {
    const service = new PlansService({
      keHoach: { findUnique: jest.fn().mockResolvedValue(null) },
    } as unknown as PrismaService);

    await expect(
      service.findOne('11111111-1111-4111-8111-111111111111'),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('paginates allocations only after confirming the parent plan exists', async () => {
    const allocation = {
      id: '22222222-2222-4222-8222-222222222222',
      shipmentId: '33333333-3333-4333-8333-333333333333',
      mode: 'truck',
      bargeTripId: null,
      costVnd: new Prisma.Decimal('7'),
      co2eKg: null,
      missProbability: null,
      createdAt: fixedDate,
    };
    const findUnique = jest.fn().mockResolvedValue({ id: planRecord().id });
    const findMany = jest.fn().mockResolvedValue([allocation]);
    const count = jest.fn().mockResolvedValue(1);
    const service = new PlansService({
      keHoach: { findUnique },
      phanBo: { findMany, count },
    } as unknown as PrismaService);

    const result = await service.findAllocations(
      planRecord().id,
      Object.assign(new ListAllocationsQueryDto(), { page: 1, limit: 5 }),
    );

    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { planId: planRecord().id },
        skip: 0,
        take: 5,
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      }),
    );
    expect(result.data[0]).toMatchObject({ costVnd: '7', co2eKg: null });
    expect(result.meta).toEqual({ page: 1, limit: 5, total: 1, totalPages: 1 });
  });

  it('returns 404 for allocations under a missing plan', async () => {
    const service = new PlansService({
      keHoach: { findUnique: jest.fn().mockResolvedValue(null) },
      phanBo: { findMany: jest.fn(), count: jest.fn() },
    } as unknown as PrismaService);

    await expect(
      service.findAllocations(
        '11111111-1111-4111-8111-111111111111',
        new ListAllocationsQueryDto(),
      ),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});
