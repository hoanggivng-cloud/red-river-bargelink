import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { Client } from 'pg';
import { parseTv2CoordinateCsv, sha256 } from '../src/tv2-import/tv2-coordinate-parser';

const REPO_ROOT = path.resolve(__dirname, '../../..');
const DATASET_DIR = path.join(REPO_ROOT, 'data/research/node-coordinate-review-v1-2026-12-10');
const CSV_PATH = path.join(DATASET_DIR, 'coordinate_decisions.csv');
const MANIFEST_PATH = path.join(DATASET_DIR, 'manifest.json');
const SOURCE_COMMIT = 'd4f45922c1962b14be5aa3dc0a284d755bd42311';
const SOURCE_BRANCH = 'origin/docs/tv2-data18r-node-coordinates';
const SOURCE_NAMESPACE = '38bb0e1a-d667-5d0b-87c5-ccedfd32010d';
const HICT_SOURCE_URL = 'https://hict.net.vn/thong-bao/ThongBaoFile/c4d29be4-e36e-4da0-bbd0-73209f8cc678.pdf';

function uuidV5(name: string): string {
  const namespace = Buffer.from(SOURCE_NAMESPACE.replaceAll('-', ''), 'hex');
  const digest = createHash('sha1').update(namespace).update(name, 'utf8').digest();
  digest[6] = (digest[6] & 0x0f) | 0x50;
  digest[8] = (digest[8] & 0x3f) | 0x80;
  const hex = digest.subarray(0, 16).toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function assertIsolatedLoopbackDatabase(databaseUrl: string): void {
  const parsed = new URL(databaseUrl);
  const databaseName = decodeURIComponent(parsed.pathname.replace(/^\//, ''));
  if (parsed.hostname !== '127.0.0.1') {
    throw new Error('Refusing import: DATABASE_URL host must be 127.0.0.1.');
  }
  if (!databaseName.startsWith('bargelink_tv2_live_')) {
    throw new Error('Refusing import: database name must start with bargelink_tv2_live_.');
  }
}

async function main(): Promise<void> {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) throw new Error('DATABASE_URL is required.');
  assertIsolatedLoopbackDatabase(databaseUrl);

  const [csv, manifestText] = await Promise.all([
    readFile(CSV_PATH, 'utf8'),
    readFile(MANIFEST_PATH, 'utf8'),
  ]);
  const manifest = JSON.parse(manifestText) as {
    inputs_sha256?: Record<string, string>;
  };
  const artifactPath = 'data/research/node-coordinate-review-v1-2026-12-10/coordinate_decisions.csv';
  const expectedHash = manifest.inputs_sha256?.[artifactPath];
  const actualHash = sha256(csv);
  if (!expectedHash || actualHash !== expectedHash) {
    throw new Error('TV2 coordinate artifact SHA-256 does not match its source manifest.');
  }

  const { records, rejected } = await parseTv2CoordinateCsv(csv);
  if (records.length + rejected.length !== 12) {
    throw new Error(`Expected 12 TV2 decision rows; parsed ${records.length + rejected.length}.`);
  }
  if (rejected.length) {
    process.stderr.write(`Rejected ${rejected.length} TV2 source record(s): ${JSON.stringify(rejected)}\n`);
  }

  const client = new Client({ connectionString: databaseUrl, connectionTimeoutMillis: 3000 });
  await client.connect();
  try {
    const identity = await client.query<{ database: string }>(
      'SELECT current_database() AS database',
    );
    const actualDatabase = identity.rows[0];
    if (!actualDatabase?.database.startsWith('bargelink_tv2_live_')) {
      throw new Error('Connected PostgreSQL identity is not the isolated TV2 database.');
    }

    await client.query('BEGIN');
    let inserted = 0;
    let updated = 0;
    let skipped = 0;
    for (const record of records) {
      const id = uuidV5(record.sourceId);
      const sourceName = 'TV2 DATA-18C coordinate_decisions.csv';
      const sourceUrl = record.sourceStatus === 'OFFICIAL_DOCUMENT_DERIVED' ? HICT_SOURCE_URL : null;
      const provenance = {
        sourceRecordId: record.sourceId,
        sourceArtifact: artifactPath,
        sourceArtifactSha256: actualHash,
        sourceBranch: SOURCE_BRANCH,
        sourceCommit: SOURCE_COMMIT,
        sourceStatus: record.sourceStatus,
        coordinateRole: record.coordinateRole,
        sourceCoordinate: record.sourceCoordinate,
        sourceReference: record.sourceReference,
        derivationMethod: record.derivationMethod,
        verificationMethod: record.verificationMethod,
        researchApprovalStatus: record.researchApprovalStatus,
        researchApprovalDate: record.researchApprovalDate,
        ownerDecisionDate: record.ownerDecisionDate,
        verificationStatus: record.verificationStatus,
        fieldVerified: record.fieldVerified,
        logisticsReady: record.logisticsReady,
        conditionCode: record.conditionCode,
        useConditions: record.useConditions,
        limitations: record.limitations,
      };
      const prior = await client.query<{ id: string }>(
        'SELECT id FROM "diem_nut" WHERE ma = $1',
        [record.sourceId],
      );
      const saved = await client.query<{ id: string }>(
        `INSERT INTO "diem_nut" (
           id, ma, ten, loai, geom, dang_hoat_dong, nhan_du_lieu,
           ten_nguon, url_nguon, tv2_provenance
         ) VALUES (
           $1::uuid, $2, $3, $4::node_type,
           ST_SetSRID(ST_MakePoint($5::double precision, $6::double precision), 4326),
           false, 'estimated'::data_label, $7, $8, $9::jsonb
         )
         ON CONFLICT (ma) DO UPDATE SET
           ten = EXCLUDED.ten,
           loai = EXCLUDED.loai,
           geom = EXCLUDED.geom,
           dang_hoat_dong = EXCLUDED.dang_hoat_dong,
           nhan_du_lieu = EXCLUDED.nhan_du_lieu,
           ten_nguon = EXCLUDED.ten_nguon,
           url_nguon = EXCLUDED.url_nguon,
           tv2_provenance = EXCLUDED.tv2_provenance,
           cap_nhat_luc = CURRENT_TIMESTAMP
         WHERE ROW(
           "diem_nut".ten, "diem_nut".loai, "diem_nut".dang_hoat_dong,
           "diem_nut".nhan_du_lieu, "diem_nut".ten_nguon,
           "diem_nut".url_nguon, "diem_nut".tv2_provenance
         ) IS DISTINCT FROM ROW(
           EXCLUDED.ten, EXCLUDED.loai, EXCLUDED.dang_hoat_dong,
           EXCLUDED.nhan_du_lieu, EXCLUDED.ten_nguon,
           EXCLUDED.url_nguon, EXCLUDED.tv2_provenance
         ) OR NOT ST_Equals("diem_nut".geom, EXCLUDED.geom)
         RETURNING id`,
        [id, record.sourceId, record.name, record.nodeType, record.longitude, record.latitude, sourceName, sourceUrl, JSON.stringify(provenance)],
      );
      if (!saved.rowCount) skipped += 1;
      else if (prior.rowCount) updated += 1;
      else inserted += 1;
    }
    await client.query('COMMIT');
    process.stdout.write(JSON.stringify({
      database: actualDatabase.database,
      sourceArtifact: artifactPath,
      sourceArtifactSha256: actualHash,
      imported: records.length,
      inserted,
      updated,
      skipped,
      rejected,
    }, null, 2) + '\n');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    await client.end();
  }
}

main().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.message : 'TV2 import failed'}\n`);
  process.exitCode = 1;
});
