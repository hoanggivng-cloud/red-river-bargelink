import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parseString } from '@fast-csv/parse';
import JSZip from 'jszip';
import canonicalize from 'canonicalize';
import type { F5BoundaryContext } from './f5-input-boundary';
import type { F5InputV1 } from './f5-input-mapper';
import {
  preparePlanningInput,
  type PlanningCreateRequestV1,
} from './planning-preparation';
import { researchMapperRequest } from './research-f5-mapper-request';
import {
  computePlanningSourcePackageSha256,
  expectedFieldUnit,
  expectedPrecision,
  PLANNING_SOURCE_PACKAGE_VERSION,
  REQUIRED_F5_FIELD_PATHS,
  verifyPlanningResearchSourcePackage,
  type PlanningResearchSourcePackageV1 as Package,
  type PlanningSourceFieldBinding,
  type TrustedPlanningResearchApproval,
} from './planning-source-authority';

const datasetVersion = 'research-dataset-v1-2026-11-24';
const version = 'base-control-approved-v1-2026-11-24';
const directory = 'data/research/' + datasetVersion + '/runs/' + version + '/';
const parameters = directory + 'tv1_parameters.approved.csv';
const archive =
  'data/research/provenance-recovery-v1-2026-11-24/recovered_originals.zip';
const trust: TrustedPlanningResearchApproval = {
  scenarioId: 'TV1_BASE_CONTROL_APPROVED_20261124',
  scenarioVersion: version,
  datasetId: 'TV2_RESEARCH_DATASET_V1',
  datasetVersion,
  decisionId: 'USER_TV1_TV2_BASE_RESEARCH_SIGNOFF_20261124',
  approvedScope:
    'BASE_CONTROL_SYNTHETIC_COST_RISK_EMISSIONS_COMPARISON_NOT_OPERATIONAL',
  manifestSha256:
    'fc3e23a7981204816446db86a5fdba9edbfab9cc157a3c24616e2ccaa5a8f15a',
  approvalEvidenceSha256:
    '7221544550dd844214fb1ac2116d47e487648a336eacbafc32c18b950be44721',
  sourceLockSha256:
    '52de9e775473156d4c2d23e3b9d990136619d83adbbff6ab58e1df57cdc36c76',
  fieldEvidenceSha256:
    '1747759df4eb32b4ec1b33925f0152d74f0462c10d91fb6d4e030307a2c8d66f',
  approvedConversions: ['identity'],
};
const digest = (bytes: string | Buffer) =>
  createHash('sha256').update(bytes).digest('hex');
function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error('BASE research source: ' + message);
}
type ReadArtifact = (path: string) => Promise<Buffer>;
async function verifiedBytes(
  read: ReadArtifact,
  path: string,
  expected: string,
) {
  const bytes = await read(path);
  check(digest(bytes) === expected, 'SHA-256 mismatch for ' + path);
  return bytes;
}

// Follow only paths obtained from the pinned manifest or its verified decision lock.
async function readEvidence(read: ReadArtifact) {
  const path = directory + 'manifest.json';
  const content = (
    await verifiedBytes(read, path, trust.manifestSha256)
  ).toString('utf8');
  const manifest = JSON.parse(content) as {
    sha256: Record<string, string>;
    version: string;
    scenario_id: string;
    decision_id: string;
    research_approved: boolean;
    logistics_ready: boolean;
    milp_executed: boolean;
  };
  check(
    manifest.version === version &&
      manifest.scenario_id === trust.scenarioId &&
      manifest.decision_id === trust.decisionId &&
      manifest.research_approved &&
      !manifest.logistics_ready &&
      !manifest.milp_executed,
    'manifest scope mismatch',
  );
  const artifacts: Package['source_artifacts'] = [];
  const entries: Record<string, string> = {};
  async function collect(reader: ReadArtifact, file: string, sha: string) {
    const bytes = await verifiedBytes(reader, file, sha);
    entries[file] = sha;
    artifacts.push({
      artifactId: file,
      path: file,
      sha256: sha,
      content: bytes.toString('utf8'),
    });
  }
  for (const [file, sha] of Object.entries(manifest.sha256))
    await collect(read, file, sha);
  const files = new Map(artifacts.map((a) => [a.path, a.content]));
  function file(name: string) {
    const data = files.get(directory + name);
    check(data !== undefined, 'missing ' + name);
    return data;
  }
  const lock = JSON.parse(file('decision_source_lock.json')) as Record<
    string,
    { origin: string; sha256: string }
  >;
  const zip = await JSZip.loadAsync(
    await verifiedBytes(
      read,
      archive,
      'cf2a6c8fb3e18183c89abddc033c12233e28deed9a4eb37e9633f28fd13ff54a',
    ),
  );
  const recovered: ReadArtifact = async (key) => {
    const member = zip.file(key);
    check(member, 'missing recovered source ' + key);
    return member.async('nodebuffer');
  };
  for (const [key, record] of Object.entries(lock)) {
    await collect(
      record.origin === 'RECOVERED_ZIP' ? recovered : read,
      key,
      record.sha256,
    );
  }
  return {
    manifest: { path, content, sha256: trust.manifestSha256 },
    artifacts,
    entries,
    file,
  };
}

