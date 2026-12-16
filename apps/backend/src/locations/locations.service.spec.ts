import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { DataLabel, NodeType } from '../generated/prisma/enums';
import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CreateLocationDto } from './dto/create-location.dto';
import { ListLocationsQueryDto } from './dto/list-locations-query.dto';
import { UpdateLocationDto } from './dto/update-location.dto';
import { LocationRecord, LocationsService } from './locations.service';

const record: LocationRecord = {
  id: '8a4f0aa3-df27-4fb7-a135-5139158cb879',
  code: 'TEST-ICD',
  name: 'Test ICD',
  nodeType: NodeType.icd,
  province: 'Bac Ninh',
  address: null,
  longitude: 106.1,
  latitude: 21.1,
  isActive: true,
  dataLabel: DataLabel.synthetic,
  sourceName: 'locations-unit-test',
  sourceUrl: null,
  sourceRetrievedAt: null,
  tv2Provenance: null,
  createdAt: new Date('2026-11-21T00:00:00.000Z'),
  updatedAt: new Date('2026-11-21T00:00:00.000Z'),
};

describe('LocationsService', () => {
  let prisma: { $queryRaw: jest.Mock<Promise<unknown>, [unknown]> };
  let service: LocationsService;

  beforeEach(() => {
    prisma = { $queryRaw: jest.fn<Promise<unknown>, [unknown]>() };
    service = new LocationsService(prisma as unknown as PrismaService);
  });

  it('lists locations with stable pagination and total metadata', async () => {
    prisma.$queryRaw
      .mockResolvedValueOnce([record])
      .mockResolvedValueOnce([{ total: 21n }]);

    const result = await service.findAll(
      Object.assign(new ListLocationsQueryDto(), { page: 2, limit: 10 }),
    );

    expect(result).toEqual({
      data: [record],
      meta: { page: 2, limit: 10, total: 21, totalPages: 3 },
    });
    const dataQuery = prisma.$queryRaw.mock.calls[0]?.[0] as Prisma.Sql;
    expect(dataQuery.sql).toContain('ORDER BY "ten" ASC, "id" ASC');
    expect(dataQuery.sql).toContain('LIMIT ?');
    expect(dataQuery.sql).toContain('OFFSET ?');
  });

  it('adds search and node type filters as bound query values', async () => {
    prisma.$queryRaw
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ total: 0n }]);

    await service.findAll(
      Object.assign(new ListLocationsQueryDto(), {
        q: '  icd  ',
        nodeType: NodeType.icd,
      }),
    );

    const dataQuery = prisma.$queryRaw.mock.calls[0]?.[0] as Prisma.Sql;
    expect(dataQuery.sql).toContain('STRPOS(LOWER("ma")');
    expect(dataQuery.sql).toContain('"loai" =');
    expect(dataQuery.values).toContain('icd');
  });

  it('rejects an unsafe pagination offset', async () => {
    await expect(
      service.findAll(
        Object.assign(new ListLocationsQueryDto(), {
          page: Number.MAX_SAFE_INTEGER,
          limit: 100,
        }),
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.$queryRaw).not.toHaveBeenCalled();
  });

  it('returns 404 when the requested location does not exist', async () => {
    prisma.$queryRaw.mockResolvedValueOnce([]);
    await expect(service.findOne(record.id)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('creates a point using longitude first and parameterized SQL', async () => {
    prisma.$queryRaw.mockResolvedValueOnce([record]);

    const input = {
      code: record.code,
      name: record.name,
      nodeType: NodeType.icd,
      longitude: 106.1,
      latitude: 21.1,
      dataLabel: DataLabel.synthetic,
      sourceName: 'locations-unit-test',
    } as CreateLocationDto;
    await expect(service.create(input)).resolves.toEqual(record);

    const insert = prisma.$queryRaw.mock.calls[0]?.[0] as Prisma.Sql;
    expect(insert.sql).toContain('"id", "ma", "ten"');
    expect(insert.values[0]).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
    );
    expect(insert.sql).toContain('ST_SetSRID(ST_MakePoint');
    expect(insert.values).toContain(106.1);
    expect(insert.values).toContain(21.1);
    expect(insert.sql).not.toContain('106.1');
  });

  it('maps a duplicate code to HTTP 409', async () => {
    prisma.$queryRaw.mockRejectedValueOnce({
      code: 'P2010',
      meta: {
        driverAdapterError: {
          cause: {
            originalCode: '23505',
          },
        },
      },
    });
    const input = {
      code: record.code,
      name: record.name,
      nodeType: NodeType.icd,
      longitude: 106.1,
      latitude: 21.1,
      dataLabel: DataLabel.synthetic,
      sourceName: 'locations-unit-test',
    } as CreateLocationDto;

    await expect(service.create(input)).rejects.toBeInstanceOf(
      ConflictException,
    );
  });

  it('requires both coordinates when updating a point', async () => {
    await expect(
      service.update(record.id, { longitude: 106 }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.$queryRaw).not.toHaveBeenCalled();
  });

  it('allows null for nullable fields and binds coordinate changes', async () => {
    prisma.$queryRaw.mockResolvedValueOnce([{ tv2: false, research: false }]);
    prisma.$queryRaw.mockResolvedValueOnce([record]);
    await service.update(record.id, {
      longitude: 107,
      latitude: 22,
      province: null,
    });

    const update = prisma.$queryRaw.mock.calls[1]?.[0] as Prisma.Sql;
    expect(update.sql).toContain('ST_SetSRID(ST_MakePoint');
    expect(update.sql).toContain('"cap_nhat_luc" = CURRENT_TIMESTAMP');
    expect(update.values).toContain(107);
    expect(update.values).toContain(22);
    expect(update.values).toContain(null);
  });

  it('rejects an empty update', async () => {
    await expect(
      service.update(record.id, new UpdateLocationDto()),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.$queryRaw).not.toHaveBeenCalled();
  });

  it('returns 404 when deleting a missing location', async () => {
    prisma.$queryRaw.mockResolvedValueOnce([]);
    prisma.$queryRaw.mockResolvedValueOnce([]);
    await expect(service.remove(record.id)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('maps an FK violation on delete to HTTP 409', async () => {
    prisma.$queryRaw.mockResolvedValueOnce([{ tv2: false, research: false }]);
    prisma.$queryRaw.mockRejectedValueOnce({
      code: 'P2010',
      meta: {
        driverAdapterError: {
          cause: {
            originalCode: '23503',
          },
        },
      },
    });
    await expect(service.remove(record.id)).rejects.toBeInstanceOf(
      ConflictException,
    );
  });

  it('refuses to edit or delete TV2-provenance and research-bound locations (D10)', async () => {
    prisma.$queryRaw.mockResolvedValueOnce([{ tv2: true, research: false }]);
    await expect(
      service.update(record.id, { name: 'renamed' }),
    ).rejects.toMatchObject({
      response: { code: 'LOCATION_TV2_PROVENANCE_IMMUTABLE' },
    });
    prisma.$queryRaw.mockResolvedValueOnce([{ tv2: false, research: true }]);
    await expect(service.remove(record.id)).rejects.toMatchObject({
      response: { code: 'LOCATION_RESEARCH_BOUND_IMMUTABLE' },
    });
    expect(prisma.$queryRaw).toHaveBeenCalledTimes(2);
  });
});
