import { createHash } from 'node:crypto';
import canonicalize from 'canonicalize';
import { planningPreparationInput } from './planning-preparation.test-fixture';
import {
  computePlanningSourcePackageSha256,
  PLANNING_SOURCE_PACKAGE_VERSION,
  REQUIRED_F5_FIELD_PATHS,
  verifyPlanningResearchSourcePackage,
  type PlanningResearchSourcePackageV1,
  type TrustedPlanningResearchApproval,
} from './planning-source-authority';
import { preparePlanningInput } from './planning-preparation';

const sha256 = (value: string) =>
  createHash('sha256').update(value, 'utf8').digest('hex');
const jcs = (value: unknown) => {
  const result = canonicalize(value);
  if (result === undefined) throw new Error('Expected canonical JSON.');
  return result;
};

function testUnit(target: string): string {
  if (/beta_bps$|p_bps$/.test(target)) return 'basis_point';
  if (
    /truck_vnd_per_container$|penalty_vnd_per_container$|multimodal_vnd_per_container$/.test(
      target,
    )
  )
    return 'VND/container';
  if (/fixed_vnd$/.test(target)) return 'VND/trip';
  if (/components\[\]\.amount_vnd$/.test(target))
    return target.startsWith('trip_costs') ? 'VND/trip' : 'VND/container';
  if (/emission_cap_kgco2e$/.test(target)) return 'kgCO2e/plan';
  if (/truck_kgco2e$|pairs\[\]\.kgco2e$/.test(target)) return 'kgCO2e/lot';
  if (/drayage_h$|terminal_buffer_h$/.test(target)) return 'hour';
  if (/capacity_teu$/.test(target)) return 'TEU';
  if (/\.n20$|\.n40$/.test(target)) return 'container';
  if (/costs\[\]\.basis$/.test(target))
    return target.startsWith('trip_costs') ? 'VND/trip' : 'VND/container';
  return 'scenario-defined';
}

function testPrecision(target: string): string {
  if (/\.ready_at$|\.cutoff_at$|\.departure_at$|\.arrival_at$/.test(target))
    return 'exact-UTC';
  if (/\.chartered$/.test(target)) return 'exact-boolean';
  if (
    target === 'seed' ||
    /\.(n20|n40|beta_bps|max_chartered_trips|emission_cap_kgco2e|capacity_teu|fixed_vnd|multimodal_vnd_per_container|p_bps|drayage_h|terminal_buffer_h|kgco2e|truck_vnd_per_container|penalty_vnd_per_container|truck_kgco2e)$/.test(
      target,
    ) ||
    /components\[\]\.amount_vnd$/.test(target)
  )
    return 'exact-integer';
  return 'exact-text';
}

