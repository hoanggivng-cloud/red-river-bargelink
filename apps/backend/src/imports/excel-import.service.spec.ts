import ExcelJS from 'exceljs';
import { HEADERS } from './excel-reader';
import type { ImportIssue } from './excel-import.service';
import {
  ExcelImportService,
  ImportConflictException,
  ImportValidationException,
} from './excel-import.service';
import { PrismaService } from '../prisma/prisma.service';

async function shipmentWorkbook() {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Shipments');
  sheet.addRow(HEADERS.Shipments);
  sheet.addRow([
    'REF-SYNTH-1',
    'LOC-A',
    'LOC-B',
    2,
    3,
    '2026-12-01T08:00:00+07:00',
    '2026-12-02T18:00:00+07:00',
    'synthetic',
    'test fixture',
    null,
    null,
  ]);
  return Buffer.from(await workbook.xlsx.writeBuffer());
}

async function locationWorkbook() {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Locations');
  sheet.addRow(HEADERS.Locations);
  sheet.addRow([
    'LOC-CONFLICT',
    'Conflict fixture',
    'icd',
    null,
    null,
    106.1,
    21.1,
    true,
    'synthetic',
    'unit test fixture',
    null,
    null,
  ]);
  return Buffer.from(await workbook.xlsx.writeBuffer());
}

