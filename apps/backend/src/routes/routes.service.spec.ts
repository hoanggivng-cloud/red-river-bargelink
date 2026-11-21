import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '../generated/prisma/client';
import { DataLabel, NodeType, TransportMode } from '../generated/prisma/enums';
import { PrismaService } from '../prisma/prisma.service';
import { CreateRouteDto } from './dto/create-route.dto';
import { ListRoutesQueryDto } from './dto/list-routes-query.dto';
import { UpdateRouteDto } from './dto/update-route.dto';
import { RoutesService } from './routes.service';

const originNode = {
  id: '10000000-0000-4000-8000-000000000001',
  code: 'TEST-ORIGIN',
  name: 'Test origin',
  nodeType: NodeType.industrial_cluster,
  province: 'Bac Ninh',
};
const destinationNode = {
  id: '10000000-0000-4000-8000-000000000002',
  code: 'TEST-DEST',
  name: 'Test destination',
  nodeType: NodeType.seaport,
  province: 'Hai Phong',
};
const route = {
  id: '20000000-0000-4000-8000-000000000001',
  code: 'TEST-ROAD',
  originNodeId: originNode.id,
  destinationNodeId: destinationNode.id,
  mode: TransportMode.road,
  distanceKm: new Prisma.Decimal('42.50'),
  durationHours: new Prisma.Decimal('1.25'),
  dataLabel: DataLabel.synthetic,
  sourceName: 'routes-unit-test',
  sourceUrl: null,
  sourceRetrievedAt: null,
  createdAt: new Date('2026-11-21T00:00:00.000Z'),
  updatedAt: new Date('2026-11-21T00:00:00.000Z'),
  originNode,
  destinationNode,
};

