import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parseString } from '@fast-csv/parse';
import canonicalize from 'canonicalize';
import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import {
  baseResearchUuid,
  prepareBaseResearchRun,
  type BaseResearchSelection,
} from './planning-research-base';
import type { F5InputV1 } from './f5-input-mapper';
import type { PlanningPreparationResult } from './planning-preparation';

export const PLANNING_DOMAIN_FIXTURE_CONTRACT =
  'planning-domain-fixture.v1' as const;
export const PLANNING_DOMAIN_FIXTURE_DATABASE =
  'bargelink_planning_fixture_test' as const;
export const PLANNING_DOMAIN_FIXTURE_SOURCE = `${PLANNING_DOMAIN_FIXTURE_CONTRACT}/TV1_BASE_CONTROL_APPROVED_20261124`;
export const PLANNING_DOMAIN_FIXTURE_NAMESPACE =
  '7df34950-fd49-5d0d-88cf-9f047a9c2b61';

const scenarioId = 'TV1_BASE_CONTROL_APPROVED_20261124';
const runVersion = 'base-control-approved-v1-2026-11-24';
const f5Path =
  'data/research/research-dataset-v1-2026-11-24/runs/' +
  runVersion +
  '/f5_input.json';
const nodesPath = 'data/research/identity-routing-v1-2026-11-22/nodes.csv';
const fixtureDecisionPath = 'docs/api/planning-domain-fixture-decisions-v1.md';
const expectedF5Sha256 =
  '0afcf30a84cb44aabe048ed3e40180d52b29c654d2640e6e280c0433c364a524';
const expectedNodesSha256 =
  '7c92c2acb496a343cd13954df06cd14dfd0177f186ead550ea18402a287016da';
const expectedFixtureDecisionSha256 =
  'dad5bc9a1bc01fe9dd833816e6ca8f8bd34775578f2e27ad5ae6f60ec22a4b99';
const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const nodeSpecs = [
  {
    code: 'KCN001',
    nodeType: 'industrial_cluster',
    role: 'reference_access_point',
  },
  {
    code: 'KCN002',
    nodeType: 'industrial_cluster',
    role: 'reference_access_point',
  },
  {
    code: 'KCN003',
    nodeType: 'industrial_cluster',
    role: 'reference_access_point',
  },
  {
    code: 'KCN004',
    nodeType: 'industrial_cluster',
    role: 'reference_access_point',
  },
  {
    code: 'KCN005',
    nodeType: 'industrial_cluster',
    role: 'reference_access_point_yen_phong_ii_c_only',
  },
  {
    code: 'KCN006',
    nodeType: 'industrial_cluster',
    role: 'reference_access_point',
  },
  {
    code: 'KCN007',
    nodeType: 'industrial_cluster',
    role: 'reference_access_point',
  },
  {
    code: 'KCN008',
    nodeType: 'industrial_cluster',
    role: 'reference_access_point',
  },
  { code: 'ICD001_GATE', nodeType: 'icd', role: 'truck_gate' },
  { code: 'ICD001_BERTH', nodeType: 'icd', role: 'barge_berth' },
  { code: 'PORT001_GATE', nodeType: 'seaport', role: 'truck_gate' },
  { code: 'PORT001_BERTH', nodeType: 'seaport', role: 'barge_berth' },
] as const;

const routeExternalId = 'SYN_ROUTE_ICD001_PORT001_WATERWAY_V1';

export interface PlanningDomainFixtureCrosswalkEntry {
  entity_type: 'node' | 'route' | 'shipment' | 'trip';
  external_id: string;
  database_uuid: string;
  role?: string;
}

export interface PlanningDomainFixturePackage {
  contract_version: typeof PLANNING_DOMAIN_FIXTURE_CONTRACT;
  classification: 'synthetic_research_fixture';
  scenario_id: typeof scenarioId;
  run_version: typeof runVersion;
  source_approval: {
    status: 'APPROVED_RESEARCH_ONLY';
    decision_id: 'USER_TV1_TV2_BASE_RESEARCH_SIGNOFF_20261124';
    scope: 'BASE_CONTROL_SYNTHETIC_COST_RISK_EMISSIONS_COMPARISON_NOT_OPERATIONAL';
    source_package_sha256: string;
  };
  fixture_approval: {
    status: 'APPROVED_BY_PROJECT_OWNER_INSTRUCTION';
    decision_record_path: typeof fixtureDecisionPath;
    decision_record_sha256: string;
  };
  source_hashes: {
    f5_input_sha256: string;
    nodes_csv_sha256: string;
    fixture_decision_sha256: string;
  };
  uuid_strategy: {
    node_and_route: 'UUIDv5';
    namespace_uuid: string;
    canonical_name: string;
    shipment_and_trip: 'planning-research-base.baseResearchUuid';
  };
  crosswalk: PlanningDomainFixtureCrosswalkEntry[];
  crosswalk_sha256: string;
}

