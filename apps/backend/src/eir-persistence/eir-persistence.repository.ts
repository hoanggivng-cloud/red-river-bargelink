import {
  ConflictException,
  ForbiddenException,
  Injectable,
  Optional,
} from '@nestjs/common';
import { AuthService } from '../auth/auth.service';
import type { AuthContext } from '../auth/auth.types';
import { ConfigService } from '@nestjs/config';
import {
  Prisma,
  type DataLabel,
  type EirStatus,
  type PhieuEir,
} from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { EirLocalFileStore } from './eir-local-file-store';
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

/** Synthetic session upload policy (F3 integrity, 16/12/2026). */
export const EIR_ORIGINAL_RETENTION_MS = 7 * 24 * 60 * 60 * 1000;
export interface EirSessionUploadOptions {
  idempotencyKeySha256: string;
  requestFingerprint: string;
  duplicateAcknowledged: boolean;
  original: Buffer;
}
export interface EirDuplicateSummary {
  id: string;
  status: EirStatus;
  uploadedAt: Date;
}
export type EirIdempotentLookup =
  | { kind: 'none' }
  | { kind: 'replay'; document: PhieuEir }
  | { kind: 'mismatch' };

export function idempotencyKeyReused(): ConflictException {
  return new ConflictException({
    code: 'EIR_IDEMPOTENCY_KEY_REUSED',
    message:
      'This Idempotency-Key was already used for a different document by this uploader.',
  });
}
export function duplicateContent(
  duplicates: EirDuplicateSummary[],
): ConflictException {
  return new ConflictException({
    code: 'EIR_DUPLICATE_CONTENT',
    message:
      'Identical document bytes are already pending or confirmed. Re-submit with duplicateAcknowledged=true to keep a separate review record.',
    duplicates: duplicates.map((d) => ({
      id: d.id,
      status: d.status,
      uploadedAt: d.uploadedAt.toISOString(),
    })),
  });
}

export interface EirLifecycleWriteResult {
  revision: number;
  occurredAt: Date;
}

