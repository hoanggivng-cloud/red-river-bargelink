import type { BusinessDb } from '../auth/business-write-audit.service';
import { assertShipmentNotResearchBound } from '../common/research-protection';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CreateShipmentDto } from './dto/create-shipment.dto';
import { ListShipmentsQueryDto } from './dto/list-shipments-query.dto';
import { UpdateShipmentDto } from './dto/update-shipment.dto';

const POSTGRES_INTEGER_MAX = 2_147_483_647;

function isEligibleTv2Location(
  provenance: Prisma.JsonValue | null | undefined,
) {
  if (provenance === null || provenance === undefined) return true;
  if (typeof provenance !== 'object' || Array.isArray(provenance)) return false;
  return (
    provenance.verificationStatus !== 'PENDING' &&
    provenance.fieldVerified === true &&
    provenance.logisticsReady === true
  );
}

const shipmentLocationSelect = {
  id: true,
  code: true,
  name: true,
  nodeType: true,
  province: true,
} satisfies Prisma.DiemNutSelect;

const shipmentRelations = {
  originNode: { select: shipmentLocationSelect },
  destinationNode: { select: shipmentLocationSelect },
} satisfies Prisma.LoHangInclude;

type ShipmentWithLocations = Prisma.LoHangGetPayload<{
  include: typeof shipmentRelations;
}>;

type Operation = 'create' | 'update' | 'delete';

@Injectable()
export class ShipmentsService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll(query: ListShipmentsQueryDto) {
    const skip = (query.page - 1) * query.limit;
    if (!Number.isSafeInteger(skip)) {
      throw new BadRequestException('Pagination offset is too large.');
    }