function packageFixture() {
  const prepared = preparePlanningInput(planningPreparationInput());
  const scenarioId = prepared.snapshot.f5Input.scenario_id;
  const sourceContent = 'TEST_ONLY source artifact; not production evidence.\n';
  const sourcePath = 'test-only/source.txt';
  const sourceDigest = sha256(sourceContent);
  const sourceEntries = { [sourcePath]: sourceDigest };
  const sourceLockContent = jcs(sourceEntries);
  const sourceLockDigest = sha256(sourceLockContent);
  const manifestContent = jcs({
    dataset_id: 'TEST_ONLY_DATASET',
    dataset_version: 'test-only-v1',
  });
  const manifestDigest = sha256(manifestContent);
  const approvalEvidence = {
    status: 'APPROVED_RESEARCH_ONLY',
    scenario_id: scenarioId,
    decision_id: 'TEST_ONLY_NOT_A_REAL_APPROVAL',
    approved_scope: 'TEST_ONLY_VERIFIER_MECHANICS',
  };
  const approvalContent = JSON.stringify(approvalEvidence);
  const approvalDigest = sha256(approvalContent);
  const sourceBindings = REQUIRED_F5_FIELD_PATHS.map((target) => ({
    dataset: 'TEST_ONLY_DATASET',
    field: target,
    target,
    conversion: 'TEST_ONLY_NO_CONVERSION',
    key: { fixture: 'TEST_ONLY' },
    joint_scenario_id: scenarioId,
    artifact_path: sourcePath,
    artifact_sha256: sourceDigest,
    authority: 'source' as const,
    unit: testUnit(target),
    precision: testPrecision(target),
  }));
  const f5InputSha256 = sha256(jcs(prepared.snapshot.f5Input));
  const precheckContent = jcs(prepared.snapshot.prechecks);
  const packageWithoutHash: Omit<
    PlanningResearchSourcePackageV1,
    'package_sha256'
  > = {
    contract_version: PLANNING_SOURCE_PACKAGE_VERSION,
    scenario: { id: scenarioId, version: 'test-only-scenario-v1' },
    dataset: { id: 'TEST_ONLY_DATASET', version: 'test-only-v1' },
    f5_input_schema_version: 'f5-offline.1',
    manifest: {
      path: 'test-only/manifest.json',
      sha256: manifestDigest,
      content: manifestContent,
    },
    source_lock: {
      path: 'test-only/source-lock.json',
      sha256: sourceLockDigest,
      content: sourceLockContent,
      entries: sourceEntries,
    },
    approval: {
      status: 'APPROVED_RESEARCH_ONLY',
      decision_id: approvalEvidence.decision_id,
      approved_scope: approvalEvidence.approved_scope,
      evidence_sha256: approvalDigest,
      evidence_content: approvalContent,
    },
    f5_input: structuredClone(prepared.snapshot.f5Input),
    f5_input_sha256: f5InputSha256,
    source_artifacts: [
      {
        artifactId: 'TEST_ONLY_SOURCE',
        path: sourcePath,
        sha256: sourceDigest,
        content: sourceContent,
      },
    ],
    source_bindings: sourceBindings,
    scenario_bindings: structuredClone(
      prepared.snapshot.sourceLineage.scenarioBindings,
    ),
    prechecks: structuredClone(prepared.snapshot.prechecks),
    precheck_evidence: {
      sha256: sha256(precheckContent),
      f5_input_sha256: f5InputSha256,
      content: precheckContent,
    },
    uuid_bindings: structuredClone(prepared.snapshot.uuidBindings),
  };
  const fieldEvidenceSha256 = sha256(jcs(sourceBindings));
  const trustedApproval: TrustedPlanningResearchApproval = {
    scenarioId,
    scenarioVersion: 'test-only-scenario-v1',
    datasetId: 'TEST_ONLY_DATASET',
    datasetVersion: 'test-only-v1',
    decisionId: approvalEvidence.decision_id,
    approvedScope: approvalEvidence.approved_scope,
    approvalEvidenceSha256: approvalDigest,
    manifestSha256: manifestDigest,
    sourceLockSha256: sourceLockDigest,
    fieldEvidenceSha256,
    approvedConversions: ['TEST_ONLY_NO_CONVERSION'],
  };
  const pkg: PlanningResearchSourcePackageV1 = {
    ...packageWithoutHash,
    package_sha256: computePlanningSourcePackageSha256(packageWithoutHash),
  };
  return { pkg, trustedApproval };
}

function reseal(pkg: PlanningResearchSourcePackageV1): void {
  const { package_sha256: _old, ...body } = pkg;
  void _old;
  pkg.package_sha256 = computePlanningSourcePackageSha256(body);
}

function refreshF5Digest(pkg: PlanningResearchSourcePackageV1): void {
  pkg.f5_input_sha256 = sha256(jcs(pkg.f5_input));
  pkg.precheck_evidence.f5_input_sha256 = pkg.f5_input_sha256;
  reseal(pkg);
}

