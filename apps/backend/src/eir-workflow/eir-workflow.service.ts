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

export interface CreatedEirWorkflowDocument {
  document: PendingEirReadback['document'];
  attemptNumber: number;
  ocrResult: OcrExtractResponse;
  snapshot: Awaited<
    ReturnType<EirReviewValidationService['loadPendingHistory']>
  >['snapshot'];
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
    );
    const history = await this.review.loadPendingHistory({
      documentId: created.document.id,
    });
    return {
      ...created,
      ocrResult,
      snapshot: history.snapshot,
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