describe('ExcelImportService', () => {
  it('validates dry-run rows without opening a write transaction', async () => {
    const prismaMock = {
      diemNut: {
        findMany: jest.fn(({ where }: { where: { code: { in: string[] } } }) =>
          Promise.resolve(
            where.code.in.flatMap((code) =>
              code === 'LOC-A'
                ? [
                    {
                      code,
                      id: '11111111-1111-4111-8111-111111111111',
                      isActive: false,
                    },
                  ]
                : code === 'LOC-B'
                  ? [
                      {
                        code,
                        id: '22222222-2222-4222-8222-222222222222',
                        isActive: false,
                      },
                    ]
                  : [],
            ),
          ),
        ),
      },
      tuyen: { findMany: jest.fn().mockResolvedValue([]) },
      bieuPhi: { findMany: jest.fn().mockResolvedValue([]) },
      loHang: {
        findMany: jest.fn().mockResolvedValue([]),
        create: jest.fn(),
      },
      $transaction: jest.fn(),
    };
    const prisma = prismaMock as unknown as PrismaService;
    const service = new ExcelImportService(prisma);
    const result = await service.import(await shipmentWorkbook(), true);
    expect(result).toMatchObject({
      dryRun: true,
      status: 'validated',
      totalRows: 1,
      rowCounts: { Shipments: 1 },
    });
    expect(prismaMock.$transaction).not.toHaveBeenCalled();
    expect(prismaMock.loHang.create).not.toHaveBeenCalled();
  });

  it('preserves an 18-digit VND amount as text in dry-run validation', async () => {
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('Tariffs');
    sheet.addRow(HEADERS.Tariffs);
    sheet.addRow([
      'RATE-SYNTH',
      'Precision fixture',
      'waterway',
      'linehaul',
      'per_teu',
      '123456789012345678',
      null,
      '2026-01-01T00:00:00Z',
      null,
      'synthetic',
      'fixture',
      null,
      null,
    ]);
    const prismaMock = {
      diemNut: { findMany: jest.fn().mockResolvedValue([]) },
      tuyen: { findMany: jest.fn().mockResolvedValue([]) },
      bieuPhi: { findMany: jest.fn().mockResolvedValue([]) },
      loHang: { findMany: jest.fn().mockResolvedValue([]) },
      $transaction: jest.fn(),
    };
    const service = new ExcelImportService(
      prismaMock as unknown as PrismaService,
    );
    const result = await service.import(
      Buffer.from(await workbook.xlsx.writeBuffer()),
      true,
    );
    expect(result.rowCounts.Tariffs).toBe(1);
    expect(prismaMock.$transaction).not.toHaveBeenCalled();
  });

  it('propagates a later write failure out of the Prisma transaction', async () => {
    const workbook = new ExcelJS.Workbook();
    const locations = workbook.addWorksheet('Locations');
    locations.addRow(HEADERS.Locations);
    locations.addRow([
      'LOC-ROLLBACK',
      'Rollback fixture',
      'icd',
      null,
      null,
      106.1,
      21.1,
      true,
      'synthetic',
      'fixture',
      null,
      null,
    ]);
    const shipments = workbook.addWorksheet('Shipments');
    shipments.addRow(HEADERS.Shipments);
    shipments.addRow([
      'REF-ROLLBACK',
      'LOC-ROLLBACK',
      'LOC-EXISTING',
      1,
      0,
      '2026-12-01T08:00:00Z',
      '2026-12-02T08:00:00Z',
      'synthetic',
      'fixture',
      null,
      null,
    ]);
    const writeFailure = new Error('simulated later insert failure');
    const tx = {
      diemNut: {
        findMany: jest.fn(({ where }: { where: { code: { in: string[] } } }) =>
          Promise.resolve(
            where.code.in.includes('LOC-EXISTING')
              ? [
                  {
                    code: 'LOC-EXISTING',
                    id: '22222222-2222-4222-8222-222222222222',
                    isActive: true,
                  },
                ]
              : [],
          ),
        ),
      },
      tuyen: { findMany: jest.fn().mockResolvedValue([]) },
      bieuPhi: { findMany: jest.fn().mockResolvedValue([]) },
      $queryRaw: jest.fn().mockResolvedValue([]),
      loHang: {
        findMany: jest.fn().mockResolvedValue([]),
        create: jest.fn().mockRejectedValue(writeFailure),
      },
    };
    const prismaMock = {
      diemNut: {
        findMany: jest.fn(({ where }: { where: { code: { in: string[] } } }) =>
          Promise.resolve(
            where.code.in.includes('LOC-EXISTING')
              ? [
                  {
                    code: 'LOC-EXISTING',
                    id: '22222222-2222-4222-8222-222222222222',
                    isActive: true,
                  },
                ]
              : [],
          ),
        ),
      },
      tuyen: { findMany: jest.fn().mockResolvedValue([]) },
      bieuPhi: { findMany: jest.fn().mockResolvedValue([]) },
      loHang: { findMany: jest.fn().mockResolvedValue([]) },
      $transaction: jest.fn(
        (callback: (client: typeof tx) => Promise<unknown>) => callback(tx),
      ),
    };
    const service = new ExcelImportService(
      prismaMock as unknown as PrismaService,
    );
    await expect(
      service.import(Buffer.from(await workbook.xlsx.writeBuffer()), false),
    ).rejects.toBe(writeFailure);
    expect(tx.$queryRaw).toHaveBeenCalledTimes(1);
    expect(tx.loHang.create).toHaveBeenCalledTimes(1);
    expect(prismaMock.$transaction).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['Prisma serialization code', { code: 'P2034' }],
    [
      'nested PrismaPg adapter transaction conflict',
      {
        name: 'DriverAdapterError',
        cause: { kind: 'TransactionWriteConflict' },
      },
    ],
    ['nested PostgreSQL serialization SQLSTATE', { cause: { code: '40001' } }],
    ['nested PostgreSQL deadlock SQLSTATE', { cause: { code: '40P01' } }],
  ])('maps %s to a controlled import conflict', async (_label, error) => {
    const prismaMock = {
      diemNut: { findMany: jest.fn().mockResolvedValue([]) },
      tuyen: { findMany: jest.fn().mockResolvedValue([]) },
      bieuPhi: { findMany: jest.fn().mockResolvedValue([]) },
      loHang: { findMany: jest.fn().mockResolvedValue([]) },
      $transaction: jest.fn().mockRejectedValue(error),
    };
    const service = new ExcelImportService(
      prismaMock as unknown as PrismaService,
    );

    let caught: unknown;
    try {
      await service.import(await locationWorkbook(), false);
    } catch (failure) {
      caught = failure;
    }

    expect(caught).toBeInstanceOf(ImportConflictException);
    expect((caught as ImportConflictException).getStatus()).toBe(409);
    expect((caught as ImportConflictException).getResponse()).toMatchObject({
      code: 'IMPORT_CONFLICT',
      status: 'failed',
    });
  });

  it('returns row and field diagnostics for invalid shipment quantities', async () => {
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('Shipments');
    sheet.addRow(HEADERS.Shipments);
    sheet.addRow([
      'REF-SYNTH-2',
      'LOC-A',
      'LOC-B',
      -1,
      0,
      '2026-12-01T08:00:00Z',
      '2026-12-02T08:00:00Z',
      'synthetic',
      'fixture',
      null,
      null,
    ]);
    const prisma = {
      diemNut: { findMany: jest.fn().mockResolvedValue([]) },
      tuyen: { findMany: jest.fn().mockResolvedValue([]) },
      bieuPhi: { findMany: jest.fn().mockResolvedValue([]) },
      loHang: { findMany: jest.fn().mockResolvedValue([]) },
    } as unknown as PrismaService;
    const service = new ExcelImportService(prisma);
    let caught: unknown;
    try {
      await service.import(
        Buffer.from(await workbook.xlsx.writeBuffer()),
        true,
      );
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(ImportValidationException);
    const response = (caught as ImportValidationException).getResponse();
    const payload = response as { code?: unknown; errors?: unknown };
    expect(payload.code).toBe('IMPORT_VALIDATION_FAILED');
    expect(Array.isArray(payload.errors)).toBe(true);
    const errors = payload.errors as ImportIssue[];
    expect(
      errors.some(
        (issue) =>
          issue.sheet === 'Shipments' &&
          issue.row === 2 &&
          issue.field === 'containers20ft',
      ),
    ).toBe(true);
  });

  it('rejects unverified TV2 research locations for shipment dry runs', async () => {
    const transactionMock = jest.fn();
    const prismaMock = {
      diemNut: {
        findMany: jest.fn(({ where }: { where: { code: { in: string[] } } }) =>
          Promise.resolve(
            where.code.in.map((code, index) => ({
              code,
              id: `11111111-1111-4111-8111-00000000000${index + 1}`,
              tv2Provenance: {
                verificationStatus: 'PENDING',
                fieldVerified: false,
                logisticsReady: false,
              },
            })),
          ),
        ),
      },
      tuyen: { findMany: jest.fn().mockResolvedValue([]) },
      bieuPhi: { findMany: jest.fn().mockResolvedValue([]) },
      loHang: { findMany: jest.fn().mockResolvedValue([]) },
      $transaction: transactionMock,
    };
    const service = new ExcelImportService(
      prismaMock as unknown as PrismaService,
    );
    let caught: unknown;
    try {
      await service.import(await shipmentWorkbook(), true);
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(ImportValidationException);
    const response = (caught as ImportValidationException).getResponse() as {
      errors?: ImportIssue[];
    };
    expect(
      response.errors?.some(
        (issue) =>
          issue.sheet === 'Shipments' &&
          issue.row === 2 &&
          issue.field === 'originCode' &&
          issue.message ===
            'TV2 research locations must be verified and logistics-ready before shipment use.',
      ),
    ).toBe(true);
    expect(transactionMock).not.toHaveBeenCalled();
  });
});
