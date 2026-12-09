import { Injectable } from '@nestjs/common';
import {
  Prisma,
  type DataLabel,
  type PhieuEir,
} from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import type { EirAttemptEnvelopeV1 } from './eir-persistence.types';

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

  async findAttempts(documentId: string) {
    return this.prisma.banGhiEir.findMany({
      where: { eirId: documentId },
      orderBy: { attemptNumber: 'asc' },
    });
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
