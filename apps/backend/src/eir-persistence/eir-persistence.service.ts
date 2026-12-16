import type { AuthContext } from '../auth/auth.types';
import { BadRequestException, HttpException, Injectable } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { Prisma } from '../generated/prisma/client';
import {
  validateOcrExtractResponse,
  type OcrExtractResponse,
} from '../integrations/ocr-extraction.client';
import { validateEirUpload } from '../eir-upload/eir-upload.service';
import {
  EirPersistenceRepository,
  type EirSessionUploadOptions,
} from './eir-persistence.repository';
import type {
  EirAttemptEnvelopeV1,
  PendingEirReadback,
  PersistPendingEirInput,
} from './eir-persistence.types';

const ENVELOPE_SCHEMA = 'tv5.eir-extraction-attempt.v1' as const;
const UUID_V4_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const DATA_LABELS = new Set(['real', 'estimated', 'synthetic']);

function metadataFilename(file: Express.Multer.File): string | null {
  if (!file.originalname) return null;
  return file.originalname.slice(0, 255);
}

function validateEnvelope(
  value: Prisma.JsonValue,
  documentId: string,
  attemptNumber: number,
  sha256: string,
): OcrExtractResponse {
  if (
    typeof value !== 'object' ||
    value === null ||
    Array.isArray(value) ||
    value.schema !== ENVELOPE_SCHEMA ||
    value.documentId !== documentId ||
    value.attemptNumber !== attemptNumber ||
    value.contentSha256 !== sha256 ||
    typeof value.ocrResponse !== 'object' ||
    value.ocrResponse === null ||
    Array.isArray(value.ocrResponse)
  )
    throw new Error('Stored EIR extraction envelope is malformed.');
  const response = value.ocrResponse as unknown as OcrExtractResponse;
  if (!UUID_V4_PATTERN.test(response.file_id))
    throw new Error('Stored EIR extraction envelope has an invalid file ID.');
  return validateOcrExtractResponse(response, response.file_id, sha256);
}

@Injectable()
export class EirPersistenceService {
  constructor(private readonly repository: EirPersistenceRepository) {}

  listRecentSessionDocuments(limit: number) {
    return this.repository.findRecentSessionDocuments(limit);
  }

  async createPending(
    input: PersistPendingEirInput,
    context?: AuthContext,
    session?: Omit<EirSessionUploadOptions, 'original'>,
  ): Promise<PendingEirReadback & { replayed: boolean }> {
    validateEirUpload(input.file);
    if (!DATA_LABELS.has(input.dataLabel))
      throw new BadRequestException({
        code: 'EIR_DATA_LABEL_INVALID',
        message: 'The EIR data label is invalid.',
      });
    const sha256 = createHash('sha256').update(input.file.buffer).digest('hex');
    if (!UUID_V4_PATTERN.test(input.ocrResult.file_id))
      throw new BadRequestException({
        code: 'EIR_OCR_CORRELATION_INVALID',
        message: 'The OCR extraction correlation ID is invalid.',
      });
    const ocrResult = validateOcrExtractResponse(
      input.ocrResult,
      input.ocrResult.file_id,
      sha256,
    );
    const envelope: EirAttemptEnvelopeV1 = {
      schema: ENVELOPE_SCHEMA,
      documentId: '',
      attemptNumber: 1,
      contentSha256: sha256,
      ocrResponse: ocrResult,
    };
    try {
      const created = await this.repository.createPendingDocument(
        {
          shipmentId: input.shipmentId,
          originalFilename: metadataFilename(input.file),
          mimeType: input.file.mimetype,
          fileSizeBytes: BigInt(input.file.buffer.length),
          sha256,
          dataLabel: input.dataLabel,
          envelope,
        },
        context,
        session ? { ...session, original: input.file.buffer } : undefined,
      );
      this.repository.saveLocalPreview?.(
        created.document.id,
        input.file.buffer,
      );
      return {
        document: created.document,
        attemptNumber: created.attemptNumber,
        ocrResult,
        replayed: created.replayed,
      };
    } catch (error) {
      if (error instanceof HttpException) throw error;
      if (error instanceof Prisma.PrismaClientKnownRequestError) {
        if (error.code === 'P2003')
          throw new BadRequestException({
            code: 'EIR_SHIPMENT_NOT_FOUND',
            message: 'The supplied shipment reference does not exist.',
          });
      }
      throw new Error('EIR pending persistence failed.');
    }
  }