interface FixtureNode {
  id: string;
  code: string;
  name: string;
  nodeType: (typeof nodeSpecs)[number]['nodeType'];
  role: string;
  latitude: number;
  longitude: number;
}

interface FixtureRoute {
  id: string;
  code: typeof routeExternalId;
  originNodeId: string;
  destinationNodeId: string;
}

interface FixtureShipment {
  id: string;
  externalId: string;
  originNodeId: string;
  destinationNodeId: string;
  containers20ft: number;
  containers40ft: number;
  readyAt: Date;
  cutoffAt: Date;
}

interface FixtureTrip {
  id: string;
  externalId: string;
  routeId: string;
  departsAt: Date;
  arrivesAt: Date;
  capacityTeu: number;
  season: 'all_year';
  fullCharter: boolean;
}

interface FixtureProjection {
  package: PlanningDomainFixturePackage;
  nodes: FixtureNode[];
  route: FixtureRoute;
  shipments: FixtureShipment[];
  trips: FixtureTrip[];
}

interface CoordinateRow {
  node_id: string;
  name: string;
  latitude: string;
  longitude: string;
  coordinate_crs: string;
  research_approval_status: string;
  verification_status: string;
  logistics_ready: string;
}

function fail(message: string): never {
  throw new Error(`Planning research domain fixture: ${message}`);
}

function sha256(value: string | Buffer): string {
  return createHash('sha256').update(value).digest('hex');
}

function uuidV5(entityType: string, externalId: string): string {
  const namespaceBytes = Buffer.from(
    PLANNING_DOMAIN_FIXTURE_NAMESPACE.replaceAll('-', ''),
    'hex',
  );
  const digest = createHash('sha1')
    .update(namespaceBytes)
    .update(
      `${PLANNING_DOMAIN_FIXTURE_CONTRACT}/${scenarioId}/${entityType}/${externalId}`,
      'utf8',
    )
    .digest();
  digest[6] = (digest[6] & 0x0f) | 0x50;
  digest[8] = (digest[8] & 0x3f) | 0x80;
  const hex = digest.subarray(0, 16).toString('hex');
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    hex.slice(12, 16),
    hex.slice(16, 20),
    hex.slice(20),
  ].join('-');
}

export function assertPlanningDomainFixtureDatabaseUrl(
  env: NodeJS.ProcessEnv = process.env,
): string {
  if (env.PLANNING_DOMAIN_FIXTURE_ENABLE !== '1')
    fail('PLANNING_DOMAIN_FIXTURE_ENABLE=1 is required.');
  const databaseUrl = env.PLANNING_DOMAIN_FIXTURE_DATABASE_URL;
  if (!databaseUrl) fail('PLANNING_DOMAIN_FIXTURE_DATABASE_URL is required.');

  let url: URL;
  try {
    url = new URL(databaseUrl);
  } catch {
    return fail('PLANNING_DOMAIN_FIXTURE_DATABASE_URL must be a valid URL.');
  }
  const hostname = url.hostname.toLowerCase();
  if (
    !['localhost', '127.0.0.1', '[::1]', '::1'].includes(hostname) ||
    !['postgres:', 'postgresql:'].includes(url.protocol)
  )
    fail('Fixture database must use PostgreSQL on a loopback host.');
  if (
    decodeURIComponent(url.pathname.slice(1)) !==
    PLANNING_DOMAIN_FIXTURE_DATABASE
  )
    fail(`Fixture database name must be ${PLANNING_DOMAIN_FIXTURE_DATABASE}.`);
  const queryKeys = [...url.searchParams.keys()];
  if (
    queryKeys.some((key) => key !== 'schema') ||
    (url.searchParams.has('schema') &&
      url.searchParams.get('schema') !== 'public')
  )
    fail('Only the Prisma schema=public URL option is allowed.');
  return databaseUrl;
}

async function parseCoordinateSource(
  csvBytes: Buffer,
): Promise<Map<string, CoordinateRow>> {
  if (sha256(csvBytes) !== expectedNodesSha256)
    fail('Pinned nodes.csv SHA-256 mismatch.');
  const csv = csvBytes.toString('utf8').replace(/^\uFEFF/, '');
  const stream = parseString(csv, { headers: true, trim: false });
  const rows = new Map<string, CoordinateRow>();
  for await (const item of stream) {
    const row = item as CoordinateRow;
    if (rows.has(row.node_id)) fail(`Duplicate coordinate ID ${row.node_id}.`);
    rows.set(row.node_id, row);
  }
  return rows;
}

function parseDate(value: string, field: string): Date {
  const parsed = new Date(value);
  const canonical = Number.isFinite(parsed.getTime())
    ? parsed.toISOString().replace(/\.000Z$/, 'Z')
    : '';
  if (
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/.test(value) ||
    canonical !== value
  )
    fail(`Invalid or non-canonical UTC timestamp for ${field}.`);
  return parsed;
}

