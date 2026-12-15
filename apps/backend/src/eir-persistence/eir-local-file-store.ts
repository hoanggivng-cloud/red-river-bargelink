import { validateOcrExtractResponse } from '../integrations/ocr-extraction.client';
import { randomUUID } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  lstatSync,
  realpathSync,
  unlinkSync,
  rmdirSync,
  openSync,
  closeSync,
  fsyncSync,
  writeFileSync,
} from 'node:fs';
import { basename, dirname, isAbsolute, join, parse, resolve } from 'node:path';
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
    uploaderUserId: null,
    idempotencyKeySha256: null,
    requestFingerprint: null,
    duplicateOfId: null,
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
    reviewerUserId: null,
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

/** Local development storage only. Parent must be a dedicated directory. */
export function validateLocalStorePath(storePath: string): string {
  if (
    !isAbsolute(storePath) ||
    basename(dirname(storePath)) !== 'eir-local-demo' ||
    !storePath.endsWith('.json')
  )
    throw new Error(
      'EIR_LOCAL_STORE_PATH must be an absolute .json path in a dedicated eir-local-demo directory.',
    );
  const file = resolve(storePath);
  let part = parse(file).root;
  for (const name of file.slice(part.length).split(/[/\\]+/)) {
    part = join(part, name);
    let info: ReturnType<typeof lstatSync>;
    try {
      info = lstatSync(part);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') continue;
      throw error;
    }
    const systemAlias =
      process.platform === 'darwin' &&
      ((part === '/tmp' && realpathSync(part) === '/private/tmp') ||
        (part === '/var' && realpathSync(part) === '/private/var'));
    if (info.isSymbolicLink() && !systemAlias)
      throw new Error('EIR local store symlinks are forbidden.');
    if (part === file && (!info.isFile() || info.nlink !== 1))
      throw new Error('EIR local store must be a regular, unshared file.');
  }
  if (
    existsSync(dirname(file)) &&
    (lstatSync(dirname(file)).mode & 0o022) !== 0 &&
    process.platform !== 'win32'
  )
    throw new Error(
      'EIR local store directory must not be writable by other users.',
    );
  return file;
}

export class EirLocalFileStore {
  private readonly filePath: string;
  private readonly previewsDir: string;

  private readonly lockPath: string;
  private readonly owner = `${process.pid}:${randomUUID()}`;
  private closed = false;
  private readonly exitHandler = () => this.close();

  constructor(storePath: string) {
    this.filePath = validateLocalStorePath(storePath);
    mkdirSync(dirname(this.filePath), { recursive: true, mode: 0o700 });
    validateLocalStorePath(this.filePath);
    this.previewsDir = join(dirname(this.filePath), 'eir-previews');
    this.lockPath = `${this.filePath}.lock`;
    // mkdir is exclusive across processes. Never guess whether an existing lock is stale.
    mkdirSync(this.lockPath, { mode: 0o700 });
    try {
      writeFileSync(join(this.lockPath, 'owner'), this.owner, {
        flag: 'wx',
        mode: 0o600,
      });
      this.load();
      process.once('exit', this.exitHandler);
    } catch (error) {
      this.close();
      throw error;
    }
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    process.off('exit', this.exitHandler);
    // Release only our own lock. SIGKILL leaves it locked for manual recovery.
    try {
      if (readFileSync(join(this.lockPath, 'owner'), 'utf8') === this.owner) {
        unlinkSync(join(this.lockPath, 'owner'));
        rmdirSync(this.lockPath);
      }
    } catch {
      /* Remain fail-closed if release cannot be completed. */
    }
  }

  private assertOwner(): void {
    if (
      this.closed ||
      readFileSync(join(this.lockPath, 'owner'), 'utf8') !== this.owner
    )
      throw new Error('EIR local store ownership is unavailable.');
    validateLocalStorePath(this.filePath);
  }

