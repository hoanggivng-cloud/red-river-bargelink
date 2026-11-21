import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '../generated/prisma/client';
import {
  DataLabel,
  FeeBasis,
  FeeKind,
  TransportMode,
} from '../generated/prisma/enums';
import { PrismaService } from '../prisma/prisma.service';
import { CreateTariffDto } from './dto/create-tariff.dto';
import { ListTariffsQueryDto } from './dto/list-tariffs-query.dto';
import { TariffsService } from './tariffs.service';

const routeId = '30000000-0000-4000-8000-000000000001';
const tariffId = '40000000-0000-4000-8000-000000000001';
const route = {
  id: routeId,
  code: 'TEST-ROUTE',
  mode: TransportMode.road,
};
const tariff = {
  id: tariffId,
  code: 'LINEHAUL',
  name: 'Linehaul fee',
  mode: TransportMode.road,
  feeKind: FeeKind.linehaul,
  basis: FeeBasis.per_teu,
  amountVnd: new Prisma.Decimal('9007199254740993'),
  routeId,
  validFrom: new Date('2026-01-01T00:00:00.000Z'),
  validTo: new Date('2026-02-01T00:00:00.000Z'),
  dataLabel: DataLabel.synthetic,
  sourceName: 'tariffs-unit-test',
  sourceUrl: null,
  sourceRetrievedAt: null,
  createdAt: new Date('2026-01-01T00:00:00.000Z'),
  updatedAt: new Date('2026-01-01T00:00:00.000Z'),
  route,
};