export async function buildPlanningDomainFixture(
  f5Bytes: Buffer,
  nodesCsvBytes: Buffer,
  fixtureDecisionBytes: Buffer,
  uuidBindings: {
    shipments: Record<string, string>;
    trips: Record<string, string>;
  },
  sourcePackageSha256: string,
): Promise<FixtureProjection> {
  if (sha256(f5Bytes) !== expectedF5Sha256)
    fail('Pinned f5_input.json SHA-256 mismatch.');
  if (sha256(fixtureDecisionBytes) !== expectedFixtureDecisionSha256)
    fail('Fixture decision record SHA-256 mismatch.');
  if (!/^[a-f0-9]{64}$/.test(sourcePackageSha256))
    fail('Verified source package SHA-256 is missing or malformed.');
  const f5 = JSON.parse(f5Bytes.toString('utf8')) as F5InputV1;
  if (
    f5.contract_version !== 'f5-offline.1' ||
    f5.scenario_id !== scenarioId ||
    f5.data_status !== 'synthetic' ||
    f5.model.status !== 'synthetic' ||
    f5.model.icd !== 'ICD001' ||
    f5.model.terminal !== 'PORT001'
  )
    fail('F5 contract, scenario, provenance, or facility identity mismatch.');
  if (f5.model.shipments.length !== 16 || f5.model.trips.length !== 2)
    fail('Pinned BASE CONTROL must contain 16 shipments and 2 trips.');

  const coordinateRows = await parseCoordinateSource(nodesCsvBytes);
  const nodes: FixtureNode[] = nodeSpecs.map((spec) => {
    const source = coordinateRows.get(spec.code);
    if (!source) fail(`Missing source coordinate row ${spec.code}.`);
    if (
      source.coordinate_crs !== 'EPSG:4326' ||
      source.research_approval_status !== 'RESEARCH_APPROVED' ||
      source.verification_status !== 'PENDING' ||
      source.logistics_ready !== 'false'
    )
      fail(`Unexpected source scope/status for ${spec.code}.`);
    const latitude = Number(source.latitude);
    const longitude = Number(source.longitude);
    if (
      !Number.isFinite(latitude) ||
      !Number.isFinite(longitude) ||
      latitude < -90 ||
      latitude > 90 ||
      longitude < -180 ||
      longitude > 180
    )
      fail(`Invalid WGS84 coordinate for ${spec.code}.`);
    return {
      id: uuidV5('node', spec.code),
      code: spec.code,
      name: source.name,
      nodeType: spec.nodeType,
      role: spec.role,
      latitude,
      longitude,
    };
  });
  const nodeByCode = new Map(nodes.map((node) => [node.code, node]));
  const route: FixtureRoute = {
    id: uuidV5('route', routeExternalId),
    code: routeExternalId,
    originNodeId: nodeByCode.get('ICD001_BERTH')!.id,
    destinationNodeId: nodeByCode.get('PORT001_BERTH')!.id,
  };

  const shipmentExternalIds = new Set<string>();
  const shipments = f5.model.shipments.map((shipment): FixtureShipment => {
    if (shipment.terminal !== 'PORT001' || !nodeByCode.has(shipment.park))
      fail(`Unsupported shipment endpoint binding for ${shipment.id}.`);
    if (shipmentExternalIds.has(shipment.id))
      fail(`Duplicate shipment external ID ${shipment.id}.`);
    shipmentExternalIds.add(shipment.id);
    const id = uuidBindings.shipments[shipment.id];
    if (
      !id ||
      !uuidPattern.test(id) ||
      id !== baseResearchUuid('shipments', shipment.id)
    )
      fail(
        `Shipment UUID binding does not match Backend research UUID for ${shipment.id}.`,
      );
    if (
      !Number.isSafeInteger(shipment.n20) ||
      shipment.n20 < 0 ||
      !Number.isSafeInteger(shipment.n40) ||
      shipment.n40 < 0 ||
      shipment.n20 + shipment.n40 === 0
    )
      fail(`Invalid exact container counts for ${shipment.id}.`);
    const readyAt = parseDate(shipment.ready_at, `${shipment.id}.ready_at`);
    const cutoffAt = parseDate(shipment.cutoff_at, `${shipment.id}.cutoff_at`);
    if (cutoffAt <= readyAt)
      fail(`Invalid shipment window for ${shipment.id}.`);
    return {
      id,
      externalId: shipment.id,
      originNodeId: nodeByCode.get(shipment.park)!.id,
      destinationNodeId: nodeByCode.get('PORT001_GATE')!.id,
      containers20ft: shipment.n20,
      containers40ft: shipment.n40,
      readyAt,
      cutoffAt,
    };
  });
  if (Object.keys(uuidBindings.shipments).length !== shipments.length)
    fail('Shipment UUID crosswalk contains missing or unsupported entries.');

  const tripExternalIds = new Set<string>();
  const trips = f5.model.trips.map((trip): FixtureTrip => {
    if (trip.icd !== 'ICD001' || trip.terminal !== 'PORT001')
      fail(`Unsupported trip endpoint binding for ${trip.id}.`);
    if (tripExternalIds.has(trip.id))
      fail(`Duplicate trip external ID ${trip.id}.`);
    tripExternalIds.add(trip.id);
    const id = uuidBindings.trips[trip.id];
    if (
      !id ||
      !uuidPattern.test(id) ||
      id !== baseResearchUuid('trips', trip.id)
    )
      fail(
        `Trip UUID binding does not match Backend research UUID for ${trip.id}.`,
      );
    const departsAt = parseDate(trip.departure_at, `${trip.id}.departure_at`);
    const arrivesAt = parseDate(trip.arrival_at, `${trip.id}.arrival_at`);
    if (
      arrivesAt <= departsAt ||
      !Number.isSafeInteger(trip.capacity_teu) ||
      trip.capacity_teu <= 0
    )
      fail(`Invalid trip time/capacity for ${trip.id}.`);
    return {
      id,
      externalId: trip.id,
      routeId: route.id,
      departsAt,
      arrivesAt,
      capacityTeu: trip.capacity_teu,
      season: 'all_year',
      fullCharter: trip.chartered,
    };
  });
  if (Object.keys(uuidBindings.trips).length !== trips.length)
    fail('Trip UUID crosswalk contains missing or unsupported entries.');

  const crosswalk: PlanningDomainFixtureCrosswalkEntry[] = [
    ...nodes.map(({ code, id, role }) => ({
      entity_type: 'node' as const,
      external_id: code,
      database_uuid: id,
      role,
    })),
    {
      entity_type: 'route',
      external_id: route.code,
      database_uuid: route.id,
    },
    ...shipments.map(({ externalId, id }) => ({
      entity_type: 'shipment' as const,
      external_id: externalId,
      database_uuid: id,
    })),
    ...trips.map(({ externalId, id }) => ({
      entity_type: 'trip' as const,
      external_id: externalId,
      database_uuid: id,
    })),
  ];
  const uuids = crosswalk.map((entry) => entry.database_uuid.toLowerCase());
  const keys = crosswalk.map(
    (entry) => `${entry.entity_type}/${entry.external_id}`,
  );
  if (
    new Set(uuids).size !== uuids.length ||
    new Set(keys).size !== keys.length
  )
    fail('Crosswalk contains duplicate UUIDs or entity identities.');
  const crosswalkBody = {
    contract_version: PLANNING_DOMAIN_FIXTURE_CONTRACT,
    classification: 'synthetic_research_fixture' as const,
    scenario_id: scenarioId as typeof scenarioId,
    run_version: runVersion as typeof runVersion,
    source_approval: {
      status: 'APPROVED_RESEARCH_ONLY' as const,
      decision_id: 'USER_TV1_TV2_BASE_RESEARCH_SIGNOFF_20261124' as const,
      scope:
        'BASE_CONTROL_SYNTHETIC_COST_RISK_EMISSIONS_COMPARISON_NOT_OPERATIONAL' as const,
      source_package_sha256: sourcePackageSha256,
    },
    fixture_approval: {
      status: 'APPROVED_BY_PROJECT_OWNER_INSTRUCTION' as const,
      decision_record_path: fixtureDecisionPath as typeof fixtureDecisionPath,
      decision_record_sha256: expectedFixtureDecisionSha256,
    },
    source_hashes: {
      f5_input_sha256: expectedF5Sha256,
      nodes_csv_sha256: expectedNodesSha256,
      fixture_decision_sha256: expectedFixtureDecisionSha256,
    },
    uuid_strategy: {
      node_and_route: 'UUIDv5' as const,
      namespace_uuid: PLANNING_DOMAIN_FIXTURE_NAMESPACE,
      canonical_name: `${PLANNING_DOMAIN_FIXTURE_CONTRACT}/${scenarioId}/{entity_type}/{external_id}`,
      shipment_and_trip: 'planning-research-base.baseResearchUuid' as const,
    },
    crosswalk,
  };
  const serialized = canonicalize(crosswalkBody);
  if (!serialized) fail('Could not canonicalize the fixture crosswalk.');
  const fixturePackage: PlanningDomainFixturePackage = {
    contract_version: crosswalkBody.contract_version,
    classification: crosswalkBody.classification,
    scenario_id: crosswalkBody.scenario_id,
    run_version: crosswalkBody.run_version,
    source_approval: crosswalkBody.source_approval,
    fixture_approval: crosswalkBody.fixture_approval,
    source_hashes: crosswalkBody.source_hashes,
    uuid_strategy: crosswalkBody.uuid_strategy,
    crosswalk,
    crosswalk_sha256: sha256(serialized),
  };
  return { package: fixturePackage, nodes, route, shipments, trips };
}

