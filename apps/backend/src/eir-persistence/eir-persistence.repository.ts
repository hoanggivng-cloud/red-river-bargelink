import { Injectable } from '@nestjs/common';
import {
  Prisma,
  type DataLabel,
  type EirStatus,
  type PhieuEir,
} from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import {
  type EirAttemptEnvelopeV1,
  type EirConfirmedDataV1,
} from './eir-persistence.types';
import { EirLifecyclePersistenceError } from './eir-lifecycle.errors';
import {
  eirSnapshotHash,
  ocrResponseFromEnvelope,
} from './eir-review-snapshot';

export interface EirLifecycleWriteInput {
  documentId: string;
  expectedAttemptNumber: number;
  expectedSnapshotHash: string;
  expectedRevision: number;
  reason?: string;
  safeContext: Prisma.InputJsonValue;
  confirmedFields?: EirConfirmedDataV1;
}

export interface EirLifecycleWriteResult {
  revision: number;
  occurredAt: Date;
}

@Injectable()
export class EirPersistenceRepository {
  constructor(private readonly prisma: PrismaService) {}

  async createPendingDocument(input: {
    shipmentId?: string;
    originalFilename: string | null;
    mimeType: string;
    fileSizeBytes: bigint;
    sha256: string;
    dataLabel: DataLabel;
    envelope: EirAttemptEnvelopeV1;
  }): Promise<{ document: PhieuEir; attemptNumber: number }> {
    return this.withSerializableRetry(async () =>
      this.prisma.$transaction(
        async (tx) => {
          const document = await tx.phieuEir.create({
            data: {
              shipmentId: input.shipmentId,
              storageKey: null,
              originalFilename: input.originalFilename,
              mimeType: input.mimeType,
              fileSizeBytes: input.fileSizeBytes,
              sha256: input.sha256,
              dataLabel: input.dataLabel,
              status: 'pending',
            },
          });
          const envelope = { ...input.envelope, documentId: document.id };
          await tx.banGhiEir.create({
            data: {
              eirId: document.id,
              attemptNumber: 1,
              ocrProvider: input.envelope.ocrResponse.engine.name,
              ocrVersion: input.envelope.ocrResponse.engine.version,
              extractedFields: envelope as unknown as Prisma.InputJsonValue,
            },
          });
          return { document, attemptNumber: 1 };
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      ),
    );
  }

  async appendPendingAttempt(
    documentId: string,
    envelope: EirAttemptEnvelopeV1,
  ): Promise<number> {
    return this.withSerializableRetry(async () =>
      this.prisma.$transaction(
        async (tx) => {
          const document = await tx.phieuEir.findUnique({
            where: { id: documentId },
          });
          if (!document || document.status !== 'pending')
            throw new Error('EIR_PENDING_DOCUMENT_NOT_FOUND');
          const latest = await tx.banGhiEir.aggregate({
            where: { eirId: documentId },
            _max: { attemptNumber: true },
          });
          const attemptNumber = (latest._max.attemptNumber ?? 0) + 1;
          await tx.banGhiEir.create({
            data: {
              eirId: documentId,
              attemptNumber,
              ocrProvider: envelope.ocrResponse.engine.name,
              ocrVersion: envelope.ocrResponse.engine.version,
              extractedFields: {
                ...envelope,
                attemptNumber,
                documentId,
              } as unknown as Prisma.InputJsonValue,
            },
          });
          return attemptNumber;
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      ),
    );
  }

  async findPendingDocument(documentId: string): Promise<PhieuEir | null> {
    return this.prisma.phieuEir.findFirst({
      where: { id: documentId, status: 'pending' },
    });
  }

  findDocument(documentId: string): Promise<PhieuEir | null> {
    return this.prisma.phieuEir.findUnique({ where: { id: documentId } });
  }

  findRecentSyntheticDocuments(limit: number): Promise<PhieuEir[]> {
    return this.prisma.phieuEir.findMany({
      where: { dataLabel: 'synthetic' },
      orderBy: [{ uploadedAt: 'desc' }, { id: 'desc' }],
      take: limit,
    });
  }

  async findAttempts(documentId: string) {
    return this.prisma.banGhiEir.findMany({
      where: { eirId: documentId },
      orderBy: { attemptNumber: 'asc' },
    });
  }

  async findReviewRevision(documentId: string): Promise<number> {
    const revision = await this.prisma.eirReviewAudit.aggregate({
      where: { eirId: documentId },
      _max: { revision: true },
    });
    return revision._max.revision ?? 0;
  }

  findDocumentStatus(documentId: string): Promise<EirStatus | null> {
    return this.prisma.phieuEir
      .findUnique({ where: { id: documentId }, select: { status: true } })
      .then((document) => document?.status ?? null);
  }

  findReviewAudits(documentId: string) {
    return this.prisma.eirReviewAudit.findMany({
      where: { eirId: documentId },
      orderBy: { revision: 'asc' },
    });
  }

  async confirmPendingDocument(
    input: EirLifecycleWriteInput,
  ): Promise<EirLifecycleWriteResult> {
    return this.writeTerminalTransition(input, 'confirmed');
  }

  async rejectPendingDocument(
    input: EirLifecycleWriteInput,
  ): Promise<EirLifecycleWriteResult> {
    return this.writeTerminalTransition(input, 'rejected');
  }

  private async writeTerminalTransition(
    input: EirLifecycleWriteInput,
    eventType: 'confirmed' | 'rejected',
  ): Promise<EirLifecycleWriteResult> {
    let rejectionReason: string | null = null;
    if (eventType === 'confirmed' && !input.confirmedFields)
      throw new EirLifecyclePersistenceError(
        'EIR_CONFIRMATION_PAYLOAD_REQUIRED',
      );
    if (eventType === 'rejected') {
      const trimmedReason = input.reason?.trim();
      if (
        input.confirmedFields !== undefined ||
        !trimmedReason ||
        [...trimmedReason].length > 500
      )
        throw new EirLifecyclePersistenceError('EIR_REJECTION_REASON_INVALID');
      rejectionReason = trimmedReason;
    }

    try {
      return await this.prisma.$transaction(
        async (tx) => {
          const locked = await tx.$queryRaw<Array<{ id: string }>>`
            SELECT "id" FROM "phieu_eir" WHERE "id" = ${input.documentId}::uuid FOR UPDATE
          `;
          if (!locked.length)
            throw new EirLifecyclePersistenceError('EIR_DOCUMENT_NOT_FOUND');

          const document = await tx.phieuEir.findUnique({
            where: { id: input.documentId },
          });
          if (!document)
            throw new EirLifecyclePersistenceError('EIR_DOCUMENT_NOT_FOUND');
          if (document.status !== 'pending')
            throw new EirLifecyclePersistenceError('EIR_DOCUMENT_NOT_PENDING');

          const latest = await tx.banGhiEir.findFirst({
            where: { eirId: input.documentId },
            orderBy: { attemptNumber: 'desc' },
          });
          if (!latest)
            throw new EirLifecyclePersistenceError('EIR_REVIEW_SNAPSHOT_STALE');
          if (latest.attemptNumber !== input.expectedAttemptNumber)
            throw new EirLifecyclePersistenceError('EIR_REVIEW_SNAPSHOT_STALE');

          const currentSnapshotHash = eirSnapshotHash({
            documentId: document.id,
            contentSha256: document.sha256,
            attemptNumber: latest.attemptNumber,
            ocrResponse: ocrResponseFromEnvelope(latest.extractedFields),
          });
          if (currentSnapshotHash !== input.expectedSnapshotHash)
            throw new EirLifecyclePersistenceError('EIR_REVIEW_SNAPSHOT_STALE');

          const revisionResult = await tx.eirReviewAudit.aggregate({
            where: { eirId: input.documentId },
            _max: { revision: true },
          });
          const currentRevision = revisionResult._max.revision ?? 0;
          if (currentRevision !== input.expectedRevision)
            throw new EirLifecyclePersistenceError('EIR_REVIEW_SNAPSHOT_STALE');

          const now = new Date();
          const updated = await tx.phieuEir.updateMany({
            where: { id: input.documentId, status: 'pending' },
            data: {
              status: eventType,
              confirmedAt: eventType === 'confirmed' ? now : null,
              confirmedFields:
                eventType === 'confirmed' && input.confirmedFields
                  ? (input.confirmedFields as unknown as Prisma.InputJsonValue)
                  : Prisma.DbNull,
            },
          });
          if (updated.count !== 1)
            throw new EirLifecyclePersistenceError('EIR_REVIEW_CONFLICT');

          const audit = await tx.eirReviewAudit.create({
            data: {
              eirId: input.documentId,
              eventType,
              sourceAttemptNumber: latest.attemptNumber,
              revision: currentRevision + 1,
              resultingStatus: eventType,
              reason: rejectionReason,
              safeContext: input.safeContext,
              actorId: null,
              actorVerification: 'unverified',
              actorSource: 'local_demo',
            },
            select: { revision: true, occurredAt: true },
          });
          return { revision: audit.revision, occurredAt: audit.occurredAt };
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      );
    } catch (error) {
      if (error instanceof EirLifecyclePersistenceError) throw error;
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        ['P2002', 'P2034'].includes(error.code)
      )
        throw new EirLifecyclePersistenceError('EIR_REVIEW_CONFLICT');
      throw error;
    }
  }

  private async withSerializableRetry<T>(
    operation: () => Promise<T>,
  ): Promise<T> {
    for (let attempt = 0; ; attempt += 1) {
      try {
        return await operation();
      } catch (error) {
        const code =
          error instanceof Prisma.PrismaClientKnownRequestError
            ? error.code
            : undefined;
        if (!['P2002', 'P2034'].includes(code ?? '') || attempt >= 2)
          throw error;
      }
    }
  }
}
