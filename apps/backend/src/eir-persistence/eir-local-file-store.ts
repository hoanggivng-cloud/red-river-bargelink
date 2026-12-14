import { randomUUID } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import type {
  BanGhiEir,
  DataLabel,
  EirReviewAudit,
  EirStatus,
  PhieuEir,
  Prisma,
} from '../generated/prisma/client';
import { EirLifecyclePersistenceError } from './eir-lifecycle.errors';
import type { EirAttemptEnvelopeV1 } from './eir-persistence.types';
import {
  eirSnapshotHash,
  ocrResponseFromEnvelope,
} from './eir-review-snapshot';
import type {
  EirLifecycleWriteInput,
  EirLifecycleWriteResult,
} from './eir-persistence.repository';

interface StoredDocumentJson {
  id: string;
  shipmentId: string | null;
  storageKey: string | null;
  originalFilename: string | null;
  mimeType: string;
  fileSizeBytes: string;
  sha256: string;
  status: EirStatus;
  dataLabel: DataLabel;
  uploadedAt: string;
  confirmedAt: string | null;
  confirmedFields: Prisma.JsonValue | null;
}

interface StoredAttemptJson {
  id: string;
  eirId: string;
  attemptNumber: number;
  ocrProvider: string | null;
  ocrVersion: string | null;
  extractedFields: Prisma.JsonValue;
  confidenceByField: Prisma.JsonValue | null;
  validationErrors: Prisma.JsonValue | null;
  confirmedFields: Prisma.JsonValue | null;
  confirmedBy: string | null;
  createdAt: string;
  confirmedAt: string | null;
}

interface StoredAuditJson {
  id: string;
  eirId: string;
  eventType: 'confirmed' | 'rejected';
  occurredAt: string;
  sourceAttemptNumber: number;
  revision: number;
  resultingStatus: EirStatus;
  reason: string | null;
  safeContext: Prisma.JsonValue;
  actorId: string | null;
  actorVerification: 'verified' | 'unverified';
  actorSource: string;
}

interface StoreFileShape {
  schema: 'bargelink.eir-local-store.v1';
  documents: StoredDocumentJson[];
  attempts: StoredAttemptJson[];
  audits: StoredAuditJson[];
}

function hydrateDocument(raw: StoredDocumentJson): PhieuEir {
  return {
    id: raw.id,
    shipmentId: raw.shipmentId,
    storageKey: raw.storageKey,
    originalFilename: raw.originalFilename,
    mimeType: raw.mimeType,
    fileSizeBytes: BigInt(raw.fileSizeBytes),
    sha256: raw.sha256,
    status: raw.status,
    dataLabel: raw.dataLabel,
    uploadedAt: new Date(raw.uploadedAt),
    confirmedAt: raw.confirmedAt ? new Date(raw.confirmedAt) : null,
    confirmedFields: raw.confirmedFields,
  };
}

function hydrateAttempt(raw: StoredAttemptJson): BanGhiEir {
  return {
    id: raw.id,
    eirId: raw.eirId,
    attemptNumber: raw.attemptNumber,
    ocrProvider: raw.ocrProvider,
    ocrVersion: raw.ocrVersion,
    extractedFields: raw.extractedFields,
    confidenceByField: raw.confidenceByField,
    validationErrors: raw.validationErrors,
    confirmedFields: raw.confirmedFields,
    confirmedBy: raw.confirmedBy,
    createdAt: new Date(raw.createdAt),
    confirmedAt: raw.confirmedAt ? new Date(raw.confirmedAt) : null,
  };
}

function hydrateAudit(raw: StoredAuditJson): EirReviewAudit {
  return {
    id: raw.id,
    eirId: raw.eirId,
    eventType: raw.eventType,
    occurredAt: new Date(raw.occurredAt),
    sourceAttemptNumber: raw.sourceAttemptNumber,
    revision: raw.revision,
    resultingStatus: raw.resultingStatus,
    reason: raw.reason,
    safeContext: raw.safeContext,
    actorId: raw.actorId,
    actorVerification: raw.actorVerification,
    actorSource: raw.actorSource,
  };
}

export class EirLocalFileStore {
  private readonly filePath: string;
  private readonly previewsDir: string;

  constructor(storePath: string) {
    this.filePath = resolve(process.cwd(), storePath);
    this.previewsDir = join(dirname(this.filePath), 'eir-previews');
  }