function fieldValues(input: unknown, target: string): unknown[] {
  let values: unknown[] = [input];
  for (const part of target.split('.')) {
    const repeated = part.endsWith('[]');
    const key = repeated ? part.slice(0, -2) : part;
    values = values.flatMap((parent) => {
      check(
        typeof parent === 'object' &&
          parent !== null &&
          Object.hasOwn(parent, key),
        'missing ' + target,
      );
      const value = (parent as Record<string, unknown>)[key];
      if (!repeated) return [value];
      check(Array.isArray(value), 'expected array at ' + target);
      return value as unknown[];
    });
  }
  return values;
}
async function fieldBindings(csv: string, input: F5InputV1, hash: string) {
  const stream = parseString(csv, { headers: true });
  const bindings: PlanningSourceFieldBinding[] = [];
  for await (const item of stream) {
    const row = item as Record<string, string>;
    const target = REQUIRED_F5_FIELD_PATHS.find((p) => p === row.f5_path);
    check(
      target &&
        row.status === 'APPROVED_RESEARCH_ONLY' &&
        row.source_ref === 'decision.json',
      'unapproved parameter ' + row.f5_path,
    );
    check(
      canonicalize(fieldValues(input, target)) ===
        canonicalize(JSON.parse(row.tv1_value)),
      'parameter value mismatch at ' + target,
    );
    bindings.push({
      dataset: trust.datasetId,
      field: 'tv1_value',
      target,
      conversion: 'identity',
      key: { f5_path: target },
      joint_scenario_id: trust.scenarioId,
      artifact_path: parameters,
      artifact_sha256: hash,
      authority: 'approved_scenario',
      unit: expectedFieldUnit(target) ?? row.unit,
      precision: expectedPrecision(target),
    });
  }
  return bindings;
}

type Prechecks = Package['prechecks'];
interface ApprovedWrapper {
  source_bindings: Record<string, unknown>[];
  sidecar: { scenario_bindings: Package['scenario_bindings'] };
  external_checks: {
    road_times: Prechecks['roadTimes'];
    shipment_gross: Prechecks['shipmentGross'];
    trip_weight_budgets: Prechecks['tripWeightBudgets'];
  };
}

/** Stable fixture UUIDv8 (SHA-256) in the approved scenario's research namespace. */
export function baseResearchUuid(
  kind: 'shipments' | 'trips',
  externalId: string,
): string {
  const bytes = createHash('sha256')
    .update(JSON.stringify([trust.scenarioId, kind, externalId]))
    .digest();
  bytes[6] = (bytes[6] & 0x0f) | 0x80;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const id = bytes.subarray(0, 16).toString('hex');
  return [
    id.slice(0, 8),
    id.slice(8, 12),
    id.slice(12, 16),
    id.slice(16, 20),
    id.slice(20),
  ].join('-');
}

export interface BaseResearchSelection {
  scenarioId: string;
  usage: 'research';
  uuidBindings: Package['uuid_bindings'];
  request: PlanningCreateRequestV1;
  capturedAt: string;
}

/** Internal offline entry point. The caller owns the isolated research identity bindings. */
export async function prepareBaseResearchRun(
  repositoryRoot: string,
  selection: BaseResearchSelection,
) {
  return prepareBaseResearchArtifacts(
    (path) => readFile(join(repositoryRoot, path)),
    selection,
  );
}

