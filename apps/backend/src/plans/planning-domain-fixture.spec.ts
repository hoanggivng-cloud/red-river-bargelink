import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import {
  assertPlanningDomainFixtureDatabaseUrl,
  buildPlanningDomainFixture,
  PLANNING_DOMAIN_FIXTURE_DATABASE,
  PLANNING_DOMAIN_FIXTURE_NAMESPACE,
} from './planning-domain-fixture';
import {
  baseResearchUuid,
  prepareBaseResearchRun,
} from './planning-research-base';
import {
  researchRoot,
  researchSelection,
} from './planning-research-base.test-fixture';
import type { F5InputV1 } from './f5-input-mapper';

const repositoryRoot = resolve(__dirname, '../../../..');
const runPath =
  'data/research/research-dataset-v1-2026-11-24/runs/' +
  'base-control-approved-v1-2026-11-24';

async function sourceFiles() {
  const [f5Bytes, nodesCsvBytes, decisionBytes] = await Promise.all([
    readFile(resolve(repositoryRoot, runPath, 'f5_input.json')),
    readFile(
      resolve(
        repositoryRoot,
        'data/research/identity-routing-v1-2026-11-22/nodes.csv',
      ),
    ),
    readFile(
      resolve(
        repositoryRoot,
        'docs/api/planning-domain-fixture-decisions-v1.md',
      ),
    ),
  ]);
  const f5 = JSON.parse(f5Bytes.toString('utf8')) as F5InputV1;
  const uuidBindings = {
    shipments: Object.fromEntries(
      f5.model.shipments.map(({ id }) => [
        id,
        baseResearchUuid('shipments', id),
      ]),
    ),
    trips: Object.fromEntries(
      f5.model.trips.map(({ id }) => [id, baseResearchUuid('trips', id)]),
    ),
  };
  return { f5Bytes, nodesCsvBytes, decisionBytes, uuidBindings };
}