function assertSame<T>(description: string, actual: T, expected: T): void {
  if (canonicalize(actual) !== canonicalize(expected))
    fail(`Existing ${description} row conflicts with the approved fixture.`);
}

interface ExistingNode {
  id: string;
  code: string;
  name: string;
  nodeType: string;
  latitude: number;
  longitude: number;
  isActive: boolean;
  dataLabel: string;
  sourceName: string;
  sourceUrl: string | null;
  sourceRetrievedAt: Date | null;
}

async function existingNodes(
  tx: Prisma.TransactionClient,
  fixture: FixtureNode[],
) {
  return tx.$queryRaw<ExistingNode[]>`
    SELECT id::text AS id, ma AS code, ten AS name, loai::text AS "nodeType",
           ST_Y(geom)::float8 AS latitude, ST_X(geom)::float8 AS longitude,
           dang_hoat_dong AS "isActive", nhan_du_lieu::text AS "dataLabel",
           ten_nguon AS "sourceName", url_nguon AS "sourceUrl",
           lay_nguon_luc AS "sourceRetrievedAt"
    FROM diem_nut
    WHERE id IN (${Prisma.join(fixture.map(({ id }) => Prisma.sql`${id}::uuid`))})
       OR ma IN (${Prisma.join(fixture.map(({ code }) => Prisma.sql`${code}`))})
    FOR UPDATE
  `;
}