  private load(): StoreFileShape {
    if (!existsSync(this.filePath)) {
      return {
        schema: 'bargelink.eir-local-store.v1',
        documents: [],
        attempts: [],
        audits: [],
      };
    }
    const text = readFileSync(this.filePath, 'utf8');
    const parsed = JSON.parse(text) as Partial<StoreFileShape>;
    return {
      schema: 'bargelink.eir-local-store.v1',
      documents: Array.isArray(parsed.documents) ? parsed.documents : [],
      attempts: Array.isArray(parsed.attempts) ? parsed.attempts : [],
      audits: Array.isArray(parsed.audits) ? parsed.audits : [],
    };
  }

  private save(state: StoreFileShape): void {
    mkdirSync(dirname(this.filePath), { recursive: true });
    const tempPath = `${this.filePath}.${process.pid}.${Date.now()}.tmp`;
    writeFileSync(tempPath, JSON.stringify(state, null, 2), 'utf8');
    renameSync(tempPath, this.filePath);
  }

  savePreview(documentId: string, buffer: Buffer): void {
    mkdirSync(this.previewsDir, { recursive: true });
    writeFileSync(join(this.previewsDir, `${documentId}.bin`), buffer);
  }

  readPreview(
    documentId: string,
  ): { buffer: Buffer; mimeType: string; filename: string | null } | null {
    const state = this.load();
    const doc = state.documents.find((item) => item.id === documentId);
    if (!doc) return null;
    const binPath = join(this.previewsDir, `${documentId}.bin`);
    if (!existsSync(binPath)) return null;
    return {
      buffer: readFileSync(binPath),
      mimeType: doc.mimeType,
      filename: doc.originalFilename,
    };
  }

  createPendingDocument(input: {
    shipmentId?: string;
    originalFilename: string | null;
    mimeType: string;
    fileSizeBytes: bigint;
    sha256: string;
    dataLabel: DataLabel;
    envelope: EirAttemptEnvelopeV1;
  }): { document: PhieuEir; attemptNumber: number } {
    const state = this.load();
    const id = randomUUID();
    const nowIso = new Date().toISOString();
    const docJson: StoredDocumentJson = {
      id,
      shipmentId: input.shipmentId ?? null,
      storageKey: null,
      originalFilename: input.originalFilename,
      mimeType: input.mimeType,
      fileSizeBytes: input.fileSizeBytes.toString(),
      sha256: input.sha256,
      status: 'pending',
      dataLabel: input.dataLabel,
      uploadedAt: nowIso,
      confirmedAt: null,
      confirmedFields: null,
    };
    const envelope: EirAttemptEnvelopeV1 = {
      ...input.envelope,
      documentId: id,
      attemptNumber: 1,
    };
    const attemptJson: StoredAttemptJson = {
      id: randomUUID(),
      eirId: id,
      attemptNumber: 1,
      ocrProvider: envelope.ocrResponse.engine.name,
      ocrVersion: envelope.ocrResponse.engine.version,
      extractedFields: envelope as unknown as Prisma.JsonValue,
      confidenceByField: null,
      validationErrors: null,
      confirmedFields: null,
      confirmedBy: null,
      createdAt: nowIso,
      confirmedAt: null,
    };
    state.documents.push(docJson);
    state.attempts.push(attemptJson);
    this.save(state);
    return { document: hydrateDocument(docJson), attemptNumber: 1 };
  }

  appendPendingAttempt(
    documentId: string,
    envelope: EirAttemptEnvelopeV1,
  ): number {
    const state = this.load();
    const doc = state.documents.find((item) => item.id === documentId);
    if (!doc || doc.status !== 'pending')
      throw new Error('EIR_PENDING_DOCUMENT_NOT_FOUND');
    const existing = state.attempts.filter((item) => item.eirId === documentId);
    const attemptNumber =
      existing.reduce((max, item) => Math.max(max, item.attemptNumber), 0) + 1;
    const nextAttempt: StoredAttemptJson = {
      id: randomUUID(),
      eirId: documentId,
      attemptNumber,
      ocrProvider: envelope.ocrResponse.engine.name,
      ocrVersion: envelope.ocrResponse.engine.version,
      extractedFields: {
        ...envelope,
        documentId,
        attemptNumber,
      } as unknown as Prisma.JsonValue,
      confidenceByField: null,
      validationErrors: null,
      confirmedFields: null,
      confirmedBy: null,
      createdAt: new Date().toISOString(),
      confirmedAt: null,
    };
    state.attempts.push(nextAttempt);
    this.save(state);
    return attemptNumber;
  }

