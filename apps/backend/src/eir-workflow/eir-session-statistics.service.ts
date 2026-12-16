import {
  BadGatewayException,
  GatewayTimeoutException,
  Injectable,
  UnprocessableEntityException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import {
  OcrTravelTimesClient,
  OcrTravelTimesError,
  type OcrTravelRecord,
  type OcrTravelRules,
  type OcrTravelSeason,
  type OcrTravelTimeResponse,
} from '../integrations/ocr-travel-times.client';
import type { EirConfirmedDataV1 } from '../eir-persistence/eir-persistence.types';

/** Python /v1/travel-times accepts at most 10 000 records (services/ocr limits.py). */
export const SESSION_STATISTICS_MAX_RECORDS = 10_000;
const STRICT_UTC = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/;

/** Same convention as the local demo (Asia/Ho_Chi_Minh months 5-10 = flood season). */
export function vnSeason(utcIso: string): OcrTravelSeason {
  const month = new Date(Date.parse(utcIso) + 7 * 3_600_000).getUTCMonth() + 1;
  return month >= 5 && month <= 10 ? 'FLOOD' : 'DRY';
}

function confirmedEnvelope(value: unknown): value is EirConfirmedDataV1 {
  return (
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value) &&
    (value as { schema?: unknown }).schema === 'tv5.eir-confirmed-data.v1' &&
    Array.isArray((value as { pages?: unknown }).pages)
  );
}

export type SessionTravelExclusion = {
  documentId: string;
  reason: 'DUPLICATE_CONTENT';
  keptDocumentId: string;
};

export type SessionTravelStatistics = {
  provenance: {
    source: 'postgresql_session_workflow';
    dataStatus: 'SYNTHETIC';
    confirmedOnly: true;
    excluded: string[];
  };
  counts: {
    confirmedDocuments: number;
    distinctContent: number;
    duplicateContentExcluded: number;
    incompletePagesSkipped: number;
    recordsSent: number;
  };
  exclusions: SessionTravelExclusion[];
  rules: Required<OcrTravelRules>;
  response: OcrTravelTimeResponse | null;
};

/**
 * F10 for the authenticated PostgreSQL session workflow. Uses only documents a
 * second person confirmed; one document per SHA-256 so a re-uploaded file
 * cannot count twice; never mixes in the local-demo JSON store, legacy
 * dev-token documents or OCR proposals that nobody confirmed.
 */
@Injectable()
export class EirSessionStatisticsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly travelTimes: OcrTravelTimesClient,
  ) {}

  async compute(rules?: OcrTravelRules): Promise<SessionTravelStatistics> {
    const documents = await this.prisma.phieuEir.findMany({
      where: {
        status: 'confirmed',
        dataLabel: 'synthetic',
        uploaderUserId: { not: null },
      },
      orderBy: [{ confirmedAt: 'asc' }, { id: 'asc' }],
      select: { id: true, sha256: true, confirmedFields: true },
    });
    const kept = new Map<string, string>();
    const exclusions: SessionTravelExclusion[] = [];
    const records: OcrTravelRecord[] = [];
    let incomplete = 0;
    for (const document of documents) {
      const first = kept.get(document.sha256);
      if (first) {
        exclusions.push({
          documentId: document.id,
          reason: 'DUPLICATE_CONTENT',
          keptDocumentId: first,
        });
        continue;
      }
      kept.set(document.sha256, document.id);
      if (!confirmedEnvelope(document.confirmedFields)) {
        incomplete += 1;
        continue;
      }
      for (const page of document.confirmedFields.pages) {
        const f = page.fields;
        if (
          !f.container_number ||
          !f.issuer_code ||
          !f.transaction_type ||
          !f.event_time_utc ||
          !STRICT_UTC.test(f.event_time_utc)
        ) {
          incomplete += 1;
          continue;
        }
        records.push({
          record_id: `${document.id}:p${page.pageNumber}`,
          status: 'confirmed',
          container_number: f.container_number,
          issuer_code: f.issuer_code,
          transaction_type: f.transaction_type,
          event_time_utc: f.event_time_utc,
          vehicle_mode: f.vehicle_mode ?? 'unknown',
          data_status: 'SYNTHETIC',
          season: vnSeason(f.event_time_utc),
        });
      }
    }
    if (records.length > SESSION_STATISTICS_MAX_RECORDS)
      throw new UnprocessableEntityException({
        code: 'EIR_STATISTICS_TOO_MANY_RECORDS',
        message: `More than ${SESSION_STATISTICS_MAX_RECORDS} confirmed pages; the statistics service would reject the request.`,
      });
    const effective: Required<OcrTravelRules> = {
      min_hours: rules?.min_hours ?? 0.5,
      max_hours: rules?.max_hours ?? 120,
      min_samples: rules?.min_samples ?? 1,
    };
    const result: SessionTravelStatistics = {
      provenance: {
        source: 'postgresql_session_workflow',
        dataStatus: 'SYNTHETIC',
        confirmedOnly: true,
        excluded: [
          'pending, rejected and unreviewed OCR proposals',
          'local-demo JSON store documents',
          'legacy documents without a verified uploader',
          'additional documents with an already counted SHA-256',
        ],
      },
      counts: {
        confirmedDocuments: documents.length,
        distinctContent: kept.size,
        duplicateContentExcluded: exclusions.length,
        incompletePagesSkipped: incomplete,
        recordsSent: records.length,
      },
      exclusions,
      rules: effective,
      response: null,
    };
    // Nothing confirmed: report it instead of asking Python for empty statistics.
    if (!records.length) return result;
    try {
      result.response = await this.travelTimes.compute({
        records,
        rules: effective,
      });
      return result;
    } catch (error) {
      if (error instanceof OcrTravelTimesError) {
        if (error.code === 'OCR_TIMEOUT')
          throw new GatewayTimeoutException({
            code: 'EIR_TRAVEL_TIMES_TIMEOUT',
            message: error.message,
          });
        if (error.code === 'OCR_INVALID_REQUEST')
          throw new UnprocessableEntityException({
            code: 'EIR_TRAVEL_TIMES_INVALID',
            message: error.message,
          });
        throw new BadGatewayException({
          code: 'EIR_TRAVEL_TIMES_UPSTREAM_FAILED',
          message: error.message,
        });
      }
      throw error;
    }
  }
}
