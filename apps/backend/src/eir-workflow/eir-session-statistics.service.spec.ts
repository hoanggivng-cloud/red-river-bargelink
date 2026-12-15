import { BadGatewayException } from '@nestjs/common';
import {
  EirSessionStatisticsService,
  vnSeason,
} from './eir-session-statistics.service';
import {
  OcrTravelTimesError,
  type OcrTravelTimesClient,
} from '../integrations/ocr-travel-times.client';
import type { PrismaService } from '../prisma/prisma.service';

const page = (pageNumber: number, fields: Record<string, unknown>) => ({
  pageNumber,
  fields: {
    container_number: 'CSQU3054383',
    issuer_code: 'SYN_ORIGIN',
    transaction_type: 'GATE_OUT',
    event_time_utc: '2026-12-10T01:00:00Z',
    vehicle_mode: 'truck',
    ...fields,
  },
});
const envelope = (...pages: ReturnType<typeof page>[]) => ({
  schema: 'tv5.eir-confirmed-data.v1',
  pages,
});

describe('EirSessionStatisticsService (F10, session workflow)', () => {
  const findMany = jest.fn();
  const compute = jest.fn();
  const service = new EirSessionStatisticsService(
    { phieuEir: { findMany } } as unknown as PrismaService,
    { compute } as unknown as OcrTravelTimesClient,
  );
  beforeEach(() => {
    findMany.mockReset();
    compute.mockReset();
    compute.mockResolvedValue({ summary: [] });
  });

  it('reads only confirmed synthetic documents with a verified uploader', async () => {
    findMany.mockResolvedValue([]);
    const result = await service.compute();
    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          status: 'confirmed',
          dataLabel: 'synthetic',
          uploaderUserId: { not: null },
        },
      }),
    );
    // Nothing confirmed: no upstream call and no invented statistics.
    expect(compute).not.toHaveBeenCalled();
    expect(result.response).toBeNull();
    expect(result.counts.recordsSent).toBe(0);
  });

  it('counts each SHA-256 once and reports the excluded duplicate', async () => {
    findMany.mockResolvedValue([
      {
        id: 'a',
        sha256: 'f'.repeat(64),
        confirmedFields: envelope(page(1, {})),
      },
      {
        id: 'b',
        sha256: 'f'.repeat(64),
        confirmedFields: envelope(page(1, {})),
      },
      {
        id: 'c',
        sha256: 'e'.repeat(64),
        confirmedFields: envelope(
          page(1, {
            issuer_code: 'SYN_DEST',
            transaction_type: 'GATE_IN',
            event_time_utc: '2026-06-10T09:00:00Z',
          }),
          page(2, { issuer_code: null }),
        ),
      },
    ]);
    const result = await service.compute({ min_samples: 2 });
    const sent = (compute.mock.calls as unknown[][])[0][0] as {
      records: Array<{ record_id: string; season: string; status: string }>;
      rules: unknown;
    };
    expect(sent.records.map((r) => r.record_id)).toEqual(['a:p1', 'c:p1']);
    expect(sent.records.every((r) => r.status === 'confirmed')).toBe(true);
    expect(sent.records.map((r) => r.season)).toEqual(['DRY', 'FLOOD']);
    expect(sent.rules).toEqual({
      min_hours: 0.5,
      max_hours: 120,
      min_samples: 2,
    });
    expect(result.counts).toEqual({
      confirmedDocuments: 3,
      distinctContent: 2,
      duplicateContentExcluded: 1,
      incompletePagesSkipped: 1,
      recordsSent: 2,
    });
    expect(result.exclusions).toEqual([
      { documentId: 'b', reason: 'DUPLICATE_CONTENT', keptDocumentId: 'a' },
    ]);
    expect(result.provenance).toMatchObject({
      source: 'postgresql_session_workflow',
      dataStatus: 'SYNTHETIC',
      confirmedOnly: true,
    });
  });

  it('maps upstream failure to an explicit 502', async () => {
    findMany.mockResolvedValue([
      {
        id: 'a',
        sha256: 'f'.repeat(64),
        confirmedFields: envelope(page(1, {})),
      },
    ]);
    compute.mockRejectedValue(
      new OcrTravelTimesError('OCR_UPSTREAM_ERROR', 'down'),
    );
    await expect(service.compute()).rejects.toBeInstanceOf(BadGatewayException);
  });

  it('derives the season in Asia/Ho_Chi_Minh', () => {
    expect(vnSeason('2026-04-30T17:30:00Z')).toBe('FLOOD'); // 1 May 00:30 local
    expect(vnSeason('2026-10-31T17:30:00Z')).toBe('DRY'); // 1 Nov 00:30 local
  });
});