@Injectable()
export class EirPersistenceRepository {
  private cachedLocalStore: EirLocalFileStore | null | undefined;

  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly config?: ConfigService,
    @Optional() private readonly auth?: AuthService,
  ) {}

  onModuleInit(): void {
    void this.localStore;
  }
  onModuleDestroy(): void {
    this.cachedLocalStore?.close();
  }

  private get localStore(): EirLocalFileStore | null {
    if (this.cachedLocalStore !== undefined) return this.cachedLocalStore;
    const env = this.config?.get<string>('NODE_ENV', '') ?? '';
    const storePath =
      this.config?.get<string>('EIR_LOCAL_STORE_PATH', '') ?? '';
    if (
      this.config?.get<boolean>('EIR_LOCAL_DEMO_ENABLED', false) === true &&
      !storePath.trim()
    )
      throw new Error(
        'EIR_LOCAL_STORE_PATH is required for local demo; PostgreSQL fallback forbidden.',
      );
    if (
      ['development', 'test'].includes(env) &&
      typeof storePath === 'string' &&
      storePath.trim().length > 0
    ) {
      this.cachedLocalStore = new EirLocalFileStore(storePath.trim());
    } else {
      this.cachedLocalStore = null;
    }
    return this.cachedLocalStore;
  }

  isUsingLocalStore(): boolean {
    return this.localStore !== null;
  }

  saveLocalPreview(documentId: string, buffer: Buffer): void {
    this.localStore?.savePreview(documentId, buffer);
  }

  readLocalPreview(
    documentId: string,
  ): { buffer: Buffer; mimeType: string; filename: string | null } | null {
    return this.localStore?.readPreview(documentId) ?? null;
  }

  async createPendingDocument(
    input: {
      shipmentId?: string;
      originalFilename: string | null;
      mimeType: string;
      fileSizeBytes: bigint;
      sha256: string;
      dataLabel: DataLabel;
      envelope: EirAttemptEnvelopeV1;
    },
    context?: AuthContext,
    session?: EirSessionUploadOptions,
  ): Promise<{
    document: PhieuEir;
    attemptNumber: number;
    replayed: boolean;
  }> {
    if (context) this.assertVerifiedStorage(input.dataLabel);
    if (session && !context)
      throw new ForbiddenException('Session context required');
    if (this.localStore) {
      const created = this.localStore.createPendingDocument(input);
      return { ...created, replayed: false };
    }
    return this.withSerializableRetry(async () =>
      this.prisma.$transaction(
        async (tx) => {
          const uploader = context
            ? await this.auth!.authorizeInTransaction(tx, context, 'eir:upload')
            : null;
          let duplicateOfId: string | null = null;
          if (session && uploader) {
            const existing = await tx.phieuEir.findUnique({
              where: {
                uploaderUserId_idempotencyKeySha256: {
                  uploaderUserId: uploader.actorId,
                  idempotencyKeySha256: session.idempotencyKeySha256,
                },
              },
            });
            if (existing) {
              if (existing.requestFingerprint !== session.requestFingerprint)
                throw idempotencyKeyReused();
              return { document: existing, attemptNumber: 1, replayed: true };
            }
            const duplicates = await this.activeDuplicates(tx, input.sha256);
            if (duplicates.length && !session.duplicateAcknowledged)
              throw duplicateContent(duplicates);
            duplicateOfId = duplicates[0]?.id ?? null;
          }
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
              uploaderUserId: uploader?.actorId ?? null,
              ...(session
                ? {
                    idempotencyKeySha256: session.idempotencyKeySha256,
                    requestFingerprint: session.requestFingerprint,
                    duplicateOfId,
                  }
                : {}),
            },
          });
          if (session) {
            const [{ now }] = await tx.$queryRaw<
              Array<{ now: Date }>
            >`SELECT clock_timestamp() AS now`;
            await tx.eirOriginalDocument.create({
              data: {
                eirId: document.id,
                content: new Uint8Array(session.original),
                sha256: input.sha256,
                mimeType: input.mimeType,
                sizeBytes: session.original.length,
                storedAt: now,
                retainUntil: new Date(
                  now.getTime() + EIR_ORIGINAL_RETENTION_MS,
                ),
              },
            });
          }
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
          return { document, attemptNumber: 1, replayed: false };
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      ),
    );
  }

  /**
   * Pending or confirmed session documents with identical bytes. Scope: verified
   * session uploads (uploader recorded) with synthetic provenance; rejected
   * documents are not blocking, so a corrected re-upload after rejection works.
   */
  private activeDuplicates(
    tx: Prisma.TransactionClient | PrismaService,
    sha256: string,
    excludeId?: string,
  ): Promise<EirDuplicateSummary[]> {
    return tx.phieuEir.findMany({
      where: {
        sha256,
        uploaderUserId: { not: null },
        dataLabel: 'synthetic',
        status: { in: ['pending', 'confirmed'] },
        ...(excludeId ? { id: { not: excludeId } } : {}),
      },
      orderBy: [{ uploadedAt: 'asc' }, { id: 'asc' }],
      select: { id: true, status: true, uploadedAt: true },
    });
  }

  async findSessionIdempotent(
    uploaderUserId: string,
    idempotencyKeySha256: string,
    requestFingerprint: string,
  ): Promise<EirIdempotentLookup> {
    const existing = await this.prisma.phieuEir.findUnique({
      where: {
        uploaderUserId_idempotencyKeySha256: {
          uploaderUserId,
          idempotencyKeySha256,
        },
      },
    });
    if (!existing) return { kind: 'none' };
    return existing.requestFingerprint === requestFingerprint
      ? { kind: 'replay', document: existing }
      : { kind: 'mismatch' };
  }

  findActiveDuplicates(sha256: string, excludeId?: string) {
    return this.activeDuplicates(this.prisma, sha256, excludeId);
  }

  findOriginalMetadata(documentId: string) {
    return this.prisma.eirOriginalDocument.findUnique({
      where: { eirId: documentId },
      select: {
        sha256: true,
        mimeType: true,
        sizeBytes: true,
        storedAt: true,
        retainUntil: true,
      },
    });
  }

  async readOriginal(documentId: string) {
    const [{ now }] = await this.prisma.$queryRaw<
      Array<{ now: Date }>
    >`SELECT clock_timestamp() AS now`;
    const original = await this.prisma.eirOriginalDocument.findUnique({
      where: { eirId: documentId },
    });
    return { original, now };
  }

  /** Retention: deletes only expired original bytes; metadata and audit stay. */
  async purgeExpiredOriginals(dryRun: boolean) {
    const [{ now }] = await this.prisma.$queryRaw<
      Array<{ now: Date }>
    >`SELECT clock_timestamp() AS now`;
    const where = { retainUntil: { lte: now } };
    const expired = await this.prisma.eirOriginalDocument.findMany({
      where,
      select: { eirId: true },
      orderBy: { retainUntil: 'asc' },
    });
    if (dryRun) return { now, dryRun, count: expired.length, deleted: 0 };
    const deleted = await this.prisma.eirOriginalDocument.deleteMany({ where });
    return { now, dryRun, count: expired.length, deleted: deleted.count };
  }

  async appendPendingAttempt(
    documentId: string,
    envelope: EirAttemptEnvelopeV1,
  ): Promise<number> {
    if (this.localStore)
      return this.localStore.appendPendingAttempt(documentId, envelope);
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
    if (this.localStore) return this.localStore.findPendingDocument(documentId);
    return this.prisma.phieuEir.findFirst({
      where: { id: documentId, status: 'pending' },
    });
  }

  findDocument(documentId: string): Promise<PhieuEir | null> {
    if (this.localStore)
      return Promise.resolve(this.localStore.findDocument(documentId));
    return this.prisma.phieuEir.findUnique({ where: { id: documentId } });
  }

  findRecentSessionDocuments(limit: number): Promise<PhieuEir[]> {
    this.assertVerifiedStorage();
    return this.prisma.phieuEir.findMany({
      where: { dataLabel: 'synthetic', uploaderUserId: { not: null } },
      take: limit,
      orderBy: [{ uploadedAt: 'desc' }, { id: 'asc' }],
    });
  }

  findRecentSyntheticDocuments(limit: number): Promise<PhieuEir[]> {
    if (this.localStore)
      return Promise.resolve(
        this.localStore.findRecentSyntheticDocuments(limit),
      );
    return this.prisma.phieuEir.findMany({
      where: { dataLabel: 'synthetic' },
      orderBy: [{ uploadedAt: 'desc' }, { id: 'desc' }],
      take: limit,
    });
  }

  findRecentDocuments(limit: number): Promise<PhieuEir[]> {
    if (this.localStore)
      return Promise.resolve(this.localStore.findRecentDocuments(limit));
    return this.prisma.phieuEir.findMany({
      orderBy: [{ uploadedAt: 'desc' }, { id: 'desc' }],
      take: limit,
    });
  }

  async findAttempts(documentId: string) {
    if (this.localStore) return this.localStore.findAttempts(documentId);
    return this.prisma.banGhiEir.findMany({
      where: { eirId: documentId },
      orderBy: { attemptNumber: 'asc' },
    });
  }

  async findReviewRevision(documentId: string): Promise<number> {
    if (this.localStore) return this.localStore.findReviewRevision(documentId);
    const revision = await this.prisma.eirReviewAudit.aggregate({
      where: { eirId: documentId },
      _max: { revision: true },
    });
    return revision._max.revision ?? 0;
  }

  findDocumentStatus(documentId: string): Promise<EirStatus | null> {
    if (this.localStore)
      return Promise.resolve(this.localStore.findDocumentStatus(documentId));
    return this.prisma.phieuEir
      .findUnique({ where: { id: documentId }, select: { status: true } })
      .then((document) => document?.status ?? null);
  }

  findReviewAudits(documentId: string) {
    if (this.localStore)
      return Promise.resolve(this.localStore.findReviewAudits(documentId));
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

  confirmVerifiedDocument(input: EirLifecycleWriteInput, context: AuthContext) {
    if (!context) throw new ForbiddenException('Session context required');
    return this.writeTerminalTransition(input, 'confirmed', context);
  }

  rejectVerifiedDocument(input: EirLifecycleWriteInput, context: AuthContext) {
    if (!context) throw new ForbiddenException('Session context required');
    return this.writeTerminalTransition(input, 'rejected', context);
  }

  private assertVerifiedStorage(dataLabel = 'synthetic'): void {
    const database = new URL(
      this.config?.get<string>(
        'DATABASE_URL',
        'postgresql://invalid/disabled',
      ) ?? 'postgresql://invalid/disabled',
    );
    if (
      !['127.0.0.1', 'localhost', '[::1]'].includes(database.hostname) ||
      !decodeURIComponent(database.pathname).endsWith('_test') ||
      ['55434', '55439'].includes(database.port)
    )
      throw new ForbiddenException({
        code: 'EIR_VERIFIED_STORAGE_REQUIRED',
        message:
          'Verified workflow is limited to disposable loopback test databases.',
      });
    if (
      !this.auth ||
      this.config?.get<boolean>('AUTH_ENABLED', false) !== true ||
      !['development', 'test'].includes(
        this.config?.get<string>('NODE_ENV', '') ?? '',
      ) ||
      this.config?.get<string>('EIR_LOCAL_STORE_PATH', '').trim() ||
      this.localStore ||
      dataLabel !== 'synthetic'
    )
      throw new ForbiddenException({
        code: 'EIR_VERIFIED_STORAGE_REQUIRED',
        message:
          'Verified EIR review requires isolated synthetic PostgreSQL persistence.',
      });
  }

  private async writeTerminalTransition(
    input: EirLifecycleWriteInput,
    eventType: 'confirmed' | 'rejected',
    context?: AuthContext,
  ): Promise<EirLifecycleWriteResult> {
    if (context) this.assertVerifiedStorage();
    if (this.localStore)
      return this.localStore.writeTerminalTransition(input, eventType);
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
          const actor = context
            ? await this.auth!.authorizeInTransaction(tx, context, 'eir:review')
            : null;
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
          if (context) {
            this.assertVerifiedStorage(document.dataLabel);
            if (!document.uploaderUserId)
              throw new ForbiddenException({
                code: 'EIR_UPLOADER_UNKNOWN',
                message:
                  'Verified uploader is required; legacy identity cannot be inferred.',
              });
            if (document.uploaderUserId === actor!.actorId)
              throw new ForbiddenException({
                code: 'EIR_SELF_REVIEW_DENIED',
                message: 'A different verified uploader is required.',
              });
          } else if (document.uploaderUserId) {
            throw new ForbiddenException({
              code: 'EIR_VERIFIED_REVIEW_REQUIRED',
              message: 'Session-bound documents cannot use legacy review.',
            });
          }
          if (document.status !== 'pending')
            throw new EirLifecyclePersistenceError('EIR_DOCUMENT_NOT_PENDING');
          if (context && eventType === 'confirmed') {
            // Identical bytes may be uploaded again (acknowledged), but only one
            // session document per content can be confirmed and counted.
            const confirmedTwin = await tx.phieuEir.findFirst({
              where: {
                sha256: document.sha256,
                id: { not: document.id },
                uploaderUserId: { not: null },
                status: 'confirmed',
              },
              select: { id: true },
            });
            if (confirmedTwin)
              throw new ConflictException({
                code: 'EIR_DUPLICATE_ALREADY_CONFIRMED',
                message:
                  'A document with identical bytes is already confirmed; reject this duplicate instead.',
                duplicateOfId: confirmedTwin.id,
              });
          }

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

          const now = context
            ? (
                await tx.$queryRaw<
                  Array<{ now: Date }>
                >`SELECT clock_timestamp() AS now`
              )[0].now
            : new Date();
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
              occurredAt: context ? now : undefined,
              sourceAttemptNumber: latest.attemptNumber,
              revision: currentRevision + 1,
              resultingStatus: eventType,
              reason: rejectionReason,
              safeContext: input.safeContext,
              reviewerUserId: actor?.actorId ?? null,
              actorId: actor?.actorId ?? null,
              actorVerification: actor?.actorVerification ?? 'unverified',
              actorSource: actor?.actorSource ?? 'local_demo',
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
