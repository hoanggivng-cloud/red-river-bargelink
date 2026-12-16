import {
  BadRequestException,
  ConflictException,
  Injectable,
} from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { randomUUID } from 'node:crypto';
import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CreateLocationDto } from '../locations/dto/create-location.dto';
import { CreateRouteDto } from '../routes/dto/create-route.dto';
import { CreateTariffDto } from '../tariffs/dto/create-tariff.dto';
import { CreateShipmentDto } from '../shipments/dto/create-shipment.dto';
import { ImportedRow, readWorkbook } from './excel-reader';

export interface ImportCounts {
  totalRows: number;
  rowCounts: Record<'Locations' | 'Routes' | 'Tariffs' | 'Shipments', number>;
}

export interface ImportIssue {
  sheet: string;
  row: number;
  field: string;
  message: string;
}
type PreparedRow = ImportedRow & { entity: Record<string, unknown> };
const ORDER = ['Locations', 'Routes', 'Tariffs', 'Shipments'];
const cellText = (value: unknown): string =>
  typeof value === 'string'
    ? value
    : typeof value === 'number'
      ? String(value)
      : '';

function isEligibleTv2Location(provenance: unknown): boolean {
  if (provenance === null || provenance === undefined) return true;
  if (typeof provenance !== 'object' || Array.isArray(provenance)) return false;
  const record = provenance as Record<string, unknown>;
  return (
    record.verificationStatus !== 'PENDING' &&
    record.fieldVerified === true &&
    record.logisticsReady === true
  );
}

