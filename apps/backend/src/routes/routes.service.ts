import type { BusinessDb } from '../auth/business-write-audit.service';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CreateRouteDto } from './dto/create-route.dto';
import { ListRoutesQueryDto } from './dto/list-routes-query.dto';
import { UpdateRouteDto } from './dto/update-route.dto';

const routeLocationSelect = {
  id: true,
  code: true,
  name: true,
  nodeType: true,
  province: true,
} satisfies Prisma.DiemNutSelect;

const routeRelations = {
  originNode: { select: routeLocationSelect },
  destinationNode: { select: routeLocationSelect },
} satisfies Prisma.TuyenInclude;

type RouteWithLocations = Prisma.TuyenGetPayload<{
  include: typeof routeRelations;
}>;

type Operation = 'create' | 'update' | 'delete';

@Injectable()
export class RoutesService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll(query: ListRoutesQueryDto) {
    const skip = (query.page - 1) * query.limit;
    if (!Number.isSafeInteger(skip)) {
      throw new BadRequestException('Pagination offset is too large.');
    }

    const search = query.q?.trim();
    const where: Prisma.TuyenWhereInput = {
      ...(query.mode ? { mode: query.mode } : {}),
      ...(query.dataLabel ? { dataLabel: query.dataLabel } : {}),
      ...(query.originNodeId ? { originNodeId: query.originNodeId } : {}),
      ...(query.destinationNodeId
        ? { destinationNodeId: query.destinationNodeId }
        : {}),
      ...(search
        ? {
            OR: [
              { code: { contains: search, mode: 'insensitive' } },
              {
                originNode: {
                  is: { code: { contains: search, mode: 'insensitive' } },
                },
              },
              {
                originNode: {
                  is: { name: { contains: search, mode: 'insensitive' } },
                },
              },
              {
                destinationNode: {
                  is: { code: { contains: search, mode: 'insensitive' } },
                },
              },
              {
                destinationNode: {
                  is: { name: { contains: search, mode: 'insensitive' } },
                },
              },
            ],
          }
        : {}),
    };

    const [routes, total] = await Promise.all([
      this.prisma.tuyen.findMany({
        where,
        include: routeRelations,
        orderBy: [{ code: 'asc' }, { id: 'asc' }],
        skip,
        take: query.limit,
      }),
      this.prisma.tuyen.count({ where }),
    ]);

