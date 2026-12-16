import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '../generated/prisma/client';
import { DataLabel, NodeType } from '../generated/prisma/enums';
import { PrismaService } from '../prisma/prisma.service';
import { CreateShipmentDto } from './dto/create-shipment.dto';
import { ListShipmentsQueryDto } from './dto/list-shipments-query.dto';
import { ShipmentsService } from './shipments.service';

const origin = {
  id: '10000000-0000-4000-8000-000000000001',
  code: 'SHP-ORIGIN',
  name: 'Origin terminal',
  nodeType: NodeType.icd,
  province: 'Bac Ninh',
};
const destination = {
  id: '10000000-0000-4000-8000-000000000002',
  code: 'SHP-DEST',
  name: 'Destination port',
  nodeType: NodeType.seaport,
  province: 'Hai Phong',
};
const shipment = {
  id: '50000000-0000-4000-8000-000000000001',
  referenceCode: 'SHP-REF-01',
  originNodeId: origin.id,
  destinationNodeId: destination.id,
  containers20ft: 2,
  containers40ft: 3,
  readyAt: new Date('2026-12-01T00:00:00.000Z'),
  cutoffAt: new Date('2026-12-02T00:00:00.000Z'),
  dataLabel: DataLabel.synthetic,
  sourceName: 'shipments-unit-test',
  sourceUrl: null,
  sourceRetrievedAt: null,
  createdAt: new Date('2026-11-21T00:00:00.000Z'),
  updatedAt: new Date('2026-11-21T00:00:00.000Z'),
  originNode: origin,
  destinationNode: destination,
};

