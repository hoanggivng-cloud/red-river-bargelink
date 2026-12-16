import type { AuthContext } from '../auth/auth.types';
import {
  BadRequestException,
  UnprocessableEntityException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataLabel } from '../generated/prisma/client';
import type { OcrExtractResponse } from '../integrations/ocr-extraction.client';
import { EirLifecycleService } from '../eir-persistence/eir-lifecycle.service';
import { EirPersistenceService } from '../eir-persistence/eir-persistence.service';
import { EirReviewValidationService } from '../eir-persistence/eir-review-validation.service';
import type { PendingEirReadback } from '../eir-persistence/eir-persistence.types';
import { EirUploadService } from '../eir-upload/eir-upload.service';
import { createHash } from 'node:crypto';
import {
  duplicateContent,
  idempotencyKeyReused,
} from '../eir-persistence/eir-persistence.repository';

export interface EirSessionUploadRequest {
  idempotencyKey: string;
  duplicateAcknowledged: boolean;
}
const sha256Hex = (value: string | Buffer) =>
  createHash('sha256').update(value).digest('hex');
export function sessionUploadFingerprint(
  contentSha256: string,
  dataLabel: string,
): string {
  return sha256Hex(`eir-session-upload.v1\n${contentSha256}\n${dataLabel}`);
}

export interface CreatedEirWorkflowDocument {
  document: PendingEirReadback['document'];
  attemptNumber: number;
  replayed?: boolean;
  ocrResult: OcrExtractResponse;
  snapshot:
    | Awaited<
        ReturnType<EirReviewValidationService['loadPendingHistory']>
      >['snapshot']
    | null;
}

function validDataLabel(value: unknown): value is DataLabel {
  return Object.values(DataLabel).some((label) => label === value);
}

@Injectable()
export class EirWorkflowService {
  constructor(
    private readonly uploads: EirUploadService,
    private readonly persistence: EirPersistenceService,
    private readonly review: EirReviewValidationService,
    private readonly lifecycle: EirLifecycleService,
  ) {}

  async uploadAndPersist(
    input: {
      file: Express.Multer.File;
      dataLabel: unknown;
      shipmentId?: string;
    },
    context?: AuthContext,
    session?: EirSessionUploadRequest,
  ): Promise<CreatedEirWorkflowDocument> {
    if (!validDataLabel(input.dataLabel))
      throw new BadRequestException({
        code: 'EIR_DATA_LABEL_INVALID',
        message: 'A valid EIR dataLabel is required.',
      });
    if (context && input.dataLabel !== 'synthetic')
      throw new BadRequestException({
        code: 'EIR_SYNTHETIC_REQUIRED',
        message: 'Session testing accepts only synthetic provenance.',
      });
    let sessionOptions:
      | {
          idempotencyKeySha256: string;
          requestFingerprint: string;
          duplicateAcknowledged: boolean;
        }
      | undefined;
    if (session) {
      if (!context?.userId || !input.file?.buffer)
        throw new BadRequestException({
          code: 'EIR_SESSION_REQUIRED',
          message: 'A verified session is required.',
        });
      sessionOptions = {
        idempotencyKeySha256: sha256Hex(session.idempotencyKey),
        requestFingerprint: sessionUploadFingerprint(
          sha256Hex(input.file.buffer),
          input.dataLabel,
        ),
        duplicateAcknowledged: session.duplicateAcknowledged,
      };
      // Fast path before OCR; the create transaction re-checks authoritatively.
      const lookup = await this.persistence.findSessionIdempotent(
        context.userId,
        sessionOptions.idempotencyKeySha256,
        sessionOptions.requestFingerprint,
      );
      if (lookup.kind === 'mismatch') throw idempotencyKeyReused();
      if (lookup.kind === 'replay') {
        const history = await this.readDocument(lookup.document.id);
        return {
          document: lookup.document,
          attemptNumber: history.attempts[0].attemptNumber,
          ocrResult: history.attempts[0].ocrResult,
          snapshot: history.snapshot,
          replayed: true,
        };
      }
      if (!session.duplicateAcknowledged) {
        const duplicates = await this.persistence.findActiveDuplicates(
          sha256Hex(input.file.buffer),
        );
        if (duplicates.length) throw duplicateContent(duplicates);
      }
    }
    const ocrResult = await this.uploads.extract(input.file);
    if (context && ocrResult.synthetic_marker_detected !== true)
      throw new UnprocessableEntityException({
        code: 'EIR_SYNTHETIC_MARKER_REQUIRED',
        message:
          'A synthetic document marker must be detected before persistence.',
      });
    const created = await this.persistence.createPending(
      {
        file: input.file,
        ocrResult,
        dataLabel: input.dataLabel,
        ...(input.shipmentId ? { shipmentId: input.shipmentId } : {}),
      },
      context,
      sessionOptions,
    );
    if (created.replayed) {
      const history = await this.readDocument(created.document.id);
      return {
        document: created.document,
        attemptNumber: history.attempts[0].attemptNumber,
        ocrResult: history.attempts[0].ocrResult,
        snapshot: history.snapshot,
        replayed: true,
      };
    }
    const history = await this.review.loadPendingHistory({
      documentId: created.document.id,
    });
    return {
      ...created,
      ocrResult,
      snapshot: history.snapshot,
      replayed: false,
    };
  }

  async readDocument(documentId: string) {
    const attempts = await this.persistence.readDocumentHistory(documentId);
    if (!attempts.length)
      throw new NotFoundException({
        code: 'EIR_DOCUMENT_NOT_FOUND',
        message: 'EIR document was not found.',
      });
    const document = attempts[0].document;
    const audit = await this.lifecycle.readAuditHistory(documentId);
    let snapshot = null;
    if (document.status === 'pending') {
      snapshot = (await this.review.loadPendingHistory({ documentId }))
        .snapshot;
    }
    return { document, attempts, audit, snapshot };
  }

  listRecentSyntheticDocuments(limit: number) {
    return this.persistence.listRecentSyntheticDocuments(limit);
  }
}
