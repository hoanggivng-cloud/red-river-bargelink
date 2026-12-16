import type { BusinessDb } from '../auth/business-write-audit.service';
import { assertLocationMutable } from '../common/research-protection';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { Prisma } from '../generated/prisma/client';
import { DataLabel, NodeType } from '../generated/prisma/enums';
import { PrismaService } from '../prisma/prisma.service';
import { CreateLocationDto } from './dto/create-location.dto';
import { ListLocationsQueryDto } from './dto/list-locations-query.dto';
import { UpdateLocationDto } from './dto/update-location.dto';

export interface LocationRecord {
  id: string;
  code: string;
  name: string;
  nodeType: NodeType;
  province: string | null;
  address: string | null;
  longitude: number;
  latitude: number;
  isActive: boolean;
  dataLabel: DataLabel;
  sourceName: string;
  sourceUrl: string | null;
  sourceRetrievedAt: Date | null;
  tv2Provenance: Prisma.JsonValue | null;
  createdAt: Date;
  updatedAt: Date;
}

const LOCATION_FIELDS = Prisma.sql`
  "id",
  "ma" AS "code",
  "ten" AS "name",
  "loai" AS "nodeType",
  "tinh_thanh" AS "province",
  "dia_chi" AS "address",
  ST_X("geom") AS "longitude",
  ST_Y("geom") AS "latitude",
  "dang_hoat_dong" AS "isActive",
  "nhan_du_lieu" AS "dataLabel",
  "ten_nguon" AS "sourceName",
  "url_nguon" AS "sourceUrl",
  "lay_nguon_luc" AS "sourceRetrievedAt",
  "tv2_provenance" AS "tv2Provenance",
  "tao_luc" AS "createdAt",
  "cap_nhat_luc" AS "updatedAt"
`;

@Injectable()
export class LocationsService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll(query: ListLocationsQueryDto) {
    const offset = (query.page - 1) * query.limit;
    if (!Number.isSafeInteger(offset)) {
      throw new BadRequestException('Pagination offset is too large.');
    }

    const filters: Prisma.Sql[] = [];
    const search = query.q?.trim();
    if (search) {
      filters.push(
        Prisma.sql`(
          STRPOS(LOWER("ma"), LOWER(${search})) > 0
          OR STRPOS(LOWER("ten"), LOWER(${search})) > 0
        )`,
      );
    }
    if (query.nodeType) {
      filters.push(Prisma.sql`"loai" = ${query.nodeType}::"node_type"`);
    }
    const where = filters.length
      ? Prisma.sql`WHERE ${Prisma.join(filters, ' AND ')}`
      : Prisma.empty;

    const [data, countRows] = await Promise.all([
      this.prisma.$queryRaw<LocationRecord[]>(Prisma.sql`
        SELECT ${LOCATION_FIELDS}
        FROM "diem_nut"
        ${where}
        ORDER BY "ten" ASC, "id" ASC
        LIMIT ${query.limit}
        OFFSET ${offset}
      `),
      this.prisma.$queryRaw<{ total: bigint }[]>(Prisma.sql`
        SELECT COUNT(*) AS "total"
        FROM "diem_nut"
        ${where}
      `),
    ]);
    const total = Number(countRows[0]?.total ?? 0n);

