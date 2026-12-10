import { createHash } from 'node:crypto';
import { parseString } from '@fast-csv/parse';

export const TV2_COORDINATE_COLUMNS = [
  'node_id',
  'node_name',
  'node_type',
  'coordinate_role',
  'decided_lat',
  'decided_lon',
  'coordinate_crs',
  'source_coordinate',
  'source_reference',
  'derivation_method',
  'verification_method',
  'source_status',
  'research_approval_status',
  'research_approval_date',
  'owner_decision_date',
  'verification_status',
  'field_verified',
  'logistics_ready',
  'operational_update',
  'condition_code',
  'use_conditions',
  'limitations',
] as const;

export type Tv2CoordinateRow = Record<
  (typeof TV2_COORDINATE_COLUMNS)[number],
  string
>;

export type ParsedTv2Coordinate = {
  sourceId: string;
  name: string;
  nodeType: 'industrial_cluster' | 'icd' | 'inland_port' | 'seaport';
  coordinateRole: string;
  latitude: number;
  longitude: number;
  sourceStatus: string;
  researchApprovalStatus: string;
  researchApprovalDate: string;
  ownerDecisionDate: string;
  verificationStatus: string;
  fieldVerified: boolean;
  logisticsReady: boolean;
  conditionCode: string | null;
  useConditions: string;
  limitations: string;
  sourceCoordinate: string;
  sourceReference: string;
  derivationMethod: string;
  verificationMethod: string;
};

export type Tv2CoordinateRejection = {
  rowNumber: number;
  sourceId: string | null;
  reason: string;
};

const NODE_TYPE_MAP: Record<string, ParsedTv2Coordinate['nodeType']> = {
  KCN: 'industrial_cluster',
  ICD: 'icd',
  BERTH: 'inland_port',
  TERMINAL: 'seaport',
};

export function sha256(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

function parseBoolean(value: string): boolean | null {
  if (value === 'true') return true;
  if (value === 'false') return false;
  return null;
}

function validateRow(row: Record<string, string>): ParsedTv2Coordinate {
  for (const column of TV2_COORDINATE_COLUMNS) {
    if (typeof row[column] !== 'string')
      throw new Error(`Missing column ${column}`);
  }
  const sourceId = row.node_id.trim();
  const latitude = Number(row.decided_lat);
  const longitude = Number(row.decided_lon);
  const fieldVerified = parseBoolean(row.field_verified);
  const logisticsReady = parseBoolean(row.logistics_ready);
  if (!/^(KCN\d{3}|ICD001_(GATE|BERTH)|PORT001_(GATE|BERTH))$/.test(sourceId)) {
    throw new Error('Invalid TV2 source node ID');
  }
  if (!row.node_name.trim()) throw new Error('Node name is empty');
  if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90) {
    throw new Error('Latitude is outside WGS84 bounds');
  }
  if (!Number.isFinite(longitude) || longitude < -180 || longitude > 180) {
    throw new Error('Longitude is outside WGS84 bounds');
  }
  if (row.coordinate_crs !== 'EPSG:4326')
    throw new Error('Unsupported coordinate CRS');
  const nodeType = NODE_TYPE_MAP[row.node_type];
  if (!nodeType) throw new Error('Unsupported TV2 node type');
  if (fieldVerified === null || logisticsReady === null) {
    throw new Error('Verification flags must be true or false');
  }
  if (
    row.verification_status !== 'PENDING' ||
    fieldVerified ||
    logisticsReady
  ) {
    throw new Error(
      'TV2 candidate verification state cannot be promoted during import',
    );
  }
  if (
    !row.research_approval_status ||
    !row.source_status ||
    !row.source_reference
  ) {
    throw new Error('Source and research status lineage is incomplete');
  }
  if (!row.use_conditions || !row.limitations) {
    throw new Error('Usage conditions and limitations are required');
  }
  return {
    sourceId,
    name: row.node_name.trim(),
    nodeType,
    coordinateRole: row.coordinate_role,
    latitude,
    longitude,
    sourceStatus: row.source_status,
    researchApprovalStatus: row.research_approval_status,
    researchApprovalDate: row.research_approval_date,
    ownerDecisionDate: row.owner_decision_date,
    verificationStatus: row.verification_status,
    fieldVerified,
    logisticsReady,
    conditionCode: row.condition_code || null,
    useConditions: row.use_conditions,
    limitations: row.limitations,
    sourceCoordinate: row.source_coordinate,
    sourceReference: row.source_reference,
    derivationMethod: row.derivation_method,
    verificationMethod: row.verification_method,
  };
}

export async function parseTv2CoordinateCsv(csv: string): Promise<{
  records: ParsedTv2Coordinate[];
  rejected: Tv2CoordinateRejection[];
}> {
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
    parser.on('data', (row: unknown) => {
      if (row && typeof row === 'object' && !Array.isArray(row)) {
        rows.push(row as Record<string, string>);
      }
    });
    parser.on('end', resolve);
  });

  const records: ParsedTv2Coordinate[] = [];
  const rejected: Tv2CoordinateRejection[] = [];
  rows.forEach((row, index) => {
    try {
      records.push(validateRow(row));
    } catch (error) {
      rejected.push({
        rowNumber: index + 2,
        sourceId: row.node_id?.trim() || null,
        reason: error instanceof Error ? error.message : 'Invalid source row',
      });
    }
  });
  return { records, rejected };
}