describe('Planning research source authority verifier', () => {
  it('verifies a complete package against explicit test-only trust evidence', () => {
    const { pkg, trustedApproval } = packageFixture();
    expect(verifyPlanningResearchSourcePackage(pkg, [trustedApproval])).toEqual(
      { valid: true, issues: [] },
    );
  });

  it('rejects a package with no trusted approval entry', () => {
    const { pkg } = packageFixture();
    const result = verifyPlanningResearchSourcePackage(pkg, []);
    expect(result.valid).toBe(false);
    expect(result.issues.map((issue) => issue.code)).toContain(
      'APPROVAL_UNTRUSTED',
    );
  });

  it('rejects missing field lineage', () => {
    const { pkg, trustedApproval } = packageFixture();
    pkg.source_bindings.pop();
    reseal(pkg);
    const result = verifyPlanningResearchSourcePackage(pkg, [trustedApproval]);
    expect(result.valid).toBe(false);
    expect(
      result.issues.some(
        (issue) =>
          issue.code === 'SOURCE_EVIDENCE_MISSING' &&
          issue.path.includes('trip_costs[].components[].amount_vnd'),
      ),
    ).toBe(true);
  });

  it('rejects an artifact whose bytes no longer match the declared hash', () => {
    const { pkg, trustedApproval } = packageFixture();
    pkg.source_artifacts[0].content += 'modified';
    reseal(pkg);
    const result = verifyPlanningResearchSourcePackage(pkg, [trustedApproval]);
    expect(result.issues.map((issue) => issue.code)).toContain('HASH_MISMATCH');
  });

  it('rejects mismatched external ID to database UUID bindings', () => {
    const { pkg, trustedApproval } = packageFixture();
    pkg.uuid_bindings.shipments[Object.keys(pkg.uuid_bindings.shipments)[0]] =
      'not-a-uuid';
    reseal(pkg);
    const result = verifyPlanningResearchSourcePackage(pkg, [trustedApproval]);
    expect(result.issues.map((issue) => issue.code)).toContain(
      'F5_INPUT_INVALID',
    );
  });

  it('rejects missing F5 cost inputs instead of filling them', () => {
    const { pkg, trustedApproval } = packageFixture();
    delete (pkg.f5_input as Record<string, unknown>).road_costs;
    refreshF5Digest(pkg);
    const result = verifyPlanningResearchSourcePackage(pkg, [trustedApproval]);
    expect(result.issues.map((issue) => issue.code)).toContain(
      'F5_INPUT_INVALID',
    );
  });

  it('rejects tariff conversions absent from the trusted decision', () => {
    const { pkg, trustedApproval } = packageFixture();
    pkg.source_bindings[0].conversion = 'PER_TEU_TO_PER_CONTAINER_UNAPPROVED';
    trustedApproval.fieldEvidenceSha256 = sha256(jcs(pkg.source_bindings));
    reseal(pkg);
    const result = verifyPlanningResearchSourcePackage(pkg, [trustedApproval]);
    expect(result.issues.map((issue) => issue.code)).toContain(
      'CONVERSION_UNSUPPORTED',
    );
  });

  it('rejects fractional monetary values without rounding', () => {
    const { pkg, trustedApproval } = packageFixture();
    const input = pkg.f5_input as {
      model: { shipments: Array<{ truck_vnd_per_container: number }> };
    };
    input.model.shipments[0].truck_vnd_per_container += 0.5;
    refreshF5Digest(pkg);
    const result = verifyPlanningResearchSourcePackage(pkg, [trustedApproval]);
    expect(result.issues.map((issue) => issue.code)).toContain(
      'F5_INPUT_INVALID',
    );
  });

  it('rejects scenario and version mismatches', () => {
    const { pkg, trustedApproval } = packageFixture();
    pkg.scenario.version = 'other-version';
    reseal(pkg);
    const result = verifyPlanningResearchSourcePackage(pkg, [trustedApproval]);
    expect(result.valid).toBe(false);
    expect(result.issues.map((issue) => issue.code)).toContain(
      'APPROVAL_UNTRUSTED',
    );
  });

  it('rejects prechecks detached from the exact F5 input', () => {
    const { pkg, trustedApproval } = packageFixture();
    pkg.precheck_evidence.f5_input_sha256 = '0'.repeat(64);
    reseal(pkg);
    const result = verifyPlanningResearchSourcePackage(pkg, [trustedApproval]);
    expect(result.issues.map((issue) => issue.code)).toContain(
      'PRECHECK_INVALID',
    );
  });

  it('rejects package digest tampering', () => {
    const { pkg, trustedApproval } = packageFixture();
    pkg.package_sha256 = '0'.repeat(64);
    const result = verifyPlanningResearchSourcePackage(pkg, [trustedApproval]);
    expect(result.issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: 'HASH_MISMATCH',
          path: 'package_sha256',
        }),
      ]),
    );
  });
});