function verifyFixtureNodes(actual: ExistingNode[], expected: FixtureNode[]) {
  const pending: FixtureNode[] = [];
  for (const node of expected) {
    const matches = actual.filter(
      (row) => row.id === node.id || row.code === node.code,
    );
    if (matches.length === 0) {
      pending.push(node);
      continue;
    }
    if (matches.length !== 1)
      fail(`Multiple existing rows match node ${node.code}.`);
    const row = matches[0];
    assertSame(
      `node ${node.code}`,
      {
        id: row.id,
        code: row.code,
        name: row.name,
        nodeType: row.nodeType,
        latitude: row.latitude,
        longitude: row.longitude,
        isActive: row.isActive,
        dataLabel: row.dataLabel,
        sourceName: row.sourceName,
        sourceUrl: row.sourceUrl,
        sourceRetrievedAt: row.sourceRetrievedAt,
      },
      {
        id: node.id,
        code: node.code,
        name: node.name,
        nodeType: node.nodeType,
        latitude: node.latitude,
        longitude: node.longitude,
        isActive: true,
        dataLabel: 'synthetic',
        sourceName: PLANNING_DOMAIN_FIXTURE_SOURCE,
        sourceUrl: null,
        sourceRetrievedAt: null,
      },
    );
  }
  return pending;
}

export interface PlanningDomainFixtureLoadResult {
  prepared: PlanningPreparationResult;
  fixture: PlanningDomainFixturePackage;
  inserted: { nodes: number; routes: number; shipments: number; trips: number };
}