    const search = query.q?.trim();
    const where: Prisma.LoHangWhereInput = {
      ...(query.originNodeId ? { originNodeId: query.originNodeId } : {}),
      ...(query.destinationNodeId
        ? { destinationNodeId: query.destinationNodeId }
        : {}),
      ...(query.dataLabel ? { dataLabel: query.dataLabel } : {}),
      ...(search
        ? {
            OR: [
              { referenceCode: { contains: search, mode: 'insensitive' } },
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

    const [shipments, total, sums] = await this.prisma.$transaction([
      this.prisma.loHang.findMany({
        where,
        include: shipmentRelations,
        orderBy: [{ cutoffAt: 'asc' }, { referenceCode: 'asc' }, { id: 'asc' }],
        skip,
        take: query.limit,
      }),
      this.prisma.loHang.count({ where }),
      this.prisma.loHang.aggregate({
        where,
        _sum: { containers20ft: true, containers40ft: true },
      }),
    ]);
    // Totals over every row matching the filter (all pages), not the page.
    const containers20ft = sums._sum.containers20ft ?? 0;
    const containers40ft = sums._sum.containers40ft ?? 0;

    return {
      data: shipments.map((shipment) => this.serialize(shipment)),
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.ceil(total / query.limit),
        filteredTotals: {
          containers20ft,
          containers40ft,
          containerCount: containers20ft + containers40ft,
          teuTotal: containers20ft + 2 * containers40ft,
        },
      },
    };
  }

  async findOne(id: string) {
    const shipment = await this.prisma.loHang.findUnique({
      where: { id },
      include: shipmentRelations,
    });
    if (!shipment) throw new NotFoundException('Shipment not found.');
    return this.serialize(shipment);
  }

  async create(input: CreateShipmentDto, db: BusinessDb = this.prisma) {
    this.validateDistinctEndpoints(input.originNodeId, input.destinationNodeId);
    this.validateContainerCounts(input.containers20ft, input.containers40ft);
    const readyAt = new Date(input.readyAt);
    const cutoffAt = new Date(input.cutoffAt);
    this.validateTimeWindow(readyAt, cutoffAt);
    await this.assertNodesExist(input.originNodeId, input.destinationNodeId);

    try {
      const shipment = await db.loHang.create({
        data: {
          referenceCode: input.referenceCode,
          originNode: { connect: { id: input.originNodeId } },
          destinationNode: { connect: { id: input.destinationNodeId } },
          containers20ft: input.containers20ft,
          containers40ft: input.containers40ft,
          readyAt,
          cutoffAt,
          dataLabel: input.dataLabel,
          sourceName: input.sourceName,
          sourceUrl: input.sourceUrl,
          sourceRetrievedAt: input.sourceRetrievedAt
            ? new Date(input.sourceRetrievedAt)
            : input.sourceRetrievedAt,
        },
        include: shipmentRelations,
      });
      return this.serialize(shipment);
    } catch (error) {
      this.throwMappedDatabaseError(error, 'create');
    }
  }

  async update(
    id: string,
    input: UpdateShipmentDto,
    db: BusinessDb = this.prisma,
  ) {
    this.validateUpdateInput(input);
    await assertShipmentNotResearchBound(db, id);

    const current = await db.loHang.findUnique({
      where: { id },
      select: {
        originNodeId: true,
        destinationNodeId: true,
        containers20ft: true,
        containers40ft: true,
        readyAt: true,
        cutoffAt: true,
      },
    });
    if (!current) throw new NotFoundException('Shipment not found.');

    const originNodeId = input.originNodeId ?? current.originNodeId;
    const destinationNodeId =
      input.destinationNodeId ?? current.destinationNodeId;
    const containers20ft = input.containers20ft ?? current.containers20ft;
    const containers40ft = input.containers40ft ?? current.containers40ft;
    const readyAt = input.readyAt ? new Date(input.readyAt) : current.readyAt;
    const cutoffAt = input.cutoffAt
      ? new Date(input.cutoffAt)
      : current.cutoffAt;

    this.validateDistinctEndpoints(originNodeId, destinationNodeId);
    this.validateContainerCounts(containers20ft, containers40ft);
    this.validateTimeWindow(readyAt, cutoffAt);
    await this.assertNodesExist(originNodeId, destinationNodeId);

    const data: Prisma.LoHangUpdateInput = {};
    if (input.referenceCode !== undefined) {
      data.referenceCode = input.referenceCode;
    }
    if (input.originNodeId !== undefined) {
      data.originNode = { connect: { id: input.originNodeId } };
    }
    if (input.destinationNodeId !== undefined) {
      data.destinationNode = { connect: { id: input.destinationNodeId } };
    }
    if (input.containers20ft !== undefined) {
      data.containers20ft = input.containers20ft;
    }
    if (input.containers40ft !== undefined) {
      data.containers40ft = input.containers40ft;
    }
    if (input.readyAt !== undefined) data.readyAt = readyAt;
    if (input.cutoffAt !== undefined) data.cutoffAt = cutoffAt;
    if (input.dataLabel !== undefined) data.dataLabel = input.dataLabel;
    if (input.sourceName !== undefined) data.sourceName = input.sourceName;
    if (input.sourceUrl !== undefined) data.sourceUrl = input.sourceUrl;
    if (input.sourceRetrievedAt !== undefined) {
      data.sourceRetrievedAt = input.sourceRetrievedAt
        ? new Date(input.sourceRetrievedAt)
        : null;
    }
    if (!Object.keys(data).length) {
      throw new BadRequestException('At least one field must be provided.');
    }

    try {
      const shipment = await db.loHang.update({
        where: { id },
        data,
        include: shipmentRelations,
      });
      return this.serialize(shipment);
    } catch (error) {
      this.throwMappedDatabaseError(error, 'update');
    }
  }

  async remove(id: string, db: BusinessDb = this.prisma): Promise<void> {
    await assertShipmentNotResearchBound(db, id);
    try {
      await db.loHang.delete({ where: { id } });
    } catch (error) {
      this.throwMappedDatabaseError(error, 'delete');
    }
  }

  private serialize(shipment: ShipmentWithLocations) {
    const containerCount = shipment.containers20ft + shipment.containers40ft;
    return {
      ...shipment,
      containerCount,
      teuTotal: shipment.containers20ft + 2 * shipment.containers40ft,
    };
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

  private validateContainerCounts(
    containers20ft: number,
    containers40ft: number,
  ): void {
    for (const [field, value] of [
      ['containers20ft', containers20ft],
      ['containers40ft', containers40ft],
    ] as const) {
      if (
        !Number.isInteger(value) ||
        value < 0 ||
        value > POSTGRES_INTEGER_MAX
      ) {
        throw new BadRequestException(
          `${field} must be a non-negative PostgreSQL integer.`,
        );
      }
    }
    if (containers20ft + containers40ft <= 0) {
      throw new BadRequestException(
        'At least one 20 ft or 40 ft container is required.',
      );
    }
  }

  private validateTimeWindow(readyAt: Date, cutoffAt: Date): void {
    if (
      !Number.isFinite(readyAt.getTime()) ||
      !Number.isFinite(cutoffAt.getTime())
    ) {
      throw new BadRequestException('Shipment timestamps must be valid.');
    }
    if (cutoffAt.getTime() <= readyAt.getTime()) {
      throw new BadRequestException('cutoffAt must be later than readyAt.');
    }
  }

  private async assertNodesExist(
    originNodeId: string,
    destinationNodeId: string,
  ): Promise<void> {
    const nodes = await this.prisma.diemNut.findMany({
      where: { id: { in: [originNodeId, destinationNodeId] } },
      select: { id: true, tv2Provenance: true },
    });
    const found = new Map(
      nodes.map((node) => [node.id, isEligibleTv2Location(node.tv2Provenance)]),
    );
    if (!found.has(originNodeId)) {
      throw new NotFoundException('Origin location not found.');
    }
    if (!found.has(destinationNodeId)) {
      throw new NotFoundException('Destination location not found.');
    }
    if (!found.get(originNodeId)) {
      throw new BadRequestException(
        'Origin TV2 research location is not verified and logistics-ready.',
      );
    }
    if (!found.get(destinationNodeId)) {
      throw new BadRequestException(
        'Destination TV2 research location is not verified and logistics-ready.',
      );
    }
  }

  private validateUpdateInput(input: UpdateShipmentDto): void {
    const requiredFields = [
      'originNodeId',
      'destinationNodeId',
      'containers20ft',
      'containers40ft',
      'readyAt',
      'cutoffAt',
      'dataLabel',
      'sourceName',
    ] as const;
    for (const field of requiredFields) {
      if (Object.hasOwn(input, field) && input[field] === null) {
        throw new BadRequestException(`${field} cannot be null.`);
      }
    }
  }

  private throwMappedDatabaseError(
    error: unknown,
    operation: Operation,
  ): never {
    const codes = this.collectDatabaseCodes(error);
    if (operation === 'delete' && (codes.has('P2003') || codes.has('23503'))) {
      throw new ConflictException(
        'Shipment is referenced by other records and cannot be deleted.',
      );
    }
    if (operation !== 'delete' && (codes.has('P2003') || codes.has('23503'))) {
      throw new NotFoundException('Origin or destination location not found.');
    }
    if (codes.has('P2025')) {
      throw new NotFoundException('Shipment not found.');
    }
    if (
      codes.has('P2000') ||
      codes.has('P2004') ||
      codes.has('22003') ||
      codes.has('23514')
    ) {
      throw new BadRequestException(
        'Shipment data exceeds a database field limit or violates a check constraint.',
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
      if (
        typeof current !== 'object' ||
        current === null ||
        seen.has(current)
      ) {
        continue;
      }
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