describe('RoutesService', () => {
  let prisma: {
    tuyen: {
      findMany: jest.Mock;
      count: jest.Mock;
      findUnique: jest.Mock;
      create: jest.Mock;
      update: jest.Mock;
      delete: jest.Mock;
    };
    diemNut: { findMany: jest.Mock };
  };
  let service: RoutesService;

  beforeEach(() => {
    prisma = {
      tuyen: {
        findMany: jest.fn(),
        count: jest.fn(),
        findUnique: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
        delete: jest.fn(),
      },
      diemNut: { findMany: jest.fn() },
    };
    service = new RoutesService(prisma as unknown as PrismaService);
  });

  it('lists routes with stable pagination, filters and numeric serialization', async () => {
    prisma.tuyen.findMany.mockResolvedValueOnce([route]);
    prisma.tuyen.count.mockResolvedValueOnce(21);
    const query = Object.assign(new ListRoutesQueryDto(), {
      page: 2,
      limit: 10,
      mode: TransportMode.road,
      dataLabel: DataLabel.synthetic,
      originNodeId: originNode.id,
      destinationNodeId: destinationNode.id,
      q: 'route',
    });

    const result = await service.findAll(query);

    expect(result.data[0]).toMatchObject({
      distanceKm: 42.5,
      durationHours: 1.25,
      originNode,
      destinationNode,
    });
    expect(result.meta).toEqual({
      page: 2,
      limit: 10,
      total: 21,
      totalPages: 3,
    });
    const findManyCalls = prisma.tuyen.findMany.mock.calls as unknown as Array<
      [Prisma.TuyenFindManyArgs]
    >;
    const listArgs = findManyCalls[0][0];
    expect(listArgs).toMatchObject({
      skip: 10,
      take: 10,
      orderBy: [{ code: 'asc' }, { id: 'asc' }],
      where: {
        mode: TransportMode.road,
        dataLabel: DataLabel.synthetic,
        originNodeId: originNode.id,
        destinationNodeId: destinationNode.id,
      },
    });
    expect(JSON.stringify(listArgs.where?.OR)).toContain('route');
  });

  it('rejects a pagination offset outside safe integer range', async () => {
    await expect(
      service.findAll(
        Object.assign(new ListRoutesQueryDto(), {
          page: Number.MAX_SAFE_INTEGER,
          limit: 100,
        }),
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.tuyen.findMany).not.toHaveBeenCalled();
  });

  it('returns a route with endpoint locations and decimal numbers', async () => {
    prisma.tuyen.findUnique.mockResolvedValueOnce(route);
    await expect(service.findOne(route.id)).resolves.toMatchObject({
      code: route.code,
      distanceKm: 42.5,
      durationHours: 1.25,
      originNode,
      destinationNode,
    });
  });

  it('returns 404 when a route does not exist', async () => {
    prisma.tuyen.findUnique.mockResolvedValueOnce(null);
    await expect(service.findOne(route.id)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('creates a typed route connected to existing endpoint locations', async () => {
    prisma.diemNut.findMany.mockResolvedValueOnce([
      { id: originNode.id },
      { id: destinationNode.id },
    ]);
    prisma.tuyen.create.mockResolvedValueOnce(route);
    const input = {
      code: route.code,
      originNodeId: originNode.id,
      destinationNodeId: destinationNode.id,
      mode: TransportMode.road,
      distanceKm: 42.5,
      durationHours: 1.25,
      dataLabel: DataLabel.synthetic,
      sourceName: 'routes-unit-test',
    } as unknown as CreateRouteDto;

    await expect(service.create(input)).resolves.toMatchObject({
      distanceKm: 42.5,
      durationHours: 1.25,
    });
    const createCalls = prisma.tuyen.create.mock.calls as unknown as Array<
      [Prisma.TuyenCreateArgs]
    >;
    const createArgs = createCalls[0][0];
    expect(createArgs.data).toMatchObject({
      code: route.code,
      originNode: { connect: { id: originNode.id } },
      destinationNode: { connect: { id: destinationNode.id } },
    });
  });

  it('rejects a missing origin location before creating', async () => {
    prisma.diemNut.findMany.mockResolvedValueOnce([{ id: destinationNode.id }]);
    await expect(
      service.create({
        originNodeId: originNode.id,
        destinationNodeId: destinationNode.id,
      } as CreateRouteDto),
    ).rejects.toThrow('Origin location not found.');
    expect(prisma.tuyen.create).not.toHaveBeenCalled();
  });

  it('rejects identical origin and destination locations', async () => {
    await expect(
      service.create({
        originNodeId: originNode.id,
        destinationNodeId: originNode.id,
      } as CreateRouteDto),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.diemNut.findMany).not.toHaveBeenCalled();
  });

  it('maps duplicate route codes to HTTP 409', async () => {
    prisma.diemNut.findMany.mockResolvedValueOnce([
      { id: originNode.id },
      { id: destinationNode.id },
    ]);
    prisma.tuyen.create.mockRejectedValueOnce({ code: 'P2002' });
    await expect(
      service.create({
        originNodeId: originNode.id,
        destinationNodeId: destinationNode.id,
      } as CreateRouteDto),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('updates partial fields and reconnects an endpoint when requested', async () => {
    prisma.tuyen.findUnique.mockResolvedValueOnce({
      originNodeId: originNode.id,
      destinationNodeId: destinationNode.id,
    });
    prisma.diemNut.findMany.mockResolvedValueOnce([
      { id: originNode.id },
      { id: destinationNode.id },
    ]);
    prisma.tuyen.update.mockResolvedValueOnce({
      ...route,
      distanceKm: null,
    });

    await expect(
      service.update(route.id, {
        distanceKm: null,
        destinationNodeId: destinationNode.id,
      }),
    ).resolves.toMatchObject({ distanceKm: null });
    const updateCalls = prisma.tuyen.update.mock.calls as unknown as Array<
      [Prisma.TuyenUpdateArgs]
    >;
    const updateArgs = updateCalls[0][0];
    expect(updateArgs).toMatchObject({
      where: { id: route.id },
      data: {
        distanceKm: null,
        destinationNode: { connect: { id: destinationNode.id } },
      },
    });
  });

  it('rejects clearing a required foreign key', async () => {
    await expect(
      service.update(route.id, {
        originNodeId: null,
      } as unknown as UpdateRouteDto),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.tuyen.findUnique).not.toHaveBeenCalled();
  });

  it('returns 404 when updating a missing route', async () => {
    prisma.tuyen.findUnique.mockResolvedValueOnce(null);
    await expect(
      service.update(route.id, { code: 'NEW' }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('deletes a route and maps referenced routes to HTTP 409', async () => {
    prisma.tuyen.delete.mockResolvedValueOnce(route);
    await expect(service.remove(route.id)).resolves.toBeUndefined();

    prisma.tuyen.delete.mockRejectedValueOnce({ code: 'P2003' });
    await expect(service.remove(route.id)).rejects.toBeInstanceOf(
      ConflictException,
    );
  });
});
