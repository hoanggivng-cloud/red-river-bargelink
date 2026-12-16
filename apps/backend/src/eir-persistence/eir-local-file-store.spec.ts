import { createHash, randomUUID } from 'node:crypto';
import type { OcrExtractResponse } from '../integrations/ocr-extraction.client';
import fs from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { fork, type ChildProcess } from 'node:child_process';
import { ConfigService } from '@nestjs/config';
import {
  EirLocalFileStore,
  validateLocalStorePath,
} from './eir-local-file-store';
import { EirPersistenceRepository } from './eir-persistence.repository';
import { validateEnvironment } from '../config/environment';
import { eirSnapshotHash } from './eir-review-snapshot';
import type { EirAttemptEnvelopeV1 } from './eir-persistence.types';
import type { PrismaService } from '../prisma/prisma.service';

function syntheticPng(): Buffer {
  const buffer = Buffer.alloc(45);
  buffer.set(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  buffer.writeUInt32BE(13, 8);
  buffer.write('IHDR', 12, 'ascii');
  buffer.writeUInt32BE(1, 16);
  buffer.writeUInt32BE(1, 20);
  buffer.write('IEND', 37, 'ascii');
  return buffer;
}

function extraction(bytes: Buffer): OcrExtractResponse {
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  return {
    contract_version: '0.3-proposed',
    file_id: randomUUID(),
    content_sha256: sha256,
    source_kind: 'image',
    page_count: 2,
    engine: { name: 'synthetic-ocr', version: 'test' },
    timings_ms: { total: 1 },
    synthetic_marker_detected: true,
    records: [1, 2].map((page) => ({
      page,
      status: 'pending',
      extracted_fields: {
        container_number: null,
        size_type_code: null,
        teu: null,
        issuer_code: null,
        transaction_type: null,
        node_id: null,
        event_time_utc: null,
        event_time_raw: null,
        vehicle_mode: null,
      },
      confidence_by_field: { container_number: 0.4 },
      validation_errors: [],
      suggestions: [
        { field: 'container_number', value: 'ABCD', reason: 'synthetic' },
      ],
      needs_review_fields: ['container_number'],
      review_required: true,
      review_reasons: ['LOW_CONFIDENCE'],
      can_confirm: false,
      masked_image: null,
    })),
  };
}

describe('isolated EIR file store integrity', () => {
  let dir: string, file: string;
  const stores: EirLocalFileStore[] = [];
  const children: ChildProcess[] = [];
  beforeEach(() => {
    dir = fs.mkdtempSync(join(tmpdir(), 'eir-store-regression-'));
    file = join(dir, 'eir-local-demo', 'store.json');
  });
  afterEach(async () => {
    for (const child of children.splice(0)) {
      if (child.exitCode === null && child.signalCode === null) {
        child.kill('SIGKILL');
        await new Promise((r) => child.once('exit', r));
      }
    }
    for (const store of stores.splice(0)) store.close();
    fs.rmSync(dir, { recursive: true, force: true });
    jest.restoreAllMocks();
  });
  function open() {
    const store = new EirLocalFileStore(file);
    stores.push(store);
    return store;
  }
  function seed(store: EirLocalFileStore) {
    const bytes = syntheticPng(),
      ocr = extraction(bytes),
      hash = ocr.content_sha256;
    const envelope: EirAttemptEnvelopeV1 = {
      schema: 'tv5.eir-extraction-attempt.v1',
      contentSha256: hash,
      documentId: '',
      attemptNumber: 1,
      ocrResponse: ocr,
    };
    const { document } = store.createPendingDocument({
      originalFilename: 'synthetic.pdf',
      mimeType: 'application/pdf',
      fileSizeBytes: 1n,
      sha256: hash,
      dataLabel: 'synthetic',
      envelope,
    });
    return {
      documentId: document.id,
      expectedAttemptNumber: 1,
      expectedSnapshotHash: eirSnapshotHash({
        documentId: document.id,
        contentSha256: hash,
        attemptNumber: 1,
        ocrResponse: envelope.ocrResponse,
      }),
      expectedRevision: 0,
      reason: 'synthetic rejection',
      safeContext: {},
    };
  }
  function worker() {
    const child = fork(join(__dirname, 'eir-local-store.worker.cjs'), [file], {
      stdio: ['ignore', 'ignore', 'pipe', 'ipc'],
    });
    children.push(child);
    return child;
  }
  function message(
    child: ChildProcess,
  ): Promise<{ kind: string; code?: string }> {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(
        () => reject(new Error('worker timeout')),
        10000,
      );
      child.once('message', (m) => {
        clearTimeout(timer);
        resolve(m as { kind: string });
      });
    });
  }
  it('one OS process owns the store; simultaneous processes cannot acquire it', async () => {
    const a = worker(),
      pa = message(a),
      b = worker(),
      pb = message(b);
    const results = await Promise.all([pa, pb]);
    expect(results.map((x) => x.kind).sort()).toEqual(['denied', 'owned']);
    const owner = results[0].kind === 'owned' ? a : b;
    await new Promise<void>((resolve) => {
      owner.once('exit', () => resolve());
      owner.send('close');
    });
    expect(() => open()).not.toThrow();
  });
  it('denies a competing process and preserves every successful same/different-document review', async () => {
    const initial = open(),
      a = seed(initial),
      b = seed(initial);
    initial.close();
    const owner = worker();
    expect((await message(owner)).kind).toBe('owned');
    const contender = worker();
    expect((await message(contender)).kind).toBe('denied');
    const response = new Promise<{ results: string[] }>((resolve) =>
      owner.once('message', (m) => resolve(m as { results: string[] })),
    );
    owner.send({ type: 'reviews', inputs: [a, a, b] });
    expect((await response).results).toEqual([
      'success',
      'conflict',
      'success',
    ]);
    await new Promise<void>((resolve) => {
      owner.once('exit', () => resolve());
      owner.send('close');
    });
    const read = open();
    for (const input of [a, b]) {
      expect(read.findDocumentStatus(input.documentId)).toBe('rejected');
      expect(read.findReviewAudits(input.documentId)).toHaveLength(1);
    }
  });
  it('a killed owner leaves a fail-closed lock; no automatic stale-lock deletion', async () => {
    const owner = worker();
    expect((await message(owner)).kind).toBe('owned');
    owner.kill('SIGKILL');
    await new Promise((r) => owner.once('exit', r));
    const other = worker();
    expect((await message(other)).kind).toBe('denied');
    expect(fs.existsSync(`${file}.lock`)).toBe(true);
  });
  it('same-document review cannot succeed twice; different documents retain both audits', () => {
    const store = open(),
      a = seed(store),
      b = seed(store);
    store.writeTerminalTransition(a, 'rejected');
    expect(() => store.writeTerminalTransition(a, 'rejected')).toThrow();
    store.writeTerminalTransition(b, 'rejected');
    for (const input of [a, b])
      expect(store.findReviewAudits(input.documentId)).toHaveLength(1);
  });
  it('failed rename leaves original status/audit unchanged and cleans its temp file', () => {
    const store = open(),
      input = seed(store),
      before = fs.readFileSync(file);
    jest.spyOn(fs, 'renameSync').mockImplementationOnce(() => {
      throw new Error('injected rename failure');
    });
    expect(() => store.writeTerminalTransition(input, 'rejected')).toThrow(
      'injected',
    );
    expect(fs.readFileSync(file)).toEqual(before);
    expect(store.findDocumentStatus(input.documentId)).toBe('pending');
    expect(store.findReviewAudits(input.documentId)).toEqual([]);
    expect(
      fs
        .readdirSync(join(dir, 'eir-local-demo'))
        .filter((n) => n.endsWith('.tmp')),
    ).toEqual([]);
  });
  it('rejects corrupt JSON/schema/relationships without changing bytes', () => {
    const store = open(),
      input = seed(store);
    const valid = JSON.parse(fs.readFileSync(file, 'utf8')) as {
      schema: string;
      documents: unknown[];
      attempts: Record<string, unknown>[];
      audits: unknown[];
    };
    store.close();
    for (const content of [
      '{',
      JSON.stringify({ ...valid, schema: 'wrong' }),
      JSON.stringify({ ...valid, documents: {} }),
      JSON.stringify({ ...valid, attempts: [] }),
      JSON.stringify({
        ...valid,
        attempts: [{ ...valid.attempts[0], eirId: 'missing' }],
      }),
    ]) {
      fs.writeFileSync(file, content);
      expect(() => open()).toThrow();
      expect(fs.readFileSync(file, 'utf8')).toBe(content);
    }
    expect(input.documentId).toBeTruthy();
  });
  it('requires isolated storage and never falls back to PostgreSQL', () => {
    expect(() =>
      validateEnvironment({ NODE_ENV: 'test', EIR_LOCAL_DEMO_ENABLED: 'true' }),
    ).toThrow('EIR_LOCAL_STORE_PATH');
    const transaction = jest.fn();
    const repo = new EirPersistenceRepository(
      { $transaction: transaction } as unknown as PrismaService,
      new ConfigService({ NODE_ENV: 'test', EIR_LOCAL_DEMO_ENABLED: true }),
    );
    expect(() => repo.onModuleInit()).toThrow('fallback forbidden');
    expect(transaction).not.toHaveBeenCalled();
  });
  it('rejects unsafe paths and symlinks without altering target', () => {
    expect(() => validateLocalStorePath('relative.json')).toThrow();
    expect(() => validateLocalStorePath(join(dir, 'store.json'))).toThrow();
    fs.mkdirSync(join(dir, 'target'));
    fs.symlinkSync(join(dir, 'target'), join(dir, 'eir-local-demo'), 'dir');
    expect(() => open()).toThrow('symlink');
    expect(fs.readdirSync(join(dir, 'target'))).toEqual([]);
  });
});