    return {
      data: routes.map((route) => this.serialize(route)),
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.ceil(total / query.limit),
      },
    };
  }

  async findOne(id: string) {
    const route = await this.prisma.tuyen.findUnique({
      where: { id },
      include: routeRelations,
    });
    if (!route) throw new NotFoundException('Route not found.');
    return this.serialize(route);
  }

  async create(input: CreateRouteDto, db: BusinessDb = this.prisma) {
    this.validateDistinctEndpoints(input.originNodeId, input.destinationNodeId);
    await this.assertNodesExist(input.originNodeId, input.destinationNodeId);

    try {
      const route = await db.tuyen.create({
        data: {
          code: input.code,
          mode: input.mode,
          distanceKm: input.distanceKm,
          durationHours: input.durationHours,
          dataLabel: input.dataLabel,
          sourceName: input.sourceName,
          sourceUrl: input.sourceUrl,
          sourceRetrievedAt: input.sourceRetrievedAt,
          originNode: { connect: { id: input.originNodeId } },
          destinationNode: { connect: { id: input.destinationNodeId } },
        },
        include: routeRelations,
      });
      return this.serialize(route);
    } catch (error) {
      this.throwMappedDatabaseError(error, 'create');
    }
  }

  async update(
    id: string,
    input: UpdateRouteDto,
    db: BusinessDb = this.prisma,
  ) {
    this.validateUpdateInput(input);

    const current = await db.tuyen.findUnique({
      where: { id },
      select: { originNodeId: true, destinationNodeId: true },
    });
    if (!current) throw new NotFoundException('Route not found.');

    const originNodeId = input.originNodeId ?? current.originNodeId;
    const destinationNodeId =
      input.destinationNodeId ?? current.destinationNodeId;
    this.validateDistinctEndpoints(originNodeId, destinationNodeId);
    await this.assertNodesExist(originNodeId, destinationNodeId);

    const data: Prisma.TuyenUpdateInput = {};
    if (input.code !== undefined) data.code = input.code;
    if (input.mode !== undefined) data.mode = input.mode;
    if (input.distanceKm !== undefined) data.distanceKm = input.distanceKm;
    if (input.durationHours !== undefined)
      data.durationHours = input.durationHours;
    if (input.dataLabel !== undefined) data.dataLabel = input.dataLabel;
    if (input.sourceName !== undefined) data.sourceName = input.sourceName;
    if (input.sourceUrl !== undefined) data.sourceUrl = input.sourceUrl;
    if (input.sourceRetrievedAt !== undefined)
      data.sourceRetrievedAt = input.sourceRetrievedAt;
    if (input.originNodeId !== undefined) {
      data.originNode = { connect: { id: input.originNodeId } };
    }
    if (input.destinationNodeId !== undefined) {
      data.destinationNode = { connect: { id: input.destinationNodeId } };
    }
    if (!Object.keys(data).length) {
      throw new BadRequestException('At least one field must be provided.');
    }

    try {
      const route = await db.tuyen.update({
        where: { id },
        data,
        include: routeRelations,
      });
      return this.serialize(route);
    } catch (error) {
      this.throwMappedDatabaseError(error, 'update');
    }
  }

  async remove(id: string, db: BusinessDb = this.prisma): Promise<void> {
    try {
      await db.tuyen.delete({ where: { id } });
    } catch (error) {
      this.throwMappedDatabaseError(error, 'delete');
    }
  }

  private serialize(route: RouteWithLocations) {
    return {
      ...route,
      distanceKm: route.distanceKm?.toNumber() ?? null,
      durationHours: route.durationHours?.toNumber() ?? null,
    };
  }

  private async assertNodesExist(
    originNodeId: string,
    destinationNodeId: string,
  ): Promise<void> {
    const nodes = await this.prisma.diemNut.findMany({
      where: { id: { in: [originNodeId, destinationNodeId] } },
      select: { id: true },
    });
    const found = new Set(nodes.map((node) => node.id));
    if (!found.has(originNodeId)) {
      throw new NotFoundException('Origin location not found.');
    }
    if (!found.has(destinationNodeId)) {
      throw new NotFoundException('Destination location not found.');
    }
  }

  private validateDistinctEndpoints(
    originNodeId: string,
    destinationNodeId: string,
  ): void {
    if (originNodeId === destinationNodeId) {
      throw new BadRequestException(
        'Origin and destination locations must be different.',
      );
    }
  }

  private validateUpdateInput(input: UpdateRouteDto): void {
    const nonNullableFields = [
      'code',
      'originNodeId',
      'destinationNodeId',
      'mode',
      'dataLabel',
      'sourceName',
    ] as const;
    for (const field of nonNullableFields) {
      if (Object.hasOwn(input, field) && input[field] === null) {
        throw new BadRequestException(`${field} cannot be null.`);
      }
    }
  }

  private throwMappedDatabaseError(
    error: unknown,
    operation: Operation,
  ): never {
    const code = this.getPrismaErrorCode(error);
    if (code === 'P2002') {
      throw new ConflictException('Route code already exists.');
    }
    if (code === 'P2003') {
      if (operation === 'delete') {
        throw new ConflictException(
          'Route is referenced by other records and cannot be deleted.',
        );
      }
      throw new ConflictException(
        'An origin or destination location changed while saving the route.',
      );
    }
    if (code === 'P2025') {
      throw new NotFoundException('Route not found.');
    }
    throw error;
  }

  private getPrismaErrorCode(error: unknown): string | undefined {
    if (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      typeof error.code === 'string'
    ) {
      return error.code;
    }
    return undefined;
  }
}