export async function loadApprovedBasePlanningDomainFixture(
  prisma: PrismaService,
  repositoryRoot: string,
  selection: BaseResearchSelection,
): Promise<PlanningDomainFixtureLoadResult> {
  assertPlanningDomainFixtureDatabaseUrl();
  if (selection.scenarioId !== scenarioId || selection.usage !== 'research')
    fail('Only the pinned BASE CONTROL research selection is supported.');

  const preparedResult = await prepareBaseResearchRun(
    repositoryRoot,
    selection,
  );
  const [f5Bytes, nodesBytes, fixtureDecisionBytes] = await Promise.all([
    readFile(join(repositoryRoot, f5Path)),
    readFile(join(repositoryRoot, nodesPath)),
    readFile(join(repositoryRoot, fixtureDecisionPath)),
  ]);
  const prepared = preparedResult.prepared;
  const sourceLock = prepared.snapshot.sourceLineage.sourceLock;
  if (sourceLock[f5Path] !== expectedF5Sha256)
    fail('Preparation source lineage does not bind the pinned F5 input hash.');
  const sourcePackageSha256 = sourceLock['base-research-package.v1'];
  const projection = await buildPlanningDomainFixture(
    f5Bytes,
    nodesBytes,
    fixtureDecisionBytes,
    prepared.snapshot.uuidBindings,
    sourcePackageSha256,
  );
  if (
    prepared.snapshot.researchApproval.status !== 'APPROVED_RESEARCH_ONLY' ||
    prepared.snapshot.researchApproval.scenarioId !== scenarioId ||
    prepared.snapshot.f5InputSchemaVersion !== 'f5-offline.1' ||
    canonicalize(prepared.snapshot.f5Input) !==
      canonicalize(JSON.parse(f5Bytes.toString('utf8')))
  )
    fail('Planning Preparation approval, schema, or input digest mismatch.');

  const inserted = await prisma.$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${PLANNING_DOMAIN_FIXTURE_SOURCE}, 0))`;
      const postgis = await tx.$queryRaw<Array<{ installed: boolean }>>`
      SELECT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'postgis') AS installed
    `;
      if (!postgis[0]?.installed) fail('PostGIS extension is not installed.');

      const nodesToInsert = verifyFixtureNodes(
        await existingNodes(tx, projection.nodes),
        projection.nodes,
      );
      const routeRows = await tx.tuyen.findMany({
        where: {
          OR: [{ id: projection.route.id }, { code: projection.route.code }],
        },
      });
      if (routeRows.length > 1) fail('Route UUID/code is duplicated.');
      const existingRoute = routeRows[0];
      if (existingRoute)
        assertSame(
          'route',
          {
            id: existingRoute.id,
            code: existingRoute.code,
            originNodeId: existingRoute.originNodeId,
            destinationNodeId: existingRoute.destinationNodeId,
            mode: existingRoute.mode,
            distanceKm: existingRoute.distanceKm?.toString() ?? null,
            durationHours: existingRoute.durationHours?.toString() ?? null,
            dataLabel: existingRoute.dataLabel,
            sourceName: existingRoute.sourceName,
            sourceUrl: existingRoute.sourceUrl,
            sourceRetrievedAt: existingRoute.sourceRetrievedAt,
          },
          {
            id: projection.route.id,
            code: projection.route.code,
            originNodeId: projection.route.originNodeId,
            destinationNodeId: projection.route.destinationNodeId,
            mode: 'waterway',
            distanceKm: null,
            durationHours: null,
            dataLabel: 'synthetic',
            sourceName: PLANNING_DOMAIN_FIXTURE_SOURCE,
            sourceUrl: null,
            sourceRetrievedAt: null,
          },
        );

      const shipmentRows = await tx.loHang.findMany({
        where: {
          OR: [
            { id: { in: projection.shipments.map(({ id }) => id) } },
            {
              referenceCode: {
                in: projection.shipments.map(({ externalId }) => externalId),
              },
            },
          ],
        },
      });
      const shipmentsToInsert: FixtureShipment[] = [];
      for (const shipment of projection.shipments) {
        const matches = shipmentRows.filter(
          (row) =>
            row.id === shipment.id || row.referenceCode === shipment.externalId,
        );
        if (matches.length > 1)
          fail(`Shipment ${shipment.externalId} conflicts by UUID/reference.`);
        if (!matches.length) {
          shipmentsToInsert.push(shipment);
          continue;
        }
        const row = matches[0];
        assertSame(
          `shipment ${shipment.externalId}`,
          {
            id: row.id,
            referenceCode: row.referenceCode,
            originNodeId: row.originNodeId,
            destinationNodeId: row.destinationNodeId,
            containers20ft: row.containers20ft,
            containers40ft: row.containers40ft,
            readyAt: row.readyAt,
            cutoffAt: row.cutoffAt,
            dataLabel: row.dataLabel,
            sourceName: row.sourceName,
            sourceUrl: row.sourceUrl,
            sourceRetrievedAt: row.sourceRetrievedAt,
          },
          {
            id: shipment.id,
            referenceCode: shipment.externalId,
            originNodeId: shipment.originNodeId,
            destinationNodeId: shipment.destinationNodeId,
            containers20ft: shipment.containers20ft,
            containers40ft: shipment.containers40ft,
            readyAt: shipment.readyAt,
            cutoffAt: shipment.cutoffAt,
            dataLabel: 'synthetic',
            sourceName: PLANNING_DOMAIN_FIXTURE_SOURCE,
            sourceUrl: null,
            sourceRetrievedAt: null,
          },
        );
      }

      const tripRows = await tx.chuyenSaLan.findMany({
        where: {
          OR: [
            { id: { in: projection.trips.map(({ id }) => id) } },
            {
              code: {
                in: projection.trips.map(({ externalId }) => externalId),
              },
            },
          ],
        },
      });
      const tripsToInsert: FixtureTrip[] = [];
      for (const trip of projection.trips) {
        const matches = tripRows.filter(
          (row) => row.id === trip.id || row.code === trip.externalId,
        );
        if (matches.length > 1)
          fail(`Trip ${trip.externalId} conflicts by UUID/code.`);
        if (!matches.length) {
          tripsToInsert.push(trip);
          continue;
        }
        const row = matches[0];
        assertSame(
          `trip ${trip.externalId}`,
          {
            id: row.id,
            code: row.code,
            routeId: row.routeId,
            departsAt: row.departsAt,
            arrivesAt: row.arrivesAt,
            capacityTeu: row.capacityTeu,
            season: row.season,
            fullCharter: row.fullCharter,
            dataLabel: row.dataLabel,
            sourceName: row.sourceName,
            sourceUrl: row.sourceUrl,
            sourceRetrievedAt: row.sourceRetrievedAt,
          },
          {
            id: trip.id,
            code: trip.externalId,
            routeId: trip.routeId,
            departsAt: trip.departsAt,
            arrivesAt: trip.arrivesAt,
            capacityTeu: trip.capacityTeu,
            season: trip.season,
            fullCharter: trip.fullCharter,
            dataLabel: 'synthetic',
            sourceName: PLANNING_DOMAIN_FIXTURE_SOURCE,
            sourceUrl: null,
            sourceRetrievedAt: null,
          },
        );
      }

      for (const node of nodesToInsert)
        await tx.$executeRaw`
        INSERT INTO diem_nut
          (id, ma, ten, loai, geom, dang_hoat_dong, nhan_du_lieu, ten_nguon)
        VALUES
          (${node.id}::uuid, ${node.code}, ${node.name}, ${node.nodeType}::node_type,
           ST_SetSRID(ST_MakePoint(${node.longitude}, ${node.latitude}), 4326)::geometry(Point, 4326),
           TRUE, 'synthetic'::data_label, ${PLANNING_DOMAIN_FIXTURE_SOURCE})
      `;
      if (!existingRoute)
        await tx.tuyen.create({
          data: {
            id: projection.route.id,
            code: projection.route.code,
            originNodeId: projection.route.originNodeId,
            destinationNodeId: projection.route.destinationNodeId,
            mode: 'waterway',
            distanceKm: null,
            durationHours: null,
            dataLabel: 'synthetic',
            sourceName: PLANNING_DOMAIN_FIXTURE_SOURCE,
            sourceUrl: null,
            sourceRetrievedAt: null,
          },
        });
      for (const shipment of shipmentsToInsert)
        await tx.loHang.create({
          data: {
            id: shipment.id,
            referenceCode: shipment.externalId,
            originNodeId: shipment.originNodeId,
            destinationNodeId: shipment.destinationNodeId,
            containers20ft: shipment.containers20ft,
            containers40ft: shipment.containers40ft,
            readyAt: shipment.readyAt,
            cutoffAt: shipment.cutoffAt,
            dataLabel: 'synthetic',
            sourceName: PLANNING_DOMAIN_FIXTURE_SOURCE,
            sourceUrl: null,
            sourceRetrievedAt: null,
          },
        });
      for (const trip of tripsToInsert)
        await tx.chuyenSaLan.create({
          data: {
            id: trip.id,
            code: trip.externalId,
            routeId: trip.routeId,
            departsAt: trip.departsAt,
            arrivesAt: trip.arrivesAt,
            capacityTeu: trip.capacityTeu,
            season: trip.season,
            fullCharter: trip.fullCharter,
            dataLabel: 'synthetic',
            sourceName: PLANNING_DOMAIN_FIXTURE_SOURCE,
            sourceUrl: null,
            sourceRetrievedAt: null,
          },
        });

      const integrity = await tx.$queryRaw<Array<{ valid: boolean }>>`
      SELECT
        (SELECT count(*) FROM lo_hang WHERE id IN (${Prisma.join(projection.shipments.map(({ id }) => Prisma.sql`${id}::uuid`))})
          AND diem_di_id IN (SELECT id FROM diem_nut)
          AND diem_den_id IN (SELECT id FROM diem_nut)) = ${projection.shipments.length}
        AND (SELECT count(*) FROM chuyen_sa_lan WHERE id IN (${Prisma.join(projection.trips.map(({ id }) => Prisma.sql`${id}::uuid`))})
          AND tuyen_id = ${projection.route.id}::uuid AND mua = 'all_year'::season) = ${projection.trips.length}
        AND EXISTS (SELECT 1 FROM tuyen WHERE id = ${projection.route.id}::uuid
          AND diem_di_id = ${projection.route.originNodeId}::uuid
          AND diem_den_id = ${projection.route.destinationNodeId}::uuid
          AND loai_phuong_thuc = 'waterway'::transport_mode) AS valid
    `;
      if (!integrity[0]?.valid)
        fail('Post-load UUID/FK integrity verification failed.');

      return {
        nodes: nodesToInsert.length,
        routes: existingRoute ? 0 : 1,
        shipments: shipmentsToInsert.length,
        trips: tripsToInsert.length,
      };
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
  );

  return { prepared, fixture: projection.package, inserted };
}

export async function cleanupApprovedBasePlanningDomainFixture(
  prisma: PrismaService,
  fixture: PlanningDomainFixturePackage,
): Promise<void> {
  assertPlanningDomainFixtureDatabaseUrl();
  if (
    fixture.contract_version !== PLANNING_DOMAIN_FIXTURE_CONTRACT ||
    fixture.scenario_id !== scenarioId ||
    fixture.run_version !== runVersion ||
    fixture.classification !== 'synthetic_research_fixture' ||
    fixture.source_approval.status !== 'APPROVED_RESEARCH_ONLY' ||
    fixture.source_approval.decision_id !==
      'USER_TV1_TV2_BASE_RESEARCH_SIGNOFF_20261124' ||
    fixture.fixture_approval.status !==
      'APPROVED_BY_PROJECT_OWNER_INSTRUCTION' ||
    fixture.fixture_approval.decision_record_sha256 !==
      expectedFixtureDecisionSha256 ||
    fixture.source_hashes.f5_input_sha256 !== expectedF5Sha256 ||
    fixture.source_hashes.nodes_csv_sha256 !== expectedNodesSha256 ||
    fixture.source_hashes.fixture_decision_sha256 !==
      expectedFixtureDecisionSha256
  )
    fail('Cleanup received an unsupported fixture package.');
  const expectedExternalIds = [
    ...nodeSpecs.map(({ code }) => ['node' as const, code]),
    ['route' as const, routeExternalId],
    ...Array.from({ length: 8 }, (_, index) => {
      const park = `KCN${String(index + 1).padStart(3, '0')}`;
      return [
        ['shipment' as const, `SYN_${park}_20`],
        ['shipment' as const, `SYN_${park}_40`],
      ] as const;
    }).flat(),
    ['trip' as const, 'SYN_J1'],
    ['trip' as const, 'SYN_J2'],
  ];
  const expectedKeys = new Set(
    expectedExternalIds.map(([type, externalId]) => `${type}/${externalId}`),
  );
  const actualKeys = fixture.crosswalk.map(
    ({ entity_type, external_id }) => `${entity_type}/${external_id}`,
  );
  if (
    fixture.crosswalk.length !== expectedKeys.size ||
    new Set(actualKeys).size !== actualKeys.length ||
    actualKeys.some((key) => !expectedKeys.has(key))
  )
    fail('Cleanup crosswalk identities are incomplete or duplicated.');
  const packageBody = {
    contract_version: fixture.contract_version,
    classification: fixture.classification,
    scenario_id: fixture.scenario_id,
    run_version: fixture.run_version,
    source_approval: fixture.source_approval,
    fixture_approval: fixture.fixture_approval,
    source_hashes: fixture.source_hashes,
    uuid_strategy: fixture.uuid_strategy,
    crosswalk: fixture.crosswalk,
  };
  const packageHashInput = canonicalize(packageBody);
  if (
    !packageHashInput ||
    sha256(packageHashInput) !== fixture.crosswalk_sha256
  )
    fail('Cleanup crosswalk package SHA-256 mismatch.');
  const ids = (
    entityType: PlanningDomainFixtureCrosswalkEntry['entity_type'],
  ) =>
    fixture.crosswalk
      .filter((entry) => entry.entity_type === entityType)
      .map((entry) => entry.database_uuid);
  for (const entry of fixture.crosswalk) {
    const expectedId =
      entry.entity_type === 'shipment'
        ? baseResearchUuid('shipments', entry.external_id)
        : entry.entity_type === 'trip'
          ? baseResearchUuid('trips', entry.external_id)
          : uuidV5(entry.entity_type, entry.external_id);
    if (entry.database_uuid !== expectedId)
      fail(
        `Cleanup crosswalk UUID mismatch for ${entry.entity_type}/${entry.external_id}.`,
      );
  }
  const shipmentIds = ids('shipment');
  const tripIds = ids('trip');
  const nodeIds = ids('node');
  const routeIds = ids('route');
  if (
    shipmentIds.length !== 16 ||
    tripIds.length !== 2 ||
    nodeIds.length !== nodeSpecs.length ||
    routeIds.length !== 1
  )
    fail('Cleanup crosswalk coverage is incomplete.');
  await prisma.$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${PLANNING_DOMAIN_FIXTURE_SOURCE}, 0))`;
      await tx.chuyenSaLan.deleteMany({
        where: {
          id: { in: tripIds },
          sourceName: PLANNING_DOMAIN_FIXTURE_SOURCE,
        },
      });
      await tx.loHang.deleteMany({
        where: {
          id: { in: shipmentIds },
          sourceName: PLANNING_DOMAIN_FIXTURE_SOURCE,
        },
      });
      await tx.tuyen.deleteMany({
        where: { id: routeIds[0], sourceName: PLANNING_DOMAIN_FIXTURE_SOURCE },
      });
      await tx.$executeRaw`
      DELETE FROM diem_nut
      WHERE id IN (${Prisma.join(nodeIds.map((id) => Prisma.sql`${id}::uuid`))})
        AND ten_nguon = ${PLANNING_DOMAIN_FIXTURE_SOURCE}
    `;
      const remaining = await tx.$queryRaw<Array<{ count: bigint }>>`
      SELECT
        (SELECT count(*) FROM diem_nut WHERE id IN (${Prisma.join(nodeIds.map((id) => Prisma.sql`${id}::uuid`))}) AND ten_nguon = ${PLANNING_DOMAIN_FIXTURE_SOURCE}) +
        (SELECT count(*) FROM tuyen WHERE id = ${routeIds[0]}::uuid AND ten_nguon = ${PLANNING_DOMAIN_FIXTURE_SOURCE}) +
        (SELECT count(*) FROM lo_hang WHERE id IN (${Prisma.join(shipmentIds.map((id) => Prisma.sql`${id}::uuid`))}) AND ten_nguon = ${PLANNING_DOMAIN_FIXTURE_SOURCE}) +
        (SELECT count(*) FROM chuyen_sa_lan WHERE id IN (${Prisma.join(tripIds.map((id) => Prisma.sql`${id}::uuid`))}) AND ten_nguon = ${PLANNING_DOMAIN_FIXTURE_SOURCE}) AS count
    `;
      if (remaining[0]?.count !== 0n)
        fail('Fixture cleanup left owned domain records.');
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
  );
}