@Injectable()
export class ExcelImportService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * @param commit runs inside the import transaction after every row was
   * written (authorization re-check and audit); throwing rolls everything back.
   */
  async import(
    buffer: Buffer,
    dryRun: boolean,
    commit?: (
      tx: Prisma.TransactionClient,
      summary: {
        rowCounts: Record<
          'Locations' | 'Routes' | 'Tariffs' | 'Shipments',
          number
        >;
        totalRows: number;
      },
    ) => Promise<void>,
  ) {
    const rows = await readWorkbook(buffer);
    const workbookCounts: ImportCounts = {
      totalRows: rows.length,
      rowCounts: { Locations: 0, Routes: 0, Tariffs: 0, Shipments: 0 },
    };
    for (const row of rows) workbookCounts.rowCounts[row.sheet]++;
    const issues: ImportIssue[] = [];
    const conflicts: ImportIssue[] = [];
    const prepared: PreparedRow[] = [];
    const incomingLocationCodes = new Set(
      rows
        .filter((row) => row.sheet === 'Locations')
        .map((row) => cellText(row.values.code)),
    );
    const incomingRouteCodes = new Set(
      rows
        .filter((row) => row.sheet === 'Routes')
        .map((row) => cellText(row.values.code)),
    );
    const locationCodes = [
      ...new Set(
        rows
          .flatMap((row) =>
            row.sheet === 'Locations'
              ? [cellText(row.values.code)]
              : row.sheet === 'Routes' || row.sheet === 'Shipments'
                ? [
                    cellText(row.values.originCode),
                    cellText(row.values.destinationCode),
                  ]
                : [],
          )
          .filter(Boolean),
      ),
    ];
    const routeCodes = [
      ...new Set(
        rows
          .flatMap((row) =>
            row.sheet === 'Routes'
              ? [cellText(row.values.code)]
              : row.sheet === 'Tariffs' && row.values.routeCode !== null
                ? [cellText(row.values.routeCode)]
                : [],
          )
          .filter(Boolean),
      ),
    ];
    const [existingLocations, existingRoutes] = await Promise.all([
      this.prisma.diemNut.findMany({
        where: { code: { in: locationCodes } },
        select: { code: true, id: true, tv2Provenance: true },
      }),
      this.prisma.tuyen.findMany({
        where: { code: { in: routeCodes } },
        select: { code: true, id: true },
      }),
    ]);
    const locationIds = new Map(
      existingLocations.map((item) => [item.code, item.id]),
    );
    const eligibleLocations = new Map(
      existingLocations.map((item) => [
        item.code,
        isEligibleTv2Location(item.tv2Provenance),
      ]),
    );
    const routeIds = new Map(
      existingRoutes.map((item) => [item.code, item.id]),
    );
    const rowKeys = new Map<string, ImportedRow>();

    const addIssue = (row: ImportedRow, field: string, message: string) =>
      issues.push({ sheet: row.sheet, row: row.row, field, message });
    for (const sheet of ORDER) {
      for (const row of rows.filter((item) => item.sheet === sheet)) {
        const shipmentReference =
          sheet === 'Shipments' ? cellText(row.values.referenceCode) : '';
        const keyField =
          sheet === 'Locations' || sheet === 'Routes'
            ? 'code'
            : sheet === 'Tariffs'
              ? 'code+validFrom'
              : shipmentReference
                ? 'referenceCode'
                : undefined;
        if (keyField) {
          const key =
            sheet === 'Tariffs'
              ? `${cellText(row.values.code)}|${cellText(row.values.validFrom)}`
              : sheet === 'Shipments'
                ? shipmentReference
                : cellText(row.values.code);
          const composite = `${sheet}:${key}`;
          if (rowKeys.has(composite))
            addIssue(
              row,
              keyField,
              'Duplicate key in workbook; existing records are never overwritten.',
            );
          else rowKeys.set(composite, row);
        }
        try {
          const entity = await this.prepare(
            sheet,
            row,
            locationIds,
            routeIds,
            eligibleLocations,
          );
          prepared.push({ ...row, entity });
          if (sheet === 'Locations') {
            locationIds.set(cellText(entity.code), cellText(entity.id));
            eligibleLocations.set(
              cellText(entity.code),
              isEligibleTv2Location(entity.tv2Provenance),
            );
          }
          if (sheet === 'Routes')
            routeIds.set(cellText(entity.code), cellText(entity.id));
        } catch (error) {
          if (error instanceof RowValidationError) issues.push(...error.issues);
          else throw error;
        }
      }
    }

    await this.checkExistingConflicts(
      this.prisma,
      prepared,
      incomingLocationCodes,
      incomingRouteCodes,
      issues,
      conflicts,
    );
    await this.checkTariffOverlaps(this.prisma, prepared, issues);
    if (issues.length)
      throw new ImportValidationException(issues, workbookCounts);
    if (conflicts.length)
      throw new ImportConflictException(conflicts, workbookCounts);

    const counts = { Locations: 0, Routes: 0, Tariffs: 0, Shipments: 0 };
    let activeRow: ImportedRow | undefined;
    if (!dryRun) {
      try {
        await this.prisma.$transaction(
          async (tx) => {
            const transactionIssues: ImportIssue[] = [];
            const transactionConflicts: ImportIssue[] = [];
            await this.checkExistingConflicts(
              tx,
              prepared,
              incomingLocationCodes,
              incomingRouteCodes,
              transactionIssues,
              transactionConflicts,
            );
            await this.checkTariffOverlaps(tx, prepared, transactionIssues);
            if (transactionIssues.length)
              throw new ImportValidationException(
                transactionIssues,
                workbookCounts,
              );
            if (transactionConflicts.length)
              throw new ImportConflictException(
                transactionConflicts,
                workbookCounts,
              );
            for (const item of prepared) {
              activeRow = item;
              const value = item.entity;
              if (item.sheet === 'Locations') {
                await tx.$queryRaw`
                INSERT INTO diem_nut (id, ma, ten, loai, tinh_thanh, dia_chi, geom, dang_hoat_dong, nhan_du_lieu, ten_nguon, url_nguon, lay_nguon_luc)
                VALUES (${value.id}::uuid, ${value.code}, ${value.name}, ${value.nodeType}::node_type, ${value.province}::varchar, ${value.address}::varchar,
                  ST_SetSRID(ST_MakePoint(${value.longitude}::double precision, ${value.latitude}::double precision), 4326),
                  ${value.isActive}, ${value.dataLabel}::data_label, ${value.sourceName}, ${value.sourceUrl}::varchar, ${value.sourceRetrievedAt}::timestamptz)
              `;
              } else if (item.sheet === 'Routes') {
                await tx.tuyen.create({
                  data: value as unknown as Prisma.TuyenCreateInput,
                });
              } else if (item.sheet === 'Tariffs') {
                await tx.bieuPhi.create({
                  data: value as unknown as Prisma.BieuPhiCreateInput,
                });
              } else {
                await tx.loHang.create({
                  data: value as unknown as Prisma.LoHangCreateInput,
                });
              }
              counts[item.sheet]++;
            }
            activeRow = undefined;
            await commit?.(tx, {
              rowCounts: { ...counts },
              totalRows: workbookCounts.totalRows,
            });
          },
          {
            isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
            maxWait: 5000,
            timeout: 30_000,
          },
        );
      } catch (error) {
        const code = this.findPrismaCode(error);
        if (
          code === 'P2002' ||
          code === '23505' ||
          code === 'P2003' ||
          code === '23503' ||
          code === 'P2004' ||
          code === '23514' ||
          code === 'P2034'
        ) {
          throw new ImportConflictException(
            activeRow
              ? [
                  {
                    sheet: activeRow.sheet,
                    row: activeRow.row,
                    field: 'row',
                    message:
                      'Database constraint conflict; no rows were committed.',
                  },
                ]
              : [],
            workbookCounts,
          );
        }
        throw error;
      }
    } else {
      for (const item of prepared) counts[item.sheet]++;
    }
    return {
      dryRun,
      status: dryRun ? 'validated' : 'imported',
      rowCounts: counts,
      totalRows: workbookCounts.totalRows,
      errors: [],
    };
  }

  private async prepare(
    sheet: string,
    row: ImportedRow,
    locations: Map<string, string>,
    routes: Map<string, string>,
    eligibleLocations: Map<string, boolean>,
  ): Promise<Record<string, unknown>> {
    const v = row.values;
    for (const field of [
      'sourceRetrievedAt',
      'validFrom',
      'validTo',
      'readyAt',
      'cutoffAt',
    ]) {
      if (
        field in v &&
        v[field] !== null &&
        (typeof v[field] !== 'string' ||
          !/T.*(?:Z|[+-]\d{2}:\d{2})$/.test(v[field]))
      ) {
        throw new RowValidationError([
          {
            sheet: row.sheet,
            row: row.row,
            field,
            message: 'Use ISO 8601 text with an explicit timezone.',
          },
        ]);
      }
    }
    if (sheet === 'Tariffs' && typeof v.amountVnd !== 'string')
      throw new RowValidationError([
        {
          sheet,
          row: row.row,
          field: 'amountVnd',
          message: 'Enter amountVnd as text digits to preserve VND precision.',
        },
      ]);
    const source = {
      dataLabel: v.dataLabel,
      sourceName: v.sourceName,
      sourceUrl: v.sourceUrl,
      sourceRetrievedAt: v.sourceRetrievedAt,
    };
    let dto: object;
    let entity: Record<string, unknown>;
    if (sheet === 'Locations') {
      dto = plainToInstance(CreateLocationDto, {
        ...v,
        longitude: v.longitude,
        latitude: v.latitude,
      });
      entity = {
        ...v,
        id: randomUUID(),
        isActive: v.isActive ?? true,
        province: v.province ?? null,
        address: v.address ?? null,
        sourceUrl: v.sourceUrl ?? null,
        sourceRetrievedAt: this.dateValue(v.sourceRetrievedAt),
      };
    } else if (sheet === 'Routes') {
      const originCode = cellText(v.originCode);
      const destinationCode = cellText(v.destinationCode);
      const originNodeId = this.locationId(originCode, locations);
      const destinationNodeId = this.locationId(destinationCode, locations);
      if (
        originNodeId &&
        destinationNodeId &&
        originNodeId === destinationNodeId
      )
        throw new RowValidationError([
          {
            sheet,
            row: row.row,
            field: 'destinationCode',
            message: 'Origin and destination must differ.',
          },
        ]);
      dto = plainToInstance(CreateRouteDto, {
        code: v.code,
        originNodeId,
        destinationNodeId,
        mode: v.mode,
        distanceKm: v.distanceKm ?? null,
        durationHours: v.durationHours ?? null,
        ...source,
      });
      entity = {
        id: randomUUID(),
        code: v.code,
        originNodeId,
        destinationNodeId,
        mode: v.mode,
        distanceKm: v.distanceKm === null ? null : cellText(v.distanceKm),
        durationHours:
          v.durationHours === null ? null : cellText(v.durationHours),
        ...source,
        sourceRetrievedAt: this.dateValue(v.sourceRetrievedAt),
      };
    } else if (sheet === 'Tariffs') {
      const routeId =
        v.routeCode === null
          ? null
          : this.routeId(cellText(v.routeCode), routes);
      dto = plainToInstance(CreateTariffDto, {
        code: v.code,
        name: v.name,
        mode: v.mode,
        feeKind: v.feeKind,
        basis: v.basis,
        amountVnd:
          typeof v.amountVnd === 'string' ? v.amountVnd : cellText(v.amountVnd),
        routeId,
        validFrom: v.validFrom,
        validTo: v.validTo ?? null,
        ...source,
      });
      entity = {
        code: v.code,
        name: v.name,
        mode: v.mode,
        feeKind: v.feeKind,
        basis: v.basis,
        amountVnd: typeof v.amountVnd === 'string' ? v.amountVnd : '',
        routeId,
        validFrom: this.dateValue(v.validFrom),
        validTo: this.dateValue(v.validTo),
        ...source,
        sourceRetrievedAt: this.dateValue(v.sourceRetrievedAt),
      };
    } else {
      const originCode = cellText(v.originCode);
      const destinationCode = cellText(v.destinationCode);
      const originNodeId = this.locationId(originCode, locations);
      const destinationNodeId = this.locationId(destinationCode, locations);
      const inactiveIssues = (
        [
          ['originCode', originCode],
          ['destinationCode', destinationCode],
        ] as const
      )
        .filter(
          ([, code]) =>
            this.locationId(code, locations) &&
            eligibleLocations.get(code) !== true,
        )
        .map(([field]) => ({
          sheet: row.sheet,
          row: row.row,
          field,
          message:
            'TV2 research locations must be verified and logistics-ready before shipment use.',
        }));
      if (inactiveIssues.length) throw new RowValidationError(inactiveIssues);
      if (
        originNodeId &&
        destinationNodeId &&
        originNodeId === destinationNodeId
      )
        throw new RowValidationError([
          {
            sheet,
            row: row.row,
            field: 'destinationCode',
            message: 'Origin and destination must differ.',
          },
        ]);
      dto = plainToInstance(CreateShipmentDto, {
        referenceCode: v.referenceCode,
        originNodeId,
        destinationNodeId,
        containers20ft: v.containers20ft,
        containers40ft: v.containers40ft,
        readyAt: v.readyAt,
        cutoffAt: v.cutoffAt,
        ...source,
      });
      entity = {
        referenceCode: v.referenceCode ?? null,
        originNodeId,
        destinationNodeId,
        containers20ft: v.containers20ft,
        containers40ft: v.containers40ft,
        readyAt: this.dateValue(v.readyAt),
        cutoffAt: this.dateValue(v.cutoffAt),
        ...source,
        sourceRetrievedAt: this.dateValue(v.sourceRetrievedAt),
      };
    }
    const violations = await validate(dto, {
      whitelist: true,
      forbidNonWhitelisted: true,
    });
    if (violations.length) {
      throw new RowValidationError(
        violations.flatMap((error) =>
          Object.entries(error.constraints ?? {}).map(
            ([constraint, message]) => ({
              sheet,
              row: row.row,
              field: error.property,
              message: `${message} (${constraint})`,
            }),
          ),
        ),
      );
    }
    if (
      sheet === 'Tariffs' &&
      v.validTo !== null &&
      Date.parse(cellText(v.validTo)) <= Date.parse(cellText(v.validFrom))
    ) {
      throw new RowValidationError([
        {
          sheet,
          row: row.row,
          field: 'validTo',
          message: 'validTo must be later than validFrom.',
        },
      ]);
    }
    if (sheet === 'Shipments') {
      if (Number(v.containers20ft) + Number(v.containers40ft) < 1) {
        throw new RowValidationError([
          {
            sheet,
            row: row.row,
            field: 'containers20ft',
            message: 'At least one container is required.',
          },
        ]);
      }
      if (Date.parse(cellText(v.cutoffAt)) <= Date.parse(cellText(v.readyAt))) {
        throw new RowValidationError([
          {
            sheet,
            row: row.row,
            field: 'cutoffAt',
            message: 'cutoffAt must be later than readyAt.',
          },
        ]);
      }
    }
    return entity;
  }

  private locationId(
    code: string,
    resolved: Map<string, string>,
  ): string | undefined {
    return resolved.get(code);
  }
  private routeId(
    code: string,
    resolved: Map<string, string>,
  ): string | null | undefined {
    return resolved.get(code);
  }
  private dateValue(value: unknown): Date | null {
    return value === null || value === undefined
      ? null
      : new Date(cellText(value));
  }

  private async checkExistingConflicts(
    client: Prisma.TransactionClient | PrismaService,
    rows: PreparedRow[],
    incomingLocationCodes: Set<string>,
    incomingRouteCodes: Set<string>,
    issues: ImportIssue[],
    conflicts: ImportIssue[],
  ) {
    const locationCandidates = [
      ...new Set(
        rows
          .filter((row) => row.sheet === 'Locations')
          .map((row) => cellText(row.values.code)),
      ),
    ];
    const routeCandidates = [
      ...new Set(
        rows
          .filter((row) => row.sheet === 'Routes')
          .map((row) => cellText(row.values.code)),
      ),
    ];
    const tariffCodes = [
      ...new Set(
        rows
          .filter((row) => row.sheet === 'Tariffs')
          .map((row) => cellText(row.values.code)),
      ),
    ];
    const shipmentReferences = [
      ...new Set(
        rows
          .filter((row) => row.sheet === 'Shipments')
          .map((row) => cellText(row.values.referenceCode))
          .filter(Boolean),
      ),
    ];
    const neededLocationCodes = [
      ...new Set(
        rows
          .flatMap((row) =>
            row.sheet === 'Routes' || row.sheet === 'Shipments'
              ? [
                  cellText(row.values.originCode),
                  cellText(row.values.destinationCode),
                ]
              : [],
          )
          .filter((code) => code && !incomingLocationCodes.has(code)),
      ),
    ];
    const neededRouteCodes = [
      ...new Set(
        rows
          .filter(
            (row) => row.sheet === 'Tariffs' && row.values.routeCode !== null,
          )
          .map((row) => cellText(row.values.routeCode))
          .filter((code) => code && !incomingRouteCodes.has(code)),
      ),
    ];
    const [
      existingLocations,
      existingRoutes,
      existingTariffs,
      referencedLocations,
      referencedRoutes,
      existingShipments,
    ] = await Promise.all([
      client.diemNut.findMany({
        where: { code: { in: locationCandidates } },
        select: { code: true },
      }),
      client.tuyen.findMany({
        where: { code: { in: routeCandidates } },
        select: { code: true },
      }),
      client.bieuPhi.findMany({
        where: { code: { in: tariffCodes } },
        select: { code: true, validFrom: true },
      }),
      client.diemNut.findMany({
        where: { code: { in: neededLocationCodes } },
        select: { code: true },
      }),
      client.tuyen.findMany({
        where: { code: { in: neededRouteCodes } },
        select: { code: true },
      }),
      client.loHang.findMany({
        where: { referenceCode: { in: shipmentReferences } },
        select: { referenceCode: true },
      }),
    ]);
    const existingShipmentReferences = new Set(
      existingShipments.map((item) => item.referenceCode),
    );
    const existingLocationCodes = new Set(
      existingLocations.map((item) => item.code),
    );
    const existingRouteCodes = new Set(existingRoutes.map((item) => item.code));
    const referencedLocationSet = new Set(
      referencedLocations.map((item) => item.code),
    );
    const referencedRouteSet = new Set(
      referencedRoutes.map((item) => item.code),
    );
    const existingTariffKeys = new Set(
      existingTariffs.map((item) => `${item.code}|${item.validFrom.getTime()}`),
    );

    for (const row of rows) {
      const v = row.values;
      const code = cellText(v.code);
      if (row.sheet === 'Locations' && existingLocationCodes.has(code))
        conflicts.push({
          sheet: row.sheet,
          row: row.row,
          field: 'code',
          message: 'Code already exists; upsert is not supported.',
        });
      if (row.sheet === 'Routes' && existingRouteCodes.has(code))
        conflicts.push({
          sheet: row.sheet,
          row: row.row,
          field: 'code',
          message: 'Code already exists; upsert is not supported.',
        });
      if (
        row.sheet === 'Tariffs' &&
        existingTariffKeys.has(
          `${code}|${this.dateValue(v.validFrom)?.getTime()}`,
        )
      )
        conflicts.push({
          sheet: row.sheet,
          row: row.row,
          field: 'validFrom',
          message:
            'Tariff code and validFrom already exist; upsert is not supported.',
        });
      if (
        row.sheet === 'Shipments' &&
        cellText(v.referenceCode) &&
        existingShipmentReferences.has(cellText(v.referenceCode))
      )
        conflicts.push({
          sheet: row.sheet,
          row: row.row,
          field: 'referenceCode',
          message:
            'Shipment referenceCode already exists; existing shipments are never overwritten.',
        });
      if (row.sheet === 'Routes' || row.sheet === 'Shipments') {
        const from = cellText(v.originCode);
        const to = cellText(v.destinationCode);
        if (
          !incomingLocationCodes.has(from) &&
          !referencedLocationSet.has(from)
        )
          issues.push({
            sheet: row.sheet,
            row: row.row,
            field: 'originCode',
            message: 'Location code was not found.',
          });
        if (!incomingLocationCodes.has(to) && !referencedLocationSet.has(to))
          issues.push({
            sheet: row.sheet,
            row: row.row,
            field: 'destinationCode',
            message: 'Location code was not found.',
          });
      }
      if (row.sheet === 'Tariffs' && v.routeCode !== null) {
        const routeCode = cellText(v.routeCode);
        if (
          !incomingRouteCodes.has(routeCode) &&
          !referencedRouteSet.has(routeCode)
        )
          issues.push({
            sheet: row.sheet,
            row: row.row,
            field: 'routeCode',
            message: 'Route code was not found.',
          });
      }
    }
  }

  private async checkTariffOverlaps(
    client: Prisma.TransactionClient | PrismaService,
    rows: PreparedRow[],
    issues: ImportIssue[],
  ) {
    const tariffs = rows.filter((row) => row.sheet === 'Tariffs');
    const existing = tariffs.length
      ? await client.bieuPhi.findMany({
          where: {
            code: {
              in: [...new Set(tariffs.map((row) => cellText(row.values.code)))],
            },
          },
          select: { code: true, routeId: true, validFrom: true, validTo: true },
        })
      : [];
    for (let i = 0; i < tariffs.length; i++) {
      const a = tariffs[i];
      const code = cellText(a.values.code);
      const routeId = a.entity.routeId as string | null | undefined;
      const aStart = this.dateValue(a.values.validFrom)?.getTime() ?? NaN;
      const aEnd = this.dateValue(a.values.validTo)?.getTime() ?? Infinity;
      for (const b of tariffs.slice(i + 1)) {
        if (
          code !== cellText(b.values.code) ||
          routeId !== (b.entity.routeId as string | null | undefined)
        )
          continue;
        const bStart = this.dateValue(b.values.validFrom)?.getTime() ?? NaN;
        const bEnd = this.dateValue(b.values.validTo)?.getTime() ?? Infinity;
        if (aStart < bEnd && bStart < aEnd)
          issues.push({
            sheet: b.sheet,
            row: b.row,
            field: 'validFrom',
            message:
              'Effective interval overlaps another tariff with the same code and route.',
          });
      }
      if (
        existing.some(
          (item) =>
            item.code === code &&
            item.routeId === routeId &&
            aStart < (item.validTo?.getTime() ?? Infinity) &&
            item.validFrom.getTime() < aEnd,
        )
      )
        issues.push({
          sheet: a.sheet,
          row: a.row,
          field: 'validFrom',
          message:
            'Effective interval overlaps an existing tariff with the same code and route.',
        });
    }
  }

  private findPrismaCode(error: unknown): string | undefined {
    const visited = new Set<object>();
    const visit = (value: unknown): string | undefined => {
      if (!value || typeof value !== 'object' || visited.has(value))
        return undefined;
      visited.add(value);
      const object = value as Record<string, unknown>;
      if (object.kind === 'TransactionWriteConflict') return 'P2034';
      if (
        typeof object.code === 'string' &&
        /^(P\d{4}|23\d{3})$/.test(object.code)
      )
        return object.code;
      if (object.code === '40001' || object.code === '40P01') return 'P2034';
      // Error.cause is not enumerable for every Error implementation.
      for (const nested of [...Object.values(object), object.cause]) {
        const found = visit(nested);
        if (found) return found;
      }
      return undefined;
    };
    return visit(error);
  }
}

export class RowValidationError extends Error {
  constructor(readonly issues: ImportIssue[]) {
    super('Import row validation failed.');
  }
}
export class ImportConflictException extends ConflictException {
  constructor(errors: ImportIssue[], counts?: ImportCounts) {
    super({
      message:
        'Import conflicts with existing records; no rows were committed.',
      code: 'IMPORT_CONFLICT',
      status: 'failed',
      ...(counts ?? {}),
      errors,
    });
  }
}

export class ImportValidationException extends BadRequestException {
  constructor(errors: ImportIssue[], counts?: ImportCounts) {
    super({
      message: 'Workbook validation failed.',
      code: 'IMPORT_VALIDATION_FAILED',
      status: 'failed',
      ...(counts ?? {}),
      errors,
    });
  }
}