describe('ShipmentsService', () => {
  let prisma: {
    loHang: {
      findMany: jest.Mock;
      count: jest.Mock;
      findUnique: jest.Mock;
      create: jest.Mock;
      update: jest.Mock;
      delete: jest.Mock;
      aggregate: jest.Mock;
    };
    diemNut: { findMany: jest.Mock };
    $transaction: jest.Mock;
    $queryRaw: jest.Mock;
  };
  let service: ShipmentsService;

  beforeEach(() => {
    prisma = {
      loHang: {
        findMany: jest.fn(),
        count: jest.fn(),
        findUnique: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
        delete: jest.fn(),
        aggregate: jest.fn().mockResolvedValue({
          _sum: { containers20ft: null, containers40ft: null },
        }),
      },
      diemNut: { findMany: jest.fn() },
      $transaction: jest.fn((ops: Array<Promise<unknown>>) => Promise.all(ops)),
      $queryRaw: jest.fn().mockResolvedValue([{ bound: false }]),
    };
    service = new ShipmentsService(prisma as unknown as PrismaService);
  });

  it('lists with stable pagination, search and supported filters', async () => {
    prisma.loHang.findMany.mockResolvedValueOnce([shipment]);
    prisma.loHang.count.mockResolvedValueOnce(21);
    prisma.loHang.aggregate.mockResolvedValueOnce({
      _sum: { containers20ft: 33, containers40ft: 20 },
    });
    const query = Object.assign(new ListShipmentsQueryDto(), {
      page: 2,
      limit: 10,
      q: 'shp',
      originNodeId: origin.id,
      destinationNodeId: destination.id,
      dataLabel: DataLabel.synthetic,
    });

    const result = await service.findAll(query);

    expect(result.data[0]).toMatchObject({
      containerCount: 5,
      teuTotal: 8,
      originNode: origin,
      destinationNode: destination,
    });
    // Filter totals cover every matching row, not only the returned page.
    expect(result.meta).toEqual({
      page: 2,
      limit: 10,
      total: 21,
      totalPages: 3,
      filteredTotals: {
        containers20ft: 33,
        containers40ft: 20,
        containerCount: 53,
        teuTotal: 73,
      },
    });
    const aggregate = prisma.loHang.aggregate.mock.calls as unknown as Array<
      [Prisma.LoHangAggregateArgs]
    >;
    expect(aggregate[0][0].where).toEqual(
      (prisma.loHang.findMany.mock.calls[0] as [Prisma.LoHangFindManyArgs])[0]
        .where,
    );
    const calls = prisma.loHang.findMany.mock.calls as unknown as Array<
      [Prisma.LoHangFindManyArgs]
    >;
    expect(calls[0][0]).toMatchObject({
      skip: 10,
      take: 10,
      orderBy: [{ cutoffAt: 'asc' }, { referenceCode: 'asc' }, { id: 'asc' }],
      where: {
        originNodeId: origin.id,
        destinationNodeId: destination.id,
        dataLabel: DataLabel.synthetic,
      },
    });
    expect(JSON.stringify(calls[0][0].where?.OR)).toContain('shp');
  });

  it('rejects unsafe pagination offsets', async () => {
    await expect(
      service.findAll(
        Object.assign(new ListShipmentsQueryDto(), {
          page: Number.MAX_SAFE_INTEGER,
          limit: 100,
        }),
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.loHang.findMany).not.toHaveBeenCalled();
  });

  it('returns detail with derived container count and TEU', async () => {
    prisma.loHang.findUnique.mockResolvedValueOnce(shipment);
    await expect(service.findOne(shipment.id)).resolves.toMatchObject({
      containers20ft: 2,
      containers40ft: 3,
      containerCount: 5,
      teuTotal: 8,
    });
  });

  it('returns 404 for a missing shipment', async () => {
    prisma.loHang.findUnique.mockResolvedValueOnce(null);
    await expect(service.findOne(shipment.id)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('creates shipment through existing location relations and derives TEU', async () => {
    prisma.diemNut.findMany.mockResolvedValueOnce([
      { id: origin.id, isActive: false, tv2Provenance: null },
      { id: destination.id, isActive: false, tv2Provenance: null },
    ]);
    prisma.loHang.create.mockResolvedValueOnce(shipment);
    const input = {
      referenceCode: shipment.referenceCode,
      originNodeId: origin.id,
      destinationNodeId: destination.id,
      containers20ft: 2,
      containers40ft: 3,
      readyAt: '2026-12-01T00:00:00.000Z',
      cutoffAt: '2026-12-02T00:00:00.000Z',
      dataLabel: DataLabel.synthetic,
      sourceName: 'shipments-unit-test',
    } as CreateShipmentDto;

    await expect(service.create(input)).resolves.toMatchObject({ teuTotal: 8 });
    const calls = prisma.loHang.create.mock.calls as unknown as Array<
      [Prisma.LoHangCreateArgs]
    >;
    expect(calls[0][0].data).toMatchObject({
      originNode: { connect: { id: origin.id } },
      destinationNode: { connect: { id: destination.id } },
      containers20ft: 2,
      containers40ft: 3,
    });
  });

  it('rejects missing or identical endpoints before insert', async () => {
    prisma.diemNut.findMany.mockResolvedValueOnce([
      { id: destination.id, isActive: true },
    ]);
    await expect(
      service.create({
        originNodeId: origin.id,
        destinationNodeId: destination.id,
        containers20ft: 1,
        containers40ft: 0,
        readyAt: '2026-12-01T00:00:00.000Z',
        cutoffAt: '2026-12-02T00:00:00.000Z',
      } as CreateShipmentDto),
    ).rejects.toThrow('Origin location not found.');

    await expect(
      service.create({
        originNodeId: origin.id,
        destinationNodeId: origin.id,
      } as CreateShipmentDto),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.loHang.create).not.toHaveBeenCalled();
  });

  it('rejects unverified TV2 research locations before creating a shipment', async () => {
    prisma.diemNut.findMany.mockResolvedValueOnce([
      {
        id: origin.id,
        tv2Provenance: {
          verificationStatus: 'PENDING',
          fieldVerified: false,
          logisticsReady: false,
        },
      },
      { id: destination.id, tv2Provenance: null },
    ]);

    await expect(
      service.create({
        originNodeId: origin.id,
        destinationNodeId: destination.id,
        containers20ft: 1,
        containers40ft: 0,
        readyAt: '2026-12-01T00:00:00.000Z',
        cutoffAt: '2026-12-02T00:00:00.000Z',
        dataLabel: DataLabel.synthetic,
        sourceName: 'shipments-unit-test',
      }),
    ).rejects.toThrow(
      'Origin TV2 research location is not verified and logistics-ready.',
    );
    expect(prisma.loHang.create).not.toHaveBeenCalled();
  });

  it.each([
    [0, 0],
    [-1, 1],
    [1.5, 1],
    [2_147_483_648, 0],
  ])('rejects invalid container counts %s / %s', async (count20, count40) => {
    await expect(
      service.create({
        originNodeId: origin.id,
        destinationNodeId: destination.id,
        containers20ft: count20,
        containers40ft: count40,
        readyAt: '2026-12-01T00:00:00.000Z',
        cutoffAt: '2026-12-02T00:00:00.000Z',
      } as CreateShipmentDto),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects invalid time windows and allows partial quantity updates', async () => {
    await expect(
      service.create({
        originNodeId: origin.id,
        destinationNodeId: destination.id,
        containers20ft: 1,
        containers40ft: 0,
        readyAt: '2026-12-02T00:00:00.000Z',
        cutoffAt: '2026-12-01T00:00:00.000Z',
      } as CreateShipmentDto),
    ).rejects.toBeInstanceOf(BadRequestException);

    prisma.loHang.findUnique.mockResolvedValueOnce({
      originNodeId: origin.id,
      destinationNodeId: destination.id,
      containers20ft: 2,
      containers40ft: 3,
      readyAt: shipment.readyAt,
      cutoffAt: shipment.cutoffAt,
    });
    prisma.diemNut.findMany.mockResolvedValueOnce([
      { id: origin.id, isActive: true },
      { id: destination.id, isActive: true },
    ]);
    prisma.loHang.update.mockResolvedValueOnce({
      ...shipment,
      containers20ft: 0,
      containers40ft: 3,
    });
    await expect(
      service.update(shipment.id, { containers20ft: 0 }),
    ).resolves.toMatchObject({ containerCount: 3, teuTotal: 6 });
  });

  it('rejects an update that would violate the nonempty shipment check', async () => {
    prisma.loHang.findUnique.mockResolvedValueOnce({
      originNodeId: origin.id,
      destinationNodeId: destination.id,
      containers20ft: 1,
      containers40ft: 0,
      readyAt: shipment.readyAt,
      cutoffAt: shipment.cutoffAt,
    });
    await expect(
      service.update(shipment.id, { containers20ft: 0 }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.loHang.update).not.toHaveBeenCalled();
  });

  it('maps FK restriction, driver FK errors and missing records', async () => {
    prisma.loHang.delete.mockRejectedValueOnce({ code: 'P2025' });
    await expect(service.remove(shipment.id)).rejects.toBeInstanceOf(
      NotFoundException,
    );
    prisma.loHang.delete.mockRejectedValueOnce({
      code: 'P2003',
      meta: { field_name: 'phan_bo_lo_hang_id_fkey' },
    });
    await expect(service.remove(shipment.id)).rejects.toBeInstanceOf(
      ConflictException,
    );
    prisma.loHang.delete.mockRejectedValueOnce({
      cause: { driverAdapterError: { cause: { originalCode: '23503' } } },
    });
    await expect(service.remove(shipment.id)).rejects.toBeInstanceOf(
      ConflictException,
    );
  });

  it('refuses to change or delete a research-bound shipment (D10)', async () => {
    prisma.$queryRaw.mockResolvedValue([{ bound: true }]);
    await expect(
      service.update(shipment.id, { containers20ft: 1 }),
    ).rejects.toMatchObject({
      response: { code: 'RESEARCH_SHIPMENT_IMMUTABLE' },
    });
    await expect(service.remove(shipment.id)).rejects.toMatchObject({
      response: { code: 'RESEARCH_SHIPMENT_IMMUTABLE' },
    });
    expect(prisma.loHang.update).not.toHaveBeenCalled();
    expect(prisma.loHang.delete).not.toHaveBeenCalled();
  });
});