describe('Planning research domain fixture v1', () => {
  it('reuses the verified source package and preparation UUID bindings', async () => {
    const { prepared } = await prepareBaseResearchRun(
      researchRoot,
      researchSelection(),
    );
    expect(prepared.snapshot.researchApproval).toEqual({
      status: 'APPROVED_RESEARCH_ONLY',
      scenarioId: 'TV1_BASE_CONTROL_APPROVED_20261124',
      decisionId: 'USER_TV1_TV2_BASE_RESEARCH_SIGNOFF_20261124',
    });
    expect(
      prepared.snapshot.sourceLineage.sourceLock[
        'data/research/research-dataset-v1-2026-11-24/runs/base-control-approved-v1-2026-11-24/f5_input.json'
      ],
    ).toBe('0afcf30a84cb44aabe048ed3e40180d52b29c654d2640e6e280c0433c364a524');
    expect(
      prepared.snapshot.sourceLineage.sourceLock['base-research-package.v1'],
    ).toMatch(/^[a-f0-9]{64}$/);
  });

  it('projects the approved BASE input with stable source-compatible UUID bindings', async () => {
    const { f5Bytes, nodesCsvBytes, decisionBytes, uuidBindings } =
      await sourceFiles();
    const beforeF5 = Buffer.from(f5Bytes);
    const beforeNodes = Buffer.from(nodesCsvBytes);
    const projection = await buildPlanningDomainFixture(
      f5Bytes,
      nodesCsvBytes,
      decisionBytes,
      uuidBindings,
      'a'.repeat(64),
    );

    expect(projection.nodes).toHaveLength(12);
    expect(projection.shipments).toHaveLength(16);
    expect(projection.trips).toHaveLength(2);
    expect(projection.route).toMatchObject({
      code: 'SYN_ROUTE_ICD001_PORT001_WATERWAY_V1',
      originNodeId: projection.nodes.find(({ code }) => code === 'ICD001_BERTH')
        ?.id,
      destinationNodeId: projection.nodes.find(
        ({ code }) => code === 'PORT001_BERTH',
      )?.id,
    });
    expect(
      projection.nodes.find(({ code }) => code === 'KCN005'),
    ).toMatchObject({
      nodeType: 'industrial_cluster',
      role: 'reference_access_point_yen_phong_ii_c_only',
    });
    expect(
      projection.nodes.find(({ code }) => code === 'ICD001_BERTH')?.nodeType,
    ).toBe('icd');
    expect(
      projection.nodes.find(({ code }) => code === 'PORT001_BERTH')?.nodeType,
    ).toBe('seaport');
    expect(projection.shipments[0].destinationNodeId).toBe(
      projection.nodes.find(({ code }) => code === 'PORT001_GATE')?.id,
    );
    expect(projection.trips.map(({ season }) => season)).toEqual([
      'all_year',
      'all_year',
    ]);
    expect(projection.package.crosswalk).toHaveLength(31);
    expect(projection.package.source_hashes.f5_input_sha256).toMatch(
      /^[a-f0-9]{64}$/,
    );
    expect(projection.package.crosswalk_sha256).toMatch(/^[a-f0-9]{64}$/);
    expect(projection.package.classification).toBe(
      'synthetic_research_fixture',
    );
    expect(f5Bytes).toEqual(beforeF5);
    expect(nodesCsvBytes).toEqual(beforeNodes);
  });

  it('preserves the Backend UUIDv8 shipment and trip bindings', async () => {
    const { f5Bytes, nodesCsvBytes, decisionBytes, uuidBindings } =
      await sourceFiles();
    const projection = await buildPlanningDomainFixture(
      f5Bytes,
      nodesCsvBytes,
      decisionBytes,
      uuidBindings,
      'b'.repeat(64),
    );
    const shipment = projection.shipments[0];
    const trip = projection.trips[0];
    expect(shipment.id).toBe(
      baseResearchUuid('shipments', shipment.externalId),
    );
    expect(trip.id).toBe(baseResearchUuid('trips', trip.externalId));
    expect(
      projection.package.crosswalk.find(
        ({ entity_type, external_id }) =>
          entity_type === 'shipment' && external_id === shipment.externalId,
      )?.database_uuid,
    ).toBe(shipment.id);
    expect(PLANNING_DOMAIN_FIXTURE_NAMESPACE).toBe(
      '7df34950-fd49-5d0d-88cf-9f047a9c2b61',
    );
  });

  it('rejects a stale or modified F5 source digest', async () => {
    const { f5Bytes, nodesCsvBytes, decisionBytes, uuidBindings } =
      await sourceFiles();
    const modified = Buffer.from(f5Bytes);
    modified[modified.length - 2] ^= 1;
    await expect(
      buildPlanningDomainFixture(
        modified,
        nodesCsvBytes,
        decisionBytes,
        uuidBindings,
        'c'.repeat(64),
      ),
    ).rejects.toThrow(/f5_input.json SHA-256 mismatch/);
  });

  it('rejects altered coordinate source and invalid UUID bindings', async () => {
    const { f5Bytes, nodesCsvBytes, decisionBytes, uuidBindings } =
      await sourceFiles();
    await expect(
      buildPlanningDomainFixture(
        f5Bytes,
        Buffer.from(nodesCsvBytes.toString('utf8') + '\n'),
        decisionBytes,
        uuidBindings,
        'd'.repeat(64),
      ),
    ).rejects.toThrow(/nodes.csv SHA-256 mismatch/);
    await expect(
      buildPlanningDomainFixture(
        f5Bytes,
        nodesCsvBytes,
        decisionBytes,
        {
          ...uuidBindings,
          shipments: { ...uuidBindings.shipments, SYN_KCN001_20: 'not-a-uuid' },
        },
        'e'.repeat(64),
      ),
    ).rejects.toThrow(/Shipment UUID binding/);
  });

  it('rejects a modified fixture decision record before any persistence path', async () => {
    const { f5Bytes, nodesCsvBytes, decisionBytes, uuidBindings } =
      await sourceFiles();
    const modifiedDecision = Buffer.from(decisionBytes);
    modifiedDecision[modifiedDecision.length - 2] ^= 1;
    await expect(
      buildPlanningDomainFixture(
        f5Bytes,
        nodesCsvBytes,
        modifiedDecision,
        uuidBindings,
        'f'.repeat(64),
      ),
    ).rejects.toThrow(/decision record SHA-256 mismatch/);
  });

  it('fails closed unless the exact disposable loopback database is enabled', () => {
    expect(() => assertPlanningDomainFixtureDatabaseUrl({})).toThrow(
      /PLANNING_DOMAIN_FIXTURE_ENABLE=1/,
    );
    expect(() =>
      assertPlanningDomainFixtureDatabaseUrl({
        PLANNING_DOMAIN_FIXTURE_ENABLE: '1',
        PLANNING_DOMAIN_FIXTURE_DATABASE_URL:
          'postgresql://user:pass@db.example:5432/bargelink_planning_fixture_test',
      }),
    ).toThrow(/loopback/);
    expect(() =>
      assertPlanningDomainFixtureDatabaseUrl({
        PLANNING_DOMAIN_FIXTURE_ENABLE: '1',
        PLANNING_DOMAIN_FIXTURE_DATABASE_URL:
          'postgresql://user:pass@127.0.0.1:5432/bargelink_test',
      }),
    ).toThrow(new RegExp(PLANNING_DOMAIN_FIXTURE_DATABASE));
    expect(
      assertPlanningDomainFixtureDatabaseUrl({
        PLANNING_DOMAIN_FIXTURE_ENABLE: '1',
        PLANNING_DOMAIN_FIXTURE_DATABASE_URL: `postgresql://user:pass@127.0.0.1:5432/${PLANNING_DOMAIN_FIXTURE_DATABASE}?schema=public`,
      }),
    ).toContain(PLANNING_DOMAIN_FIXTURE_DATABASE);
  });
});
