import {
  BadGatewayException,
  BadRequestException,
  GatewayTimeoutException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { DataLabel, type PhieuEir } from '../generated/prisma/client';
import type { OcrExtractedFields } from '../integrations/ocr-extraction.client';
import {
  OcrTravelTimesClient,
  OcrTravelTimesError,
  type OcrTravelDataStatus,
  type OcrTravelRecord,
  type OcrTravelRules,
  type OcrTravelSeason,
} from '../integrations/ocr-travel-times.client';
import {
  EirLifecycleService,
  type EirPageCandidateInput,
} from '../eir-persistence/eir-lifecycle.service';
import { EirPersistenceService } from '../eir-persistence/eir-persistence.service';
import { EirReviewValidationService } from '../eir-persistence/eir-review-validation.service';
import type { EirConfirmedDataV1 } from '../eir-persistence/eir-persistence.types';
import { EirWorkflowService } from './eir-workflow.service';

export const ALLOWED_OCR_FIXTURES: Record<
  string,
  { filename: string; mimeType: 'application/pdf' | 'image/jpeg' }
> = {
  valid_icd_barge: {
    filename: 'icd_valid_barge.pdf',
    mimeType: 'application/pdf',
  },
  valid_port_truck: {
    filename: 'port_valid_truck.pdf',
    mimeType: 'application/pdf',
  },
  valid_port_image: {
    filename: 'port_image_jpg.jpg',
    mimeType: 'image/jpeg',
  },
  icd_scan_pdf: {
    filename: 'icd_scan_pdf.pdf',
    mimeType: 'application/pdf',
  },
  bad_check_digit: {
    filename: 'icd_bad_check_digit.pdf',
    mimeType: 'application/pdf',
  },
  missing_time: {
    filename: 'icd_missing_time.pdf',
    mimeType: 'application/pdf',
  },
};

const STRICT_UTC_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/;

function mapDataLabelToTravelStatus(label: DataLabel): OcrTravelDataStatus {
  if (label !== 'synthetic')
    throw new BadRequestException('Local demo requires synthetic data.');
  return 'SYNTHETIC';
}

function deriveVnSeason(utcIso: string): OcrTravelSeason {
  const date = new Date(utcIso);
  const vnTime = new Date(date.getTime() + 7 * 60 * 60 * 1000);
  const month = vnTime.getUTCMonth() + 1; // 1..12
  return month >= 5 && month <= 10 ? 'FLOOD' : 'DRY';
}

function isConfirmedEnvelope(value: unknown): value is EirConfirmedDataV1 {
  if (typeof value !== 'object' || value === null || Array.isArray(value))
    return false;
  const obj = value as Record<string, unknown>;
  return obj.schema === 'tv5.eir-confirmed-data.v1' && Array.isArray(obj.pages);
}

function resolveFixturesDir(): string {
  const candidates = [
    resolve(process.cwd(), '../../services/ocr/tests/fixtures'),
    resolve(process.cwd(), 'services/ocr/tests/fixtures'),
    resolve(__dirname, '../../../../../services/ocr/tests/fixtures'),
  ];
  for (const dir of candidates) {
    if (existsSync(dir)) return dir;
  }
  return candidates[0];
}

export function serializeDemoDocument(document: PhieuEir) {
  return {
    id: document.id,
    shipmentId: document.shipmentId,
    originalFilename: document.originalFilename,
    mimeType: document.mimeType,
    fileSizeBytes: document.fileSizeBytes.toString(),
    sha256: document.sha256,
    status: document.status,
    dataLabel: document.dataLabel,
    uploadedAt: document.uploadedAt.toISOString(),
    confirmedAt: document.confirmedAt?.toISOString() ?? null,
    confirmedFields: document.confirmedFields,
  };
}

@Injectable()
export class EirLocalDemoService {
  constructor(
    private readonly workflow: EirWorkflowService,
    private readonly persistence: EirPersistenceService,
    private readonly review: EirReviewValidationService,
    private readonly lifecycle: EirLifecycleService,
    private readonly travelTimes: OcrTravelTimesClient,
  ) {}

  getStatus() {
    return {
      enabled: true,
      contractVersion: '0.3-proposed',
      storageMode: this.persistence.isUsingLocalStore()
        ? ('local_file' as const)
        : ('postgres' as const),
      availableFixtures: Object.keys(ALLOWED_OCR_FIXTURES),
    };
  }

  async readDetailed(documentId: string) {
    const result = await this.workflow.readDocument(documentId);
    const hasPreview = this.persistence.readLocalPreview(documentId) !== null;
    return {
      document: serializeDemoDocument(result.document),
      attempts: result.attempts.map((attempt) => ({
        attemptNumber: attempt.attemptNumber,
        ocrResult: attempt.ocrResult,
      })),
      snapshot: result.snapshot,
      hasPreview,
      audit: result.audit.map((event) => ({
        id: event.id,
        eventType: event.eventType,
        occurredAt: event.occurredAt.toISOString(),
        sourceAttemptNumber: event.sourceAttemptNumber,
        revision: event.revision,
        resultingStatus: event.resultingStatus,
        reason: event.reason,
        actorVerification: event.actorVerification,
        actorSource: event.actorSource,
      })),
    };
  }

  async listDetailed(limit = 50) {
    const docs = await this.persistence.listRecentDocuments(limit);
    const details = await Promise.all(
      docs.map((doc) => this.readDetailed(doc.id)),
    );
    return { data: details };
  }

  readPreviewFile(documentId: string) {
    const preview = this.persistence.readLocalPreview(documentId);
    if (!preview)
      throw new NotFoundException({
        code: 'EIR_PREVIEW_NOT_FOUND',
        message: 'Stored document preview is not available for this record.',
      });
    return preview;
  }

  async uploadAndRead(input: {
    file: Express.Multer.File;
    dataLabel: DataLabel;
    shipmentId?: string;
  }) {
    if (input.dataLabel !== DataLabel.synthetic)
      throw new BadRequestException('Local demo requires synthetic data.');
    if (!this.persistence.isUsingLocalStore())
      throw new BadRequestException(
        'Local demo requires isolated file storage.',
      );
    const created = await this.workflow.uploadAndPersist(input);
    return this.readDetailed(created.document.id);
  }

  async loadFixtureAndRead(
    scenarioKey: string,
    dataLabel: DataLabel = DataLabel.synthetic,
  ) {
    const meta = ALLOWED_OCR_FIXTURES[scenarioKey];
    if (!meta)
      throw new BadRequestException({
        code: 'EIR_FIXTURE_UNKNOWN',
        message: `Unknown OCR fixture scenario: ${scenarioKey}`,
      });
    const filePath = resolve(resolveFixturesDir(), meta.filename);
    if (!existsSync(filePath))
      throw new NotFoundException({
        code: 'EIR_FIXTURE_FILE_MISSING',
        message: `OCR fixture file was not found: ${meta.filename}`,
      });
    const buffer = readFileSync(filePath);
    const file = {
      fieldname: 'file',
      originalname: meta.filename,
      encoding: '7bit',
      mimetype: meta.mimeType,
      size: buffer.length,
      buffer,
    } as Express.Multer.File;
    return this.uploadAndRead({ file, dataLabel });
  }

  async validatePage(input: {
    documentId: string;
    pageNumber: number;
    editedFields: Partial<OcrExtractedFields>;
    eventTimeConfirmed?: boolean;
    expectedAttemptNumber?: number;
    expectedContentSha256?: string;
  }) {
    const history = await this.review.loadPendingHistory({
      documentId: input.documentId,
    });
    return this.review.validateCandidate({
      documentId: input.documentId,
      expectedAttemptNumber:
        input.expectedAttemptNumber ?? history.snapshot.latestAttemptNumber,
      expectedContentSha256:
        input.expectedContentSha256 ?? history.snapshot.contentSha256,
      pageNumber: input.pageNumber,
      editedFields: input.editedFields,
      ...(typeof input.eventTimeConfirmed === 'boolean'
        ? { eventTimeConfirmed: input.eventTimeConfirmed }
        : {}),
    });
  }

  async confirmAndRead(input: {
    documentId: string;
    pages: EirPageCandidateInput[];
    sourceAttemptNumber: number;
    expectedSnapshotHash: string;
    expectedRevision: number;
  }) {
    await this.lifecycle.confirm({
      documentId: input.documentId,
      expectedAttemptNumber: input.sourceAttemptNumber,
      expectedSnapshotHash: input.expectedSnapshotHash,
      expectedRevision: input.expectedRevision,
      pages: input.pages,
    });
    return this.readDetailed(input.documentId);
  }

  async rejectAndRead(input: {
    documentId: string;
    reason: string;
    sourceAttemptNumber: number;
    expectedSnapshotHash: string;
    expectedRevision: number;
  }) {
    await this.lifecycle.reject({
      documentId: input.documentId,
      expectedAttemptNumber: input.sourceAttemptNumber,
      expectedSnapshotHash: input.expectedSnapshotHash,
      expectedRevision: input.expectedRevision,
      reason: input.reason,
    });
    return this.readDetailed(input.documentId);
  }

  async seedMatchedTravelPair() {
    const origin = await this.loadFixtureAndRead(
      'valid_icd_barge',
      DataLabel.synthetic,
    );
    const originRec = origin.attempts[0]?.ocrResult.records[0];
    if (!originRec)
      throw new BadGatewayException({
        code: 'EIR_SEED_PAIR_FAILED',
        message: 'Origin OCR fixture returned no page records.',
      });
    const confirmedOrigin = await this.confirmAndRead({
      documentId: origin.document.id,
      sourceAttemptNumber: origin.snapshot!.latestAttemptNumber,
      expectedSnapshotHash: origin.snapshot!.snapshotHash,
      expectedRevision: origin.snapshot!.reviewRevision,
      pages: [
        {
          pageNumber: originRec.page,
          editedFields: originRec.extracted_fields,
          eventTimeConfirmed: true,
        },
      ],
    });

    const dest = await this.loadFixtureAndRead(
      'valid_port_truck',
      DataLabel.synthetic,
    );
    const destRec = dest.attempts[0]?.ocrResult.records[0];
    if (!destRec)
      throw new BadGatewayException({
        code: 'EIR_SEED_PAIR_FAILED',
        message: 'Destination OCR fixture returned no page records.',
      });
    const departMs = Date.parse(
      originRec.extracted_fields.event_time_utc ?? '2026-10-12T01:35:00Z',
    );
    const arriveUtc = new Date(departMs + 14 * 3600 * 1000)
      .toISOString()
      .replace('.000Z', 'Z');
    const confirmedDest = await this.confirmAndRead({
      documentId: dest.document.id,
      sourceAttemptNumber: dest.snapshot!.latestAttemptNumber,
      expectedSnapshotHash: dest.snapshot!.snapshotHash,
      expectedRevision: dest.snapshot!.reviewRevision,
      pages: [
        {
          pageNumber: destRec.page,
          editedFields: {
            ...destRec.extracted_fields,
            container_number:
              originRec.extracted_fields.container_number ?? 'IBDU1756438',
            issuer_code: 'PORT001',
            transaction_type: 'GATE_IN',
            vehicle_mode: 'barge',
            event_time_utc: arriveUtc,
          },
          eventTimeConfirmed: true,
        },
      ],
    });

    return {
      origin: confirmedOrigin,
      destination: confirmedDest,
    };
  }

  async computeTravelTimes(rules?: OcrTravelRules) {
    const docs = await this.persistence.listRecentDocuments(500);
    const records: OcrTravelRecord[] = [];
    let skippedIncompleteCount = 0;

    for (const doc of docs) {
      const dataStatus = mapDataLabelToTravelStatus(doc.dataLabel);
      if (
        doc.status === 'confirmed' &&
        isConfirmedEnvelope(doc.confirmedFields)
      ) {
        for (const page of doc.confirmedFields.pages) {
          const f = page.fields;
          if (
            f.container_number &&
            f.issuer_code &&
            f.transaction_type &&
            f.event_time_utc &&
            STRICT_UTC_RE.test(f.event_time_utc)
          ) {
            records.push({
              record_id: `${doc.id}:p${page.pageNumber}`,
              status: 'confirmed',
              container_number: f.container_number,
              issuer_code: f.issuer_code,
              transaction_type: f.transaction_type,
              event_time_utc: f.event_time_utc,
              vehicle_mode: f.vehicle_mode ?? 'unknown',
              data_status: dataStatus,
              season: deriveVnSeason(f.event_time_utc),
            });
          } else {
            skippedIncompleteCount += 1;
          }
        }
        continue;
      }

      const attempts = await this.persistence.readDocumentHistory(doc.id);
      const latest = attempts.at(-1);
      if (!latest) continue;
      for (const rec of latest.ocrResult.records) {
        const f = rec.extracted_fields;
        if (
          f.container_number &&
          f.issuer_code &&
          f.transaction_type &&
          f.event_time_utc &&
          STRICT_UTC_RE.test(f.event_time_utc)
        ) {
          records.push({
            record_id: `${doc.id}:p${rec.page}`,
            status: doc.status,
            container_number: f.container_number,
            issuer_code: f.issuer_code,
            transaction_type: f.transaction_type,
            event_time_utc: f.event_time_utc,
            vehicle_mode: f.vehicle_mode ?? 'unknown',
            data_status: dataStatus,
            season: deriveVnSeason(f.event_time_utc),
          });
        } else {
          skippedIncompleteCount += 1;
        }
      }
    }

    const effectiveRules: OcrTravelRules = {
      min_hours: rules?.min_hours ?? 0.5,
      max_hours: rules?.max_hours ?? 120,
      min_samples: rules?.min_samples ?? 1,
    };

    try {
      const response = await this.travelTimes.compute({
        records,
        rules: effectiveRules,
      });
      return {
        request: { records, rules: effectiveRules },
        response,
        skippedIncompleteCount,
      };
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
