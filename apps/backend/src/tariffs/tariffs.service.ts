import type { BusinessDb } from '../auth/business-write-audit.service';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CreateTariffDto } from './dto/create-tariff.dto';
import { ListTariffsQueryDto } from './dto/list-tariffs-query.dto';
import { UpdateTariffDto } from './dto/update-tariff.dto';

const tariffRouteSelect = {
  id: true,
  code: true,
  mode: true,
} satisfies Prisma.TuyenSelect;

const tariffRelations = {
  route: { select: tariffRouteSelect },
} satisfies Prisma.BieuPhiInclude;

type TariffWithRoute = Prisma.BieuPhiGetPayload<{
  include: typeof tariffRelations;
}>;

type TariffTransaction = Prisma.TransactionClient;

type Operation = 'create' | 'update' | 'delete';

@Injectable()
export class TariffsService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll(query: ListTariffsQueryDto) {
    const skip = (query.page - 1) * query.limit;
    if (!Number.isSafeInteger(skip)) {
      throw new BadRequestException('Pagination offset is too large.');
    }

    const search = query.q?.trim();
    const validAt = query.validAt ? new Date(query.validAt) : undefined;
    const where: Prisma.BieuPhiWhereInput = {
      ...(query.mode ? { mode: query.mode } : {}),
      ...(query.feeKind ? { feeKind: query.feeKind } : {}),
      ...(query.basis ? { basis: query.basis } : {}),
      ...(query.dataLabel ? { dataLabel: query.dataLabel } : {}),
      ...(query.routeId ? { routeId: query.routeId } : {}),
      ...(validAt
        ? {
            validFrom: { lte: validAt },
            OR: [{ validTo: null }, { validTo: { gt: validAt } }],
          }
        : {}),
      ...(search
        ? {
            AND: [
              {
                OR: [
                  { code: { contains: search, mode: 'insensitive' } },
                  { name: { contains: search, mode: 'insensitive' } },
                ],
              },
            ],
          }
        : {}),
    };

    const [tariffs, total] = await Promise.all([
      this.prisma.bieuPhi.findMany({
        where,
        include: tariffRelations,
        orderBy: [{ code: 'asc' }, { validFrom: 'desc' }, { id: 'asc' }],
        skip,
        take: query.limit,
      }),
      this.prisma.bieuPhi.count({ where }),
    ]);