describe('TariffsService', () => {
  let prisma: {
    bieuPhi: {
      findMany: jest.Mock;
      count: jest.Mock;
      findUnique: jest.Mock;
      findFirst: jest.Mock;
      create: jest.Mock;
      update: jest.Mock;
      delete: jest.Mock;
    };
    $transaction: jest.Mock;
  };
  let tx: {
    bieuPhi: {
      findUnique: jest.Mock;
      findFirst: jest.Mock;
      create: jest.Mock;
      update: jest.Mock;
    };
    tuyen: { findUnique: jest.Mock };
  };
  let service: TariffsService;

  beforeEach(() => {
    tx = {
      bieuPhi: {
        findUnique: jest.fn(),
        findFirst: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
      },
      tuyen: { findUnique: jest.fn() },
    };
    prisma = {
      bieuPhi: {
        findMany: jest.fn(),
        count: jest.fn(),
        findUnique: jest.fn(),
        findFirst: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
        delete: jest.fn(),
      },
      $transaction: jest.fn((callback: (client: typeof tx) => unknown) =>
        Promise.resolve(callback(tx)),
      ),
    };
    service = new TariffsService(prisma as unknown as PrismaService);
  });

  it('lists with stable pagination, filters and valid-at interval semantics', async () => {
    prisma.bieuPhi.findMany.mockResolvedValueOnce([tariff]);
    prisma.bieuPhi.count.mockResolvedValueOnce(1);
    const query = Object.assign(new ListTariffsQueryDto(), {
      page: 2,
      limit: 10,
      mode: TransportMode.road,
      feeKind: FeeKind.linehaul,
      basis: FeeBasis.per_teu,
      dataLabel: DataLabel.synthetic,
      routeId,
      q: ' line ',
      validAt: '2026-01-15T00:00:00.000Z',
    });

    const result = await service.findAll(query);

    expect(result.data[0].amountVnd).toBe('9007199254740993');
    expect(result.meta).toEqual({
      page: 2,
      limit: 10,
      total: 1,
      totalPages: 1,
    });
    const calls = prisma.bieuPhi.findMany.mock.calls as unknown as Array<
      [Prisma.BieuPhiFindManyArgs]
    >;
    const args = calls[0][0];
    expect(args).toMatchObject({
      skip: 10,
      take: 10,
      orderBy: [{ code: 'asc' }, { validFrom: 'desc' }, { id: 'asc' }],
      where: {
        mode: TransportMode.road,
        feeKind: FeeKind.linehaul,
        basis: FeeBasis.per_teu,
        dataLabel: DataLabel.synthetic,
        routeId,
        validFrom: { lte: new Date('2026-01-15T00:00:00.000Z') },
      },
    });
    expect(JSON.stringify(args.where?.OR)).toContain('validTo');
    expect(JSON.stringify(args.where?.AND)).toContain('line');
  });

  it('rejects unsafe pagination offsets', async () => {
    await expect(
      service.findAll(
        Object.assign(new ListTariffsQueryDto(), {
          page: Number.MAX_SAFE_INTEGER,
          limit: 100,
        }),
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.bieuPhi.findMany).not.toHaveBeenCalled();
  });

  it('returns detail with optional route and exact Decimal string', async () => {
    prisma.bieuPhi.findUnique.mockResolvedValueOnce(tariff);
    await expect(service.findOne(tariffId)).resolves.toMatchObject({
      amountVnd: '9007199254740993',
      route,
    });
  });

  it('returns 404 for a missing tariff', async () => {
    prisma.bieuPhi.findUnique.mockResolvedValueOnce(null);
    await expect(service.findOne(tariffId)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('creates using exact Decimal text and serializable overlap check', async () => {
    tx.tuyen.findUnique.mockResolvedValueOnce({ id: routeId });
    tx.bieuPhi.findFirst.mockResolvedValueOnce(null);
    tx.bieuPhi.create.mockResolvedValueOnce(tariff);
    const input = {
      code: 'LINEHAUL',
      name: 'Linehaul fee',
      mode: TransportMode.road,
      feeKind: FeeKind.linehaul,
      basis: FeeBasis.per_teu,
      amountVnd: '9007199254740993',
      routeId,
      validFrom: '2026-01-01T00:00:00.000Z',
      validTo: '2026-02-01T00:00:00.000Z',
      dataLabel: DataLabel.synthetic,
      sourceName: 'tariffs-unit-test',
    } as CreateTariffDto;

    await expect(service.create(input)).resolves.toMatchObject({
      amountVnd: '9007199254740993',
    });
    const createCalls = tx.bieuPhi.create.mock.calls as unknown as Array<
      [Prisma.BieuPhiCreateArgs]
    >;
    expect(createCalls[0][0].data).toMatchObject({
      amountVnd: new Prisma.Decimal('9007199254740993'),
      routeId,
      validFrom: new Date('2026-01-01T00:00:00.000Z'),
    });
    expect(prisma.$transaction).toHaveBeenCalledWith(expect.any(Function), {
      isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
    });
  });

  it('returns 404 for missing routes and 409 for overlapping intervals', async () => {
    tx.tuyen.findUnique.mockResolvedValueOnce(null);
    const input = {
      code: 'LINEHAUL',
      routeId,
      validFrom: '2026-01-01T00:00:00.000Z',
      mode: TransportMode.road,
      feeKind: FeeKind.linehaul,
      basis: FeeBasis.per_teu,
      amountVnd: '125000',
      dataLabel: DataLabel.synthetic,
      name: 'Linehaul',
      sourceName: 'test',
    } as CreateTariffDto;
    await expect(service.create(input)).rejects.toBeInstanceOf(
      NotFoundException,
    );

    tx.tuyen.findUnique.mockResolvedValueOnce({ id: routeId });
    tx.bieuPhi.findFirst.mockResolvedValueOnce({ id: tariffId });
    await expect(service.create(input)).rejects.toBeInstanceOf(
      ConflictException,
    );
  });

  it('updates effective dates within a transaction and rejects invalid intervals', async () => {
    tx.bieuPhi.findUnique.mockResolvedValueOnce({
      code: tariff.code,
      routeId,
      validFrom: tariff.validFrom,
      validTo: tariff.validTo,
    });
    tx.tuyen.findUnique.mockResolvedValueOnce({ id: routeId });
    tx.bieuPhi.findFirst.mockResolvedValueOnce(null);
    tx.bieuPhi.update.mockResolvedValueOnce(tariff);
    await expect(
      service.update(tariffId, { amountVnd: '125000000000000000' }),
    ).resolves.toMatchObject({ amountVnd: '9007199254740993' });

    await expect(
      service.create({
        validFrom: '2026-02-01T00:00:00.000Z',
        validTo: '2026-02-01T00:00:00.000Z',
      } as CreateTariffDto),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('maps duplicate and FK errors and rejects delete of a referenced tariff', async () => {
    prisma.bieuPhi.delete.mockRejectedValueOnce({ code: 'P2025' });
    await expect(service.remove(tariffId)).rejects.toBeInstanceOf(
      NotFoundException,
    );
    prisma.bieuPhi.delete.mockRejectedValueOnce({ code: 'P2003' });
    await expect(service.remove(tariffId)).rejects.toBeInstanceOf(
      ConflictException,
    );

    tx.tuyen.findUnique.mockResolvedValueOnce({ id: routeId });
    tx.bieuPhi.findFirst.mockResolvedValueOnce(null);
    tx.bieuPhi.create.mockRejectedValueOnce({ code: 'P2002' });
    await expect(
      service.create({
        code: tariff.code,
        name: tariff.name,
        mode: tariff.mode,
        feeKind: tariff.feeKind,
        basis: tariff.basis,
        amountVnd: '1000',
        routeId,
        validFrom: '2026-01-01T00:00:00.000Z',
        dataLabel: tariff.dataLabel,
        sourceName: tariff.sourceName,
      }),
    ).rejects.toBeInstanceOf(ConflictException);
  });
});
