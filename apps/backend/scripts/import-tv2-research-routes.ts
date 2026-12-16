import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { Client } from 'pg';
import {
  parseResearchRoutesCsv,
  parseSourceInventoryCsv,
  type SourceInventoryInput,
} from '../src/tv2-import/tv2-research-parser';

const REPO_ROOT = path.resolve(__dirname, '../../..');
const INVENTORY_DIR = path.join(
  REPO_ROOT,
  'data/research/tv2-source-inventory-v1-2026-12-11',
);
const INVENTORY_PATH = path.join(INVENTORY_DIR, 'source_inventory.csv');
const INVENTORY_MANIFEST_PATH = path.join(INVENTORY_DIR, 'manifest.json');
const INVENTORY_NAMESPACE = '6b086878-917b-5e70-9eaa-2a57c131aa4c';

function uuidV5(name: string): string {
  const namespace = Buffer.from(INVENTORY_NAMESPACE.replaceAll('-', ''), 'hex');
  const digest = createHash('sha1')
    .update(namespace)
    .update(name, 'utf8')
    .digest();
  digest[6] = (digest[6] & 0x0f) | 0x50;
  digest[8] = (digest[8] & 0x3f) | 0x80;
  const hex = digest.subarray(0, 16).toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function assertIsolatedLoopbackDatabase(databaseUrl: string): void {
  const parsed = new URL(databaseUrl);
  const databaseName = decodeURIComponent(parsed.pathname.replace(/^\//, ''));
  if (parsed.hostname !== '127.0.0.1') {
    throw new Error(
      'Refusing research import: DATABASE_URL host must be 127.0.0.1.',
    );
  }
  if (!databaseName.startsWith('bargelink_tv2_live_')) {
    throw new Error(
      'Refusing research import: database name must start with bargelink_tv2_live_.',
    );
  }
}

function sha256(bytes: Buffer): string {
  return createHash('sha256').update(bytes).digest('hex');
}

async function validateInventory(
  inventory: SourceInventoryInput[],
): Promise<Map<string, Buffer>> {
  const files = new Map<string, Buffer>();
  for (const item of inventory) {
    if (!item.inConsolidatedBranch) {
      throw new Error(
        `Source dataset ${item.datasetKey} is not present in the consolidated branch.`,
      );
    }
    const artifactPath = path.join(REPO_ROOT, item.artifactPath);
    const manifestPath = path.join(REPO_ROOT, item.manifestPath);
    const [artifactBytes, manifestBytes] = await Promise.all([
      readFile(artifactPath),
      readFile(manifestPath),
    ]);
    if (sha256(artifactBytes) !== item.artifactSha256) {
      throw new Error(`Artifact SHA-256 mismatch for ${item.artifactPath}.`);
    }
    if (sha256(manifestBytes) !== item.manifestSha256) {
      throw new Error(
        `Package manifest SHA-256 mismatch for ${item.manifestPath}.`,
      );
    }
    files.set(item.datasetKey, artifactBytes);
  }
  return files;
}

async function main(): Promise<void> {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) throw new Error('DATABASE_URL is required.');
  assertIsolatedLoopbackDatabase(databaseUrl);

  const [inventoryBytes, inventoryManifestText] = await Promise.all([
    readFile(INVENTORY_PATH),
    readFile(INVENTORY_MANIFEST_PATH, 'utf8'),
  ]);
  const inventoryManifest = JSON.parse(inventoryManifestText) as {
    package_id?: string;
    source_inventory_sha256?: string;
    source_entry_count?: number;
  };
  if (
    inventoryManifest.package_id !== 'TV2_SOURCE_INVENTORY_V1' ||
    inventoryManifest.source_inventory_sha256 !== sha256(inventoryBytes)
  ) {
    throw new Error('TV2 source inventory does not match its manifest.');
  }

  const parsedInventory = await parseSourceInventoryCsv(
    inventoryBytes.toString('utf8'),
  );
  if (parsedInventory.rejected.length) {
    throw new Error(
      `Invalid inventory records: ${JSON.stringify(parsedInventory.rejected)}`,
    );
  }
  const inventory = parsedInventory.records;
  if (
    inventory.length !== inventoryManifest.source_entry_count ||
    inventory.length !== 8
  ) {
    throw new Error(
      `Expected 8 TV2 inventory entries; found ${inventory.length}.`,
    );
  }
  const sourceFiles = await validateInventory(inventory);
  const routeInventory = inventory.filter((item) =>
    item.datasetKey.startsWith('routes.'),
  );
  if (routeInventory.length !== 2)
    throw new Error('Expected ROAD-FINAL and ROAD-LEGAL route datasets.');

  const routeRecords = [];
  for (const item of routeInventory) {
    const parsed = await parseResearchRoutesCsv(
      sourceFiles.get(item.datasetKey)!.toString('utf8'),
      item,
    );
    if (parsed.rejected.length) {
      throw new Error(
        `Invalid route records in ${item.artifactPath}: ${JSON.stringify(parsed.rejected)}`,
      );
    }
    if (parsed.records.length !== item.recordCount) {
      throw new Error(`Route record count mismatch for ${item.datasetKey}.`);
    }
    routeRecords.push(...parsed.records);
  }
  if (routeRecords.length !== 24)
    throw new Error(
      `Expected 24 research route records; found ${routeRecords.length}.`,
    );

  const client = new Client({
    connectionString: databaseUrl,
    connectionTimeoutMillis: 3000,
  });
  await client.connect();
  try {
    const identity = await client.query<{ database: string }>(
      'SELECT current_database() AS database',
    );
    const databaseName = identity.rows[0]?.database;
    if (!databaseName?.startsWith('bargelink_tv2_live_')) {
      throw new Error(
        'Connected database is outside the isolated TV2 live database namespace.',
      );
    }
    await client.query('BEGIN');
    const inventoryCounts = { inserted: 0, updated: 0, skipped: 0 };
    for (const item of inventory) {
      const prior = await client.query(
        'SELECT id FROM tv2_source_inventory WHERE dataset_key = $1',
        [item.datasetKey],
      );
      const saved = await client.query(
        `INSERT INTO tv2_source_inventory (
           id, dataset_key, category, version, source_branch, source_branch_sha,
           artifact_revision_commit, artifact_path, artifact_sha256, manifest_path,
           manifest_sha256, record_count, verification_summary, import_readiness,
           in_consolidated_branch, current_live_status, notes
         ) VALUES (
           $1::uuid,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17
         )
         ON CONFLICT (dataset_key) DO UPDATE SET
           category=EXCLUDED.category, version=EXCLUDED.version, source_branch=EXCLUDED.source_branch,
           source_branch_sha=EXCLUDED.source_branch_sha, artifact_revision_commit=EXCLUDED.artifact_revision_commit,
           artifact_path=EXCLUDED.artifact_path, artifact_sha256=EXCLUDED.artifact_sha256,
           manifest_path=EXCLUDED.manifest_path, manifest_sha256=EXCLUDED.manifest_sha256,
           record_count=EXCLUDED.record_count, verification_summary=EXCLUDED.verification_summary,
           import_readiness=EXCLUDED.import_readiness, in_consolidated_branch=EXCLUDED.in_consolidated_branch,
           current_live_status=EXCLUDED.current_live_status, notes=EXCLUDED.notes, updated_at=CURRENT_TIMESTAMP
         WHERE ROW(
           tv2_source_inventory.category,tv2_source_inventory.version,tv2_source_inventory.source_branch,
           tv2_source_inventory.source_branch_sha,tv2_source_inventory.artifact_revision_commit,
           tv2_source_inventory.artifact_path,tv2_source_inventory.artifact_sha256,
           tv2_source_inventory.manifest_path,tv2_source_inventory.manifest_sha256,
           tv2_source_inventory.record_count,tv2_source_inventory.verification_summary,
           tv2_source_inventory.import_readiness,tv2_source_inventory.in_consolidated_branch,
           tv2_source_inventory.current_live_status,tv2_source_inventory.notes
         ) IS DISTINCT FROM ROW(
           EXCLUDED.category,EXCLUDED.version,EXCLUDED.source_branch,EXCLUDED.source_branch_sha,
           EXCLUDED.artifact_revision_commit,EXCLUDED.artifact_path,EXCLUDED.artifact_sha256,
           EXCLUDED.manifest_path,EXCLUDED.manifest_sha256,EXCLUDED.record_count,
           EXCLUDED.verification_summary,EXCLUDED.import_readiness,EXCLUDED.in_consolidated_branch,
           EXCLUDED.current_live_status,EXCLUDED.notes
         )
         RETURNING id`,
        [
          uuidV5(`inventory:${item.datasetKey}`),
          item.datasetKey,
          item.category,
          item.version,
          item.sourceBranch,
          item.sourceBranchSha,
          item.artifactRevisionCommit,
          item.artifactPath,
          item.artifactSha256,
          item.manifestPath,
          item.manifestSha256,
          item.recordCount,
          item.verificationSummary,
          item.importReadiness,
          item.inConsolidatedBranch,
          item.currentLiveStatus,
          item.notes,
        ],
      );
      if (!saved.rowCount) inventoryCounts.skipped += 1;
      else if (prior.rowCount) inventoryCounts.updated += 1;
      else inventoryCounts.inserted += 1;
    }

    const routeCounts = { inserted: 0, updated: 0, skipped: 0 };
    for (const route of routeRecords) {
      const prior = await client.query(
        'SELECT id FROM tv2_research_route WHERE dataset_key = $1 AND record_id = $2',
        [route.datasetKey, route.recordId],
      );
      const saved = await client.query(
        `INSERT INTO tv2_research_route (
           id,dataset_key,record_id,source_branch,source_branch_sha,artifact_revision_commit,
           artifact_path,artifact_sha256,verification_status,operational_status,logistics_ready,source_record
         ) VALUES ($1::uuid,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12::jsonb)
         ON CONFLICT (dataset_key,record_id) DO UPDATE SET
           source_branch=EXCLUDED.source_branch,source_branch_sha=EXCLUDED.source_branch_sha,
           artifact_revision_commit=EXCLUDED.artifact_revision_commit,artifact_path=EXCLUDED.artifact_path,
           artifact_sha256=EXCLUDED.artifact_sha256,verification_status=EXCLUDED.verification_status,
           operational_status=EXCLUDED.operational_status,logistics_ready=EXCLUDED.logistics_ready,
           source_record=EXCLUDED.source_record,updated_at=CURRENT_TIMESTAMP
         WHERE ROW(
           tv2_research_route.source_branch,tv2_research_route.source_branch_sha,
           tv2_research_route.artifact_revision_commit,tv2_research_route.artifact_path,
           tv2_research_route.artifact_sha256,tv2_research_route.verification_status,
           tv2_research_route.operational_status,tv2_research_route.logistics_ready,
           tv2_research_route.source_record
         ) IS DISTINCT FROM ROW(
           EXCLUDED.source_branch,EXCLUDED.source_branch_sha,EXCLUDED.artifact_revision_commit,
           EXCLUDED.artifact_path,EXCLUDED.artifact_sha256,EXCLUDED.verification_status,
           EXCLUDED.operational_status,EXCLUDED.logistics_ready,EXCLUDED.source_record
         )
         RETURNING id`,
        [
          uuidV5(`route:${route.datasetKey}:${route.recordId}`),
          route.datasetKey,
          route.recordId,
          route.sourceBranch,
          route.sourceBranchSha,
          route.artifactRevisionCommit,
          route.artifactPath,
          route.artifactSha256,
          route.verificationStatus,
          route.operationalStatus,
          route.logisticsReady,
          JSON.stringify(route.sourceRecord),
        ],
      );
      if (!saved.rowCount) routeCounts.skipped += 1;
      else if (prior.rowCount) routeCounts.updated += 1;
      else routeCounts.inserted += 1;
    }
    await client.query('COMMIT');
    process.stdout.write(
      JSON.stringify(
        {
          database: databaseName,
          inventory: inventoryCounts,
          researchRoutes: routeCounts,
        },
        null,
        2,
      ) + '\n',
    );
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    await client.end();
  }
}

main().catch((error: unknown) => {
  process.stderr.write(
    `${error instanceof Error ? error.message : 'TV2 research import failed'}\n`,
  );
  process.exitCode = 1;
});