  private load(): StoreFileShape {
    this.assertOwner();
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
    this.validateState(parsed);
    return parsed as StoreFileShape;
  }

  private validateState(state: Partial<StoreFileShape>): void {
    const fail = () => {
      throw new Error('EIR local store is corrupt; refusing to overwrite it.');
    };
    if (
      !state ||
      state.schema !== 'bargelink.eir-local-store.v1' ||
      !Array.isArray(state.documents) ||
      !Array.isArray(state.attempts) ||
      !Array.isArray(state.audits)
    )
      return fail();
    const uuid = (v: unknown) =>
      typeof v === 'string' &&
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        v,
      );
    const date = (v: unknown) =>
      typeof v === 'string' && Number.isFinite(Date.parse(v));
    const positive = (v: number) => Number.isSafeInteger(v) && v > 0;
    const docs = new Map<string, StoredDocumentJson>();
    const attemptKeys = new Set<string>();
    const ids = new Set<string>();
    for (const d of state.documents) {
      if (
        !d ||
        !uuid(d.id) ||
        docs.has(d.id) ||
        d.dataLabel !== 'synthetic' ||
        !['pending', 'confirmed', 'rejected'].includes(d.status) ||
        !date(d.uploadedAt) ||
        !/^[0-9a-f]{64}$/.test(d.sha256) ||
        !/^\d+$/.test(d.fileSizeBytes) ||
        !['application/pdf', 'image/png', 'image/jpeg'].includes(d.mimeType) ||
        (d.shipmentId !== null && !uuid(d.shipmentId)) ||
        d.storageKey !== null ||
        (d.originalFilename !== null &&
          typeof d.originalFilename !== 'string') ||
        (d.status === 'confirmed'
          ? !date(d.confirmedAt) || !d.confirmedFields
          : d.confirmedAt !== null || d.confirmedFields !== null)
      )
        return fail();
      docs.set(d.id, d);
    }
    for (const a of state.attempts) {
      const d = a && docs.get(a.eirId);
      const key = `${a?.eirId}:${a?.attemptNumber}`;
      if (
        !d ||
        !uuid(a.id) ||
        ids.has(a.id) ||
        !positive(a.attemptNumber) ||
        attemptKeys.has(key) ||
        !date(a.createdAt)
      )
        return fail();
      const envelope = a.extractedFields as unknown as EirAttemptEnvelopeV1;
      if (
        !envelope ||
        envelope.schema !== 'tv5.eir-extraction-attempt.v1' ||
        envelope.documentId !== d.id ||
        envelope.attemptNumber !== a.attemptNumber ||
        envelope.contentSha256 !== d.sha256 ||
        !envelope.ocrResponse ||
        envelope.ocrResponse.content_sha256 !== d.sha256 ||
        !Array.isArray(envelope.ocrResponse.records)
      )
        return fail();
      try {
        validateOcrExtractResponse(
          envelope.ocrResponse,
          envelope.ocrResponse.file_id,
          d.sha256,
        );
      } catch {
        return fail();
      }
      ids.add(a.id);
      attemptKeys.add(key);
    }
    const auditDocs = new Set<string>();
    for (const a of state.audits) {
      const d = a && docs.get(a.eirId);
      if (
        !d ||
        !uuid(a.id) ||
        ids.has(a.id) ||
        auditDocs.has(a.eirId) ||
        a.revision !== 1 ||
        !positive(a.sourceAttemptNumber) ||
        !attemptKeys.has(`${a.eirId}:${a.sourceAttemptNumber}`) ||
        !['confirmed', 'rejected'].includes(a.eventType) ||
        a.resultingStatus !== a.eventType ||
        d.status !== a.eventType ||
        !date(a.occurredAt) ||
        a.actorId !== null ||
        a.actorVerification !== 'unverified' ||
        a.actorSource !== 'local_demo' ||
        (a.eventType === 'rejected'
          ? typeof a.reason !== 'string' ||
            !a.reason.trim() ||
            [...a.reason].length > 500
          : a.reason !== null)
      )
        return fail();
      const source = state.attempts.find(
        (attempt) =>
          attempt.eirId === a.eirId &&
          attempt.attemptNumber === a.sourceAttemptNumber,
      )!;
      const sourceHash = eirSnapshotHash({
        documentId: d.id,
        contentSha256: d.sha256,
        attemptNumber: a.sourceAttemptNumber,
        ocrResponse: ocrResponseFromEnvelope(source.extractedFields),
      });
      if (
        !a.safeContext ||
        typeof a.safeContext !== 'object' ||
        Array.isArray(a.safeContext)
      )
        return fail();
      if (a.eventType === 'confirmed') {
        const confirmed = d.confirmedFields as unknown as {
          schema: string;
          documentId: string;
          sourceAttemptNumber: number;
          sourceSnapshotHash: string;
          pages: unknown[];
        };
        if (
          confirmed.schema !== 'tv5.eir-confirmed-data.v1' ||
          confirmed.documentId !== d.id ||
          confirmed.sourceAttemptNumber !== a.sourceAttemptNumber ||
          confirmed.sourceSnapshotHash !== sourceHash ||
          !Array.isArray(confirmed.pages)
        )
          return fail();
      }
      ids.add(a.id);
      auditDocs.add(a.eirId);
    }
    for (const d of docs.values()) {
      const attempts = state.attempts
        .filter((a) => a.eirId === d.id)
        .sort((a, b) => a.attemptNumber - b.attemptNumber);
      if (attempts.some((a, i) => a.attemptNumber !== i + 1)) return fail();
      const audit = state.audits.find((a) => a.eirId === d.id);
      if (audit && audit.sourceAttemptNumber !== attempts.length) return fail();
      if (
        !attemptKeys.has(`${d.id}:1`) ||
        (d.status === 'pending') === auditDocs.has(d.id)
      )
        return fail();
    }
  }

  private save(state: StoreFileShape): void {
    this.assertOwner();
    this.validateState(state);
    const tempPath = `${this.filePath}.${randomUUID()}.tmp`;
    let fd: number | undefined;
    try {
      fd = openSync(tempPath, 'wx', 0o600);
      writeFileSync(fd, JSON.stringify(state, null, 2), 'utf8');
      fsyncSync(fd);
      closeSync(fd);
      fd = undefined;
      renameSync(tempPath, this.filePath);
    } finally {
      if (fd !== undefined) closeSync(fd);
      if (existsSync(tempPath)) unlinkSync(tempPath);
    }
  }

  savePreview(documentId: string, buffer: Buffer): void {
    this.assertOwner();
    if (
      existsSync(this.previewsDir) &&
      lstatSync(this.previewsDir).isSymbolicLink()
    )
      throw new Error('EIR preview symlink forbidden.');
    mkdirSync(this.previewsDir, { recursive: true, mode: 0o700 });
    writeFileSync(join(this.previewsDir, `${documentId}.bin`), buffer, {
      flag: 'wx',
      mode: 0o600,
    });
  }

  readPreview(
    documentId: string,
  ): { buffer: Buffer; mimeType: string; filename: string | null } | null {
    const state = this.load();
    const doc = state.documents.find((item) => item.id === documentId);
    if (!doc) return null;
    const binPath = join(this.previewsDir, `${documentId}.bin`);
    if (
      existsSync(this.previewsDir) &&
      lstatSync(this.previewsDir).isSymbolicLink()
    )
      throw new Error('EIR preview symlink forbidden.');
    if (!existsSync(binPath)) return null;
    if (
      !lstatSync(binPath).isFile() ||
      lstatSync(binPath).isSymbolicLink() ||
      lstatSync(binPath).nlink !== 1
    )
      throw new Error('EIR preview must be an unshared regular file.');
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