  async appendPendingAttempt(
    documentId: string,
    ocrResult: OcrExtractResponse,
  ): Promise<number> {
    const document = await this.repository.findPendingDocument(documentId);
    if (!document)
      throw new BadRequestException({
        code: 'EIR_PENDING_DOCUMENT_NOT_FOUND',
        message: 'Pending EIR document was not found.',
      });
    const validated = validateOcrExtractResponse(
      ocrResult,
      ocrResult.file_id,
      document.sha256,
    );
    const envelope: EirAttemptEnvelopeV1 = {
      schema: ENVELOPE_SCHEMA,
      documentId,
      attemptNumber: 0,
      contentSha256: document.sha256,
      ocrResponse: validated,
    };
    return this.repository.appendPendingAttempt(documentId, envelope);
  }

  async readPending(documentId: string): Promise<PendingEirReadback | null> {
    const document = await this.repository.findPendingDocument(documentId);
    if (!document) return null;
    const attempts = await this.repository.findAttempts(documentId);
    const latest = attempts.at(-1);
    if (!latest)
      throw new Error('Pending EIR document has no extraction attempt.');
    return {
      document,
      attemptNumber: latest.attemptNumber,
      ocrResult: validateEnvelope(
        latest.extractedFields,
        document.id,
        latest.attemptNumber,
        document.sha256,
      ),
    };
  }

  async readHistory(documentId: string): Promise<PendingEirReadback[]> {
    const document = await this.repository.findPendingDocument(documentId);
    if (!document) return [];
    const attempts = await this.repository.findAttempts(documentId);
    return attempts.map((attempt) => ({
      document,
      attemptNumber: attempt.attemptNumber,
      ocrResult: validateEnvelope(
        attempt.extractedFields,
        document.id,
        attempt.attemptNumber,
        document.sha256,
      ),
    }));
  }

  async readDocumentHistory(documentId: string): Promise<PendingEirReadback[]> {
    const document = await this.repository.findDocument(documentId);
    if (!document) return [];
    const attempts = await this.repository.findAttempts(documentId);
    if (!attempts.length)
      throw new Error('EIR document has no extraction attempt.');
    return attempts.map((attempt) => ({
      document,
      attemptNumber: attempt.attemptNumber,
      ocrResult: validateEnvelope(
        attempt.extractedFields,
        document.id,
        attempt.attemptNumber,
        document.sha256,
      ),
    }));
  }

  listRecentSyntheticDocuments(limit: number) {
    return this.repository.findRecentSyntheticDocuments(limit);
  }

  listRecentDocuments(limit: number) {
    return this.repository.findRecentDocuments(limit);
  }

  isUsingLocalStore(): boolean {
    return this.repository.isUsingLocalStore();
  }

  readLocalPreview(documentId: string) {
    return this.repository.readLocalPreview(documentId);
  }

  findSessionIdempotent(
    uploaderUserId: string,
    idempotencyKeySha256: string,
    requestFingerprint: string,
  ) {
    return this.repository.findSessionIdempotent(
      uploaderUserId,
      idempotencyKeySha256,
      requestFingerprint,
    );
  }

  findActiveDuplicates(sha256: string, excludeId?: string) {
    return this.repository.findActiveDuplicates(sha256, excludeId);
  }

  findOriginalMetadata(documentId: string) {
    return this.repository.findOriginalMetadata(documentId);
  }

  readOriginal(documentId: string) {
    return this.repository.readOriginal(documentId);
  }

  purgeExpiredOriginals(dryRun: boolean) {
    return this.repository.purgeExpiredOriginals(dryRun);
  }

  readReviewRevision(documentId: string): Promise<number> {
    return this.repository.findReviewRevision(documentId);
  }
}