  findPendingDocument(documentId: string): PhieuEir | null {
    const doc = this.load().documents.find(
      (item) => item.id === documentId && item.status === 'pending',
    );
    return doc ? hydrateDocument(doc) : null;
  }

  findDocument(documentId: string): PhieuEir | null {
    const doc = this.load().documents.find((item) => item.id === documentId);
    return doc ? hydrateDocument(doc) : null;
  }

  findRecentSyntheticDocuments(limit: number): PhieuEir[] {
    return this.load()
      .documents.filter((item) => item.dataLabel === 'synthetic')
      .sort(
        (a, b) =>
          b.uploadedAt.localeCompare(a.uploadedAt) || b.id.localeCompare(a.id),
      )
      .slice(0, limit)
      .map(hydrateDocument);
  }

  findRecentDocuments(limit: number): PhieuEir[] {
    return this.load()
      .documents.sort(
        (a, b) =>
          b.uploadedAt.localeCompare(a.uploadedAt) || b.id.localeCompare(a.id),
      )
      .slice(0, limit)
      .map(hydrateDocument);
  }

  findAttempts(documentId: string): BanGhiEir[] {
    return this.load()
      .attempts.filter((item) => item.eirId === documentId)
      .sort((a, b) => a.attemptNumber - b.attemptNumber)
      .map(hydrateAttempt);
  }

  findReviewRevision(documentId: string): number {
    return this.load()
      .audits.filter((item) => item.eirId === documentId)
      .reduce((max, item) => Math.max(max, item.revision), 0);
  }

  findDocumentStatus(documentId: string): EirStatus | null {
    return (
      this.load().documents.find((item) => item.id === documentId)?.status ??
      null
    );
  }

  findReviewAudits(documentId: string): EirReviewAudit[] {
    return this.load()
      .audits.filter((item) => item.eirId === documentId)
      .sort((a, b) => a.revision - b.revision)
      .map(hydrateAudit);
  }

  writeTerminalTransition(
    input: EirLifecycleWriteInput,
    eventType: 'confirmed' | 'rejected',
  ): EirLifecycleWriteResult {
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

    const state = this.load();
    const doc = state.documents.find((item) => item.id === input.documentId);
    if (!doc) throw new EirLifecyclePersistenceError('EIR_DOCUMENT_NOT_FOUND');
    if (doc.status !== 'pending')
      throw new EirLifecyclePersistenceError('EIR_DOCUMENT_NOT_PENDING');

    const latest = state.attempts
      .filter((item) => item.eirId === input.documentId)
      .sort((a, b) => b.attemptNumber - a.attemptNumber)[0];
    if (!latest || latest.attemptNumber !== input.expectedAttemptNumber)
      throw new EirLifecyclePersistenceError('EIR_REVIEW_SNAPSHOT_STALE');

    const currentSnapshotHash = eirSnapshotHash({
      documentId: doc.id,
      contentSha256: doc.sha256,
      attemptNumber: latest.attemptNumber,
      ocrResponse: ocrResponseFromEnvelope(latest.extractedFields),
    });
    if (currentSnapshotHash !== input.expectedSnapshotHash)
      throw new EirLifecyclePersistenceError('EIR_REVIEW_SNAPSHOT_STALE');

    const currentRevision = state.audits
      .filter((item) => item.eirId === input.documentId)
      .reduce((max, item) => Math.max(max, item.revision), 0);
    if (currentRevision !== input.expectedRevision)
      throw new EirLifecyclePersistenceError('EIR_REVIEW_SNAPSHOT_STALE');

    const now = new Date();
    const nowIso = now.toISOString();
    doc.status = eventType;
    doc.confirmedAt = eventType === 'confirmed' ? nowIso : null;
    doc.confirmedFields =
      eventType === 'confirmed' && input.confirmedFields
        ? (input.confirmedFields as unknown as Prisma.JsonValue)
        : null;

    const revision = currentRevision + 1;
    state.audits.push({
      id: randomUUID(),
      eirId: input.documentId,
      eventType,
      occurredAt: nowIso,
      sourceAttemptNumber: latest.attemptNumber,
      revision,
      resultingStatus: eventType,
      reason: rejectionReason,
      safeContext: input.safeContext as unknown as Prisma.JsonValue,
      actorId: null,
      actorVerification: 'unverified',
      actorSource: 'local_demo',
    });
    this.save(state);
    return { revision, occurredAt: now };
  }
}