    return {
      data,
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.ceil(total / query.limit),
      },
    };
  }

  async findOne(id: string): Promise<LocationRecord> {
    const rows = await this.prisma.$queryRaw<LocationRecord[]>(Prisma.sql`
      SELECT ${LOCATION_FIELDS}
      FROM "diem_nut"
      WHERE "id" = ${id}::uuid
      LIMIT 1
    `);
    if (!rows[0]) throw new NotFoundException('Location not found.');
    return rows[0];
  }

  async create(
    input: CreateLocationDto,
    db: BusinessDb = this.prisma,
  ): Promise<LocationRecord> {
    try {
      const rows = await db.$queryRaw<LocationRecord[]>(Prisma.sql`
        INSERT INTO "diem_nut" (
          "id", "ma", "ten", "loai", "tinh_thanh", "dia_chi", "geom",
          "dang_hoat_dong", "nhan_du_lieu", "ten_nguon", "url_nguon",
          "lay_nguon_luc"
        ) VALUES (
          ${randomUUID()}::uuid,
          ${input.code},
          ${input.name},
          ${input.nodeType}::"node_type",
          ${input.province ?? null},
          ${input.address ?? null},
          ST_SetSRID(ST_MakePoint(
            ${input.longitude}::double precision,
            ${input.latitude}::double precision
          ), 4326),
          ${input.isActive ?? true},
          ${input.dataLabel}::"data_label",
          ${input.sourceName},
          ${input.sourceUrl ?? null},
          ${input.sourceRetrievedAt ?? null}
        )
        RETURNING ${LOCATION_FIELDS}
      `);
      return rows[0];
    } catch (error) {
      this.throwMappedDatabaseError(error, 'create');
    }
  }

  async update(
    id: string,
    input: UpdateLocationDto,
    db: BusinessDb = this.prisma,
  ): Promise<LocationRecord> {
    this.validateUpdateInput(input);

    const updates: Prisma.Sql[] = [];
    if (input.code !== undefined)
      updates.push(Prisma.sql`"ma" = ${input.code}`);
    if (input.name !== undefined)
      updates.push(Prisma.sql`"ten" = ${input.name}`);
    if (input.nodeType !== undefined)
      updates.push(Prisma.sql`"loai" = ${input.nodeType}::"node_type"`);
    if (input.province !== undefined)
      updates.push(Prisma.sql`"tinh_thanh" = ${input.province}`);
    if (input.address !== undefined)
      updates.push(Prisma.sql`"dia_chi" = ${input.address}`);
    if (input.longitude !== undefined && input.latitude !== undefined) {
      updates.push(Prisma.sql`
        "geom" = ST_SetSRID(ST_MakePoint(
          ${input.longitude}::double precision,
          ${input.latitude}::double precision
        ), 4326)
      `);
    }
    if (input.isActive !== undefined)
      updates.push(Prisma.sql`"dang_hoat_dong" = ${input.isActive}`);
    if (input.dataLabel !== undefined)
      updates.push(
        Prisma.sql`"nhan_du_lieu" = ${input.dataLabel}::"data_label"`,
      );
    if (input.sourceName !== undefined)
      updates.push(Prisma.sql`"ten_nguon" = ${input.sourceName}`);
    if (input.sourceUrl !== undefined)
      updates.push(Prisma.sql`"url_nguon" = ${input.sourceUrl}`);
    if (input.sourceRetrievedAt !== undefined)
      updates.push(Prisma.sql`"lay_nguon_luc" = ${input.sourceRetrievedAt}`);

    if (!updates.length) {
      throw new BadRequestException('At least one field must be provided.');
    }
    await assertLocationMutable(db, id);
    updates.push(Prisma.sql`"cap_nhat_luc" = CURRENT_TIMESTAMP`);

    try {
      const rows = await db.$queryRaw<LocationRecord[]>(Prisma.sql`
        UPDATE "diem_nut"
        SET ${Prisma.join(updates, ', ')}
        WHERE "id" = ${id}::uuid
        RETURNING ${LOCATION_FIELDS}
      `);
      if (!rows[0]) throw new NotFoundException('Location not found.');
      return rows[0];
    } catch (error) {
      if (error instanceof NotFoundException) throw error;
      this.throwMappedDatabaseError(error, 'update');
    }
  }

  async remove(id: string, db: BusinessDb = this.prisma): Promise<void> {
    await assertLocationMutable(db, id);
    try {
      const rows = await db.$queryRaw<{ id: string }[]>(Prisma.sql`
        DELETE FROM "diem_nut"
        WHERE "id" = ${id}::uuid
        RETURNING "id"
      `);
      if (!rows[0]) throw new NotFoundException('Location not found.');
    } catch (error) {
      if (error instanceof NotFoundException) throw error;
      this.throwMappedDatabaseError(error, 'delete');
    }
  }

  private validateUpdateInput(input: UpdateLocationDto): void {
    const nonNullableFields = [
      'code',
      'name',
      'nodeType',
      'longitude',
      'latitude',
      'isActive',
      'dataLabel',
      'sourceName',
    ] as const;
    for (const field of nonNullableFields) {
      if (Object.hasOwn(input, field) && input[field] === null) {
        throw new BadRequestException(`${field} cannot be null.`);
      }
    }

    const hasLongitude = input.longitude !== undefined;
    const hasLatitude = input.latitude !== undefined;
    if (hasLongitude !== hasLatitude) {
      throw new BadRequestException(
        'longitude and latitude must be provided together.',
      );
    }
  }

  private throwMappedDatabaseError(
    error: unknown,
    operation: 'create' | 'update' | 'delete',
  ): never {
    const codes = this.collectDatabaseCodes(error);
    if (codes.has('P2002') || codes.has('23505')) {
      throw new ConflictException('Location code already exists.');
    }
    if (operation === 'delete' && (codes.has('P2003') || codes.has('23503'))) {
      throw new ConflictException(
        'Location is referenced by other records and cannot be deleted.',
      );
    }
    throw error;
  }

  private collectDatabaseCodes(error: unknown): Set<string> {
    const codes = new Set<string>();
    const pending: unknown[] = [error];
    const seen = new Set<object>();

    while (pending.length) {
      const current = pending.pop();
      if (typeof current !== 'object' || current === null || seen.has(current))
        continue;
      seen.add(current);
      const value = current as {
        code?: unknown;
        originalCode?: unknown;
        meta?: unknown;
        cause?: unknown;
        driverAdapterError?: unknown;
      };
      if (typeof value.code === 'string') codes.add(value.code);
      if (typeof value.originalCode === 'string') {
        codes.add(value.originalCode);
      }
      pending.push(value.meta, value.cause, value.driverAdapterError);
    }
    return codes;
  }
}
