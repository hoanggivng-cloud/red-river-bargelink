import { parseString } from '@fast-csv/parse';

export type SourceInventoryInput = {
  datasetKey: string;
  category: string;
  version: string;
  sourceBranch: string;
  sourceBranchSha: string;
  artifactRevisionCommit: string;
  artifactPath: string;
  artifactSha256: string;
  manifestPath: string;
  manifestSha256: string;
  recordCount: number;
  verificationSummary: string;
  importReadiness: string;
  inConsolidatedBranch: boolean;
  currentLiveStatus: string;
  notes: string;
};

export type ResearchRouteInput = {
  datasetKey: string;
  recordId: string;
  sourceBranch: string;
  sourceBranchSha: string;
  artifactRevisionCommit: string;
  artifactPath: string;
  artifactSha256: string;
  verificationStatus: string;
  operationalStatus: string;
  logisticsReady: boolean;
  sourceRecord: Record<string, string>;
};

export type ParseResult<T> = {
  records: T[];
  rejected: { rowNumber: number; recordId: string | null; reason: string }[];
};

async function csvRows(csv: string): Promise<Record<string, string>[]> {
  const rows: Record<string, string>[] = [];
  await new Promise<void>((resolve, reject) => {
    const parser = parseString<Record<string, string>, Record<string, string>>(
      csv,
      {
        headers: true,
        ignoreEmpty: true,
        trim: true,
        strictColumnHandling: true,
      },
    );
    parser.on('error', reject);
    parser.on('data', (value: unknown) => {
      if (value && typeof value === 'object' && !Array.isArray(value)) {
        rows.push(value as Record<string, string>);
      }
    });
    parser.on('end', resolve);
  });
  return rows;
}

function requireText(row: Record<string, string>, name: string): string {
  const value = row[name]?.trim();
  if (!value) throw new Error(`Missing ${name}`);
  return value;
}

function parseBool(value: string): boolean | null {
  if (value === 'true' || value === 'True') return true;
  if (value === 'false' || value === 'False') return false;
  return null;
}

function parseInventoryRow(row: Record<string, string>): SourceInventoryInput {
  const recordCount = Number(requireText(row, 'record_count'));
  const inConsolidatedBranch = parseBool(
    requireText(row, 'in_consolidated_branch'),
  );
  if (!Number.isSafeInteger(recordCount) || recordCount < 0) {
    throw new Error('record_count must be a non-negative integer');
  }
  if (inConsolidatedBranch === null) {
    throw new Error('in_consolidated_branch must be true or false');
  }
  const sourceBranchSha = requireText(row, 'source_branch_sha');
  const artifactRevisionCommit = requireText(row, 'artifact_revision_commit');
  const artifactSha256 = requireText(row, 'artifact_sha256');
  const manifestSha256 = requireText(row, 'manifest_sha256');
  if (
    !/^[0-9a-f]{40}$/.test(sourceBranchSha) ||
    !/^[0-9a-f]{40}$/.test(artifactRevisionCommit)
  ) {
    throw new Error('Source commit SHA must be a full 40-character Git SHA');
  }
  if (
    !/^[0-9a-f]{64}$/.test(artifactSha256) ||
    !/^[0-9a-f]{64}$/.test(manifestSha256)
  ) {
    throw new Error('Artifact and manifest hashes must be full SHA-256 values');
  }
  return {
    datasetKey: requireText(row, 'dataset_key'),
    category: requireText(row, 'category'),
    version: requireText(row, 'version'),
    sourceBranch: requireText(row, 'source_branch'),
    sourceBranchSha,
    artifactRevisionCommit,
    artifactPath: requireText(row, 'artifact_path'),
    artifactSha256,
    manifestPath: requireText(row, 'manifest_path'),
    manifestSha256,
    recordCount,
    verificationSummary: requireText(row, 'verification_summary'),
    importReadiness: requireText(row, 'import_readiness'),
    inConsolidatedBranch,
    currentLiveStatus: requireText(row, 'current_live_status'),
    notes: requireText(row, 'notes'),
  };
}

export async function parseSourceInventoryCsv(
  csv: string,
): Promise<ParseResult<SourceInventoryInput>> {
  const rows = await csvRows(csv);
  const records: SourceInventoryInput[] = [];
  const rejected: ParseResult<SourceInventoryInput>['rejected'] = [];
  const seen = new Set<string>();
  rows.forEach((row, index) => {
    try {
      const record = parseInventoryRow(row);
      if (seen.has(record.datasetKey)) throw new Error('Duplicate dataset_key');
      seen.add(record.datasetKey);
      records.push(record);
    } catch (error) {
      rejected.push({
        rowNumber: index + 2,
        recordId: row.dataset_key?.trim() || null,
        reason:
          error instanceof Error ? error.message : 'Invalid inventory row',
      });
    }
  });
  return { records, rejected };
}

export async function parseResearchRoutesCsv(
  csv: string,
  inventory: SourceInventoryInput,
): Promise<ParseResult<ResearchRouteInput>> {
  const rows = await csvRows(csv);
  const records: ResearchRouteInput[] = [];
  const rejected: ParseResult<ResearchRouteInput>['rejected'] = [];
  const seen = new Set<string>();
  rows.forEach((row, index) => {
    try {
      const recordId = requireText(row, 'route_id');
      if (seen.has(recordId))
        throw new Error('Duplicate route_id in source artifact');
      seen.add(recordId);
      const verificationStatus = requireText(row, 'verification_status');
      const operationalStatus = requireText(row, 'operational_status');
      const logisticsReady = parseBool(requireText(row, 'logistics_ready'));
      if (
        verificationStatus !== 'PENDING' ||
        operationalStatus !== 'NEEDS_VERIFICATION' ||
        logisticsReady !== false
      ) {
        throw new Error(
          'TV2 route candidate is not in the expected unverified research state',
        );
      }
      records.push({
        datasetKey: inventory.datasetKey,
        recordId,
        sourceBranch: inventory.sourceBranch,
        sourceBranchSha: inventory.sourceBranchSha,
        artifactRevisionCommit: inventory.artifactRevisionCommit,
        artifactPath: inventory.artifactPath,
        artifactSha256: inventory.artifactSha256,
        verificationStatus,
        operationalStatus,
        logisticsReady,
        sourceRecord: row,
      });
    } catch (error) {
      rejected.push({
        rowNumber: index + 2,
        recordId: row.route_id?.trim() || null,
        reason: error instanceof Error ? error.message : 'Invalid route record',
      });
    }
  });
  return { records, rejected };
}