export async function prepareBaseResearchArtifacts(
  read: ReadArtifact,
  options: BaseResearchSelection,
) {
  const selection = structuredClone(options);
  check(
    selection.usage === 'research' && selection.scenarioId === trust.scenarioId,
    'unsupported scope or scenario',
  );
  check(
    selection.uuidBindings?.shipments && selection.uuidBindings.trips,
    'explicit shipment and trip bindings required',
  );
  const { manifest, artifacts, entries, file } = await readEvidence(read);
  const f5 = JSON.parse(file('f5_input.json')) as F5InputV1;
  const wrapper = JSON.parse(
    file('tv1_input.approved.json'),
  ) as ApprovedWrapper;
  const validation = JSON.parse(file('validation.json')) as {
    icd_loading_checks: Prechecks['icdLoadingChecks'];
  };
  const preparation = JSON.parse(file('preparation.json')) as {
    status: string;
    f5_payload: unknown;
    lineage: unknown[];
  };
  const run = JSON.parse(file('run_manifest.json')) as {
    status: string;
    output_sha256: Record<string, string>;
  };
  const verification = JSON.parse(file('verification.json')) as {
    status: string;
    reproduction: string;
  };
  check(
    [preparation.status, run.status, verification.status].every(
      (s) => s === 'PASS_RESEARCH_ONLY',
    ) && verification.reproduction === 'PASS_BYTE_IDENTICAL',
    'run verification failed',
  );
  check(
    run.output_sha256['f5_input.json'] ===
      entries[directory + 'f5_input.json'] &&
      canonicalize(f5) === canonicalize(preparation.f5_payload),
    'exported payload mismatch',
  );
  const prechecks: Prechecks = {
    roadTimes: wrapper.external_checks.road_times,
    shipmentGross: wrapper.external_checks.shipment_gross,
    tripWeightBudgets: wrapper.external_checks.trip_weight_budgets,
    icdLoadingChecks: validation.icd_loading_checks,
  };
  const proof = canonicalize(prechecks)!;
  const inputSha = digest(canonicalize(f5)!);
  const lockContent = canonicalize(entries)!;
  const body: Omit<Package, 'package_sha256'> = {
    contract_version: PLANNING_SOURCE_PACKAGE_VERSION,
    scenario: { id: trust.scenarioId, version },
    dataset: { id: trust.datasetId, version: datasetVersion },
    f5_input_schema_version: 'f5-offline.1',
    manifest,
    source_lock: {
      path: 'base-research-package-lock.v1',
      entries,
      content: lockContent,
      sha256: digest(lockContent),
    },
    approval: {
      status: 'APPROVED_RESEARCH_ONLY',
      decision_id: trust.decisionId,
      approved_scope: trust.approvedScope,
      evidence_content: file('decision.json'),
      evidence_sha256: trust.approvalEvidenceSha256,
    },
    f5_input: f5,
    f5_input_sha256: inputSha,
    source_artifacts: artifacts,
    source_bindings: await fieldBindings(
      file('tv1_parameters.approved.csv'),
      f5,
      entries[parameters],
    ),
    scenario_bindings: wrapper.sidecar.scenario_bindings,
    prechecks,
    precheck_evidence: {
      content: proof,
      sha256: digest(proof),
      f5_input_sha256: inputSha,
    },
    uuid_bindings: selection.uuidBindings,
  };
  const sourcePackage = {
    ...body,
    package_sha256: computePlanningSourcePackageSha256(body),
  };
  const verified = verifyPlanningResearchSourcePackage(sourcePackage, [trust]);
  check(
    verified.valid,
    verified.issues.map((i) => i.path + ' ' + i.message).join('; '),
  );
  for (const kind of ['shipments', 'trips'] as const) {
    for (const { id } of f5.model[kind]) {
      check(
        baseResearchUuid(kind, id) === selection.uuidBindings[kind][id],
        'incorrect research UUID for ' + id,
      );
    }
  }
  const boundaryContext: F5BoundaryContext = {
    usage: 'research',
    inputSource: 'planning-request',
    researchApproval: {
      status: 'APPROVED_RESEARCH_ONLY',
      scenarioId: trust.scenarioId,
      decisionId: trust.decisionId,
    },
    prechecks,
    sourceLineage: {
      sourceLock: {
        ...entries,
        [manifest.path]: manifest.sha256,
        'base-research-package.v1': sourcePackage.package_sha256,
      },
      sourceBindings: [...wrapper.source_bindings, ...body.source_bindings],
      scenarioBindings: body.scenario_bindings,
    },
  };
  const prepared = preparePlanningInput({
    mapperRequest: researchMapperRequest(
      f5,
      selection.uuidBindings,
      boundaryContext,
    ),
    request: selection.request,
    capturedAt: selection.capturedAt,
  });
  check(
    canonicalize(prepared.snapshot.f5Input) === canonicalize(f5),
    'prepared payload differs from approved input',
  );
  return { sourcePackage, prepared };
}