    return {
      data: tariffs.map((tariff) => this.serialize(tariff)),
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.ceil(total / query.limit),
      },
    };
  }

  async findOne(id: string) {
    const tariff = await this.prisma.bieuPhi.findUnique({
      where: { id },
      include: tariffRelations,
    });
    if (!tariff) throw new NotFoundException('Tariff not found.');
    return this.serialize(tariff);
  }

  /** Uses the caller's transaction when given; otherwise its own Serializable one. */
  private inTransaction<T>(
    db: BusinessDb | undefined,
    work: (tx: BusinessDb) => Promise<T>,
  ): Promise<T> {
    if (db) return work(db);
    return this.prisma.$transaction(work, {
      isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
    });
  }

  async create(input: CreateTariffDto, db?: BusinessDb) {
    const validFrom = new Date(input.validFrom);
    const validTo = input.validTo ? new Date(input.validTo) : null;
    this.validateInterval(validFrom, validTo);

    try {
      const tariff = await this.inTransaction(db, async (tx) => {
        await this.assertRouteExists(tx, input.routeId);
        await this.assertNoOverlappingInterval(
          tx,
          input.code,
          input.routeId ?? null,
          validFrom,
          validTo ?? null,
        );
        return tx.bieuPhi.create({
          data: {
            code: input.code,
            name: input.name,
            mode: input.mode,
            feeKind: input.feeKind,
            basis: input.basis,
            amountVnd: new Prisma.Decimal(input.amountVnd),
            routeId: input.routeId,
            validFrom,
            validTo,
            dataLabel: input.dataLabel,
            sourceName: input.sourceName,
            sourceUrl: input.sourceUrl,
            sourceRetrievedAt: input.sourceRetrievedAt
              ? new Date(input.sourceRetrievedAt)
              : input.sourceRetrievedAt,
          },
          include: tariffRelations,
        });
      });
      return this.serialize(tariff);
    } catch (error) {
      this.throwMappedDatabaseError(error, 'create');
    }
  }

  async update(id: string, input: UpdateTariffDto, db?: BusinessDb) {
    this.validateUpdateInput(input);

    try {
      const tariff = await this.inTransaction(db, async (tx) => {
        const current = await tx.bieuPhi.findUnique({
          where: { id },
          select: {
            code: true,
            routeId: true,
            validFrom: true,
            validTo: true,
          },
        });
        if (!current) throw new NotFoundException('Tariff not found.');

        const code = input.code ?? current.code;
        const routeId =
          input.routeId !== undefined ? input.routeId : current.routeId;
        const validFrom = input.validFrom
          ? new Date(input.validFrom)
          : current.validFrom;
        const validTo =
          input.validTo !== undefined
            ? input.validTo
              ? new Date(input.validTo)
              : null
            : current.validTo;
        this.validateInterval(validFrom, validTo);
        await this.assertRouteExists(tx, routeId);
        await this.assertNoOverlappingInterval(
          tx,
          code,
          routeId,
          validFrom,
          validTo,
          id,
        );

        const data: Prisma.BieuPhiUpdateInput = {};
        if (input.code !== undefined) data.code = input.code;
        if (input.name !== undefined) data.name = input.name;
        if (input.mode !== undefined) data.mode = input.mode;
        if (input.feeKind !== undefined) data.feeKind = input.feeKind;
        if (input.basis !== undefined) data.basis = input.basis;
        if (input.amountVnd !== undefined) {
          data.amountVnd = new Prisma.Decimal(input.amountVnd);
        }
        if (input.routeId !== undefined) {
          data.route = input.routeId
            ? { connect: { id: input.routeId } }
            : { disconnect: true };
        }
        if (input.validFrom !== undefined) data.validFrom = validFrom;
        if (input.validTo !== undefined) data.validTo = validTo;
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

        return tx.bieuPhi.update({
          where: { id },
          data,
          include: tariffRelations,
        });
      });
      return this.serialize(tariff);
    } catch (error) {
      this.throwMappedDatabaseError(error, 'update');
    }
  }

  async remove(id: string, db: BusinessDb = this.prisma): Promise<void> {
    try {
      await db.bieuPhi.delete({ where: { id } });
    } catch (error) {
      this.throwMappedDatabaseError(error, 'delete');
    }
  }

  private serialize(tariff: TariffWithRoute) {
    return {
      ...tariff,
      amountVnd: tariff.amountVnd.toFixed(0),
    };
  }

  private validateInterval(validFrom: Date, validTo?: Date | null): void {
    if (validTo && validTo.getTime() <= validFrom.getTime()) {
      throw new BadRequestException(
        'validTo must be later than validFrom when provided.',
      );
    }
  }

  private async assertRouteExists(
    tx: TariffTransaction,
    routeId?: string | null,
  ): Promise<void> {
    if (!routeId) return;
    const route = await tx.tuyen.findUnique({
      where: { id: routeId },
      select: { id: true },
    });
    if (!route) throw new NotFoundException('Route not found.');
  }

  private async assertNoOverlappingInterval(
    tx: TariffTransaction,
    code: string,
    routeId: string | null,
    validFrom: Date,
    validTo: Date | null,
    excludeId?: string,
  ): Promise<void> {
    const overlap = await tx.bieuPhi.findFirst({
      where: {
        code,
        routeId,
        ...(excludeId ? { id: { not: excludeId } } : {}),
        ...(validTo ? { validFrom: { lt: validTo } } : {}),
        OR: [{ validTo: null }, { validTo: { gt: validFrom } }],
      },
      select: { id: true },
    });
    if (overlap) {
      throw new ConflictException(
        'Tariff validity interval overlaps another tariff with the same code and route scope.',
      );
    }
  }

  private validateUpdateInput(input: UpdateTariffDto): void {
    const requiredFields = [
      'code',
      'name',
      'mode',
      'feeKind',
      'basis',
      'amountVnd',
      'validFrom',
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
    const code = this.getPrismaErrorCode(error);
    if (code === 'P2002') {
      throw new ConflictException(
        'A tariff with this code and effective start already exists.',
      );
    }
    if (code === 'P2003') {
      if (operation === 'delete') {
        throw new ConflictException(
          'Tariff is referenced by other records and cannot be deleted.',
        );
      }
      throw new NotFoundException('Route not found.');
    }
    if (code === 'P2025') {
      throw new NotFoundException('Tariff not found.');
    }
    if (code === 'P2034') {
      throw new ConflictException(
        'Tariff changed concurrently; retry the request.',
      );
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
