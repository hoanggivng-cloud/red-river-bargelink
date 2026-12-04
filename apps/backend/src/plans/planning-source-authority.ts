import { createHash } from 'node:crypto';
import canonicalize from 'canonicalize';
import {
  validateF5InputBoundary,
  type F5BoundaryContext,
} from './f5-input-boundary';

export const PLANNING_SOURCE_PACKAGE_VERSION =
  'planning-research-source-package.v1' as const;

export const REQUIRED_F5_FIELD_PATHS = [
  'contract_version',
  'scenario_id',
  'data_status',
  'generation_method',
  'seed',
  'model.status',
  'model.reason',
  'model.industrial_parks[]',
  'model.icd',
  'model.terminal',
  'model.beta_bps',
  'model.max_chartered_trips',
  'model.emission_cap_kgco2e',
  'model.shipments[].id',
  'model.shipments[].park',
  'model.shipments[].terminal',
  'model.shipments[].n20',
  'model.shipments[].n40',
  'model.shipments[].ready_at',
  'model.shipments[].cutoff_at',
  'model.shipments[].truck_vnd_per_container',
  'model.shipments[].penalty_vnd_per_container',
  'model.shipments[].truck_kgco2e',
  'model.trips[].id',
  'model.trips[].icd',
  'model.trips[].terminal',
  'model.trips[].departure_at',
  'model.trips[].arrival_at',
  'model.trips[].capacity_teu',
  'model.trips[].fixed_vnd',
  'model.trips[].chartered',
  'model.pairs[].shipment',
  'model.pairs[].trip',
  'model.pairs[].multimodal_vnd_per_container',
  'model.pairs[].p_bps',
  'model.pairs[].drayage_h',
  'model.pairs[].terminal_buffer_h',
  'model.pairs[].kgco2e',
  'model.locks[].shipment',
  'model.locks[].option',
  'road_costs[].shipment',
  'road_costs[].basis',
  'road_costs[].components[].code',
  'road_costs[].components[].amount_vnd',
  'multimodal_costs[].shipment',
  'multimodal_costs[].basis',
  'multimodal_costs[].components[].code',
  'multimodal_costs[].components[].amount_vnd',
  'multimodal_costs[].trip',
  'trip_costs[].trip',
  'trip_costs[].basis',
  'trip_costs[].components[].code',
  'trip_costs[].components[].amount_vnd',
] as const;

export interface PlanningSourceArtifact {
  artifactId: string;
  path: string;
  sha256: string;
  content: string;
}

export interface PlanningSourceFieldBinding {
  dataset: string;
  field: string;
  target: (typeof REQUIRED_F5_FIELD_PATHS)[number];
  conversion: string;
  key: Record<string, unknown>;
  joint_scenario_id: string;
  artifact_path: string;
  artifact_sha256: string;
  authority: 'source' | 'approved_derivation' | 'approved_scenario';
  unit: string;
  precision: string;
}

export interface PlanningResearchSourcePackageV1 {
  contract_version: typeof PLANNING_SOURCE_PACKAGE_VERSION;
  scenario: { id: string; version: string };
  dataset: { id: string; version: string };
  f5_input_schema_version: 'f5-offline.1';
  manifest: { path: string; sha256: string; content: string };
  source_lock: {
    path: string;
    sha256: string;
    content: string;
    entries: Record<string, string>;
  };
  approval: {
    status: 'APPROVED_RESEARCH_ONLY';
    decision_id: string;
    approved_scope: string;
    evidence_sha256: string;
    evidence_content: string;
  };
  f5_input: unknown;
  f5_input_sha256: string;
  source_artifacts: PlanningSourceArtifact[];
  source_bindings: PlanningSourceFieldBinding[];
  scenario_bindings: NonNullable<
    F5BoundaryContext['sourceLineage']
  >['scenarioBindings'];
  prechecks: NonNullable<F5BoundaryContext['prechecks']>;
  precheck_evidence: {
    sha256: string;
    f5_input_sha256: string;
    content: string;
  };
  uuid_bindings: NonNullable<F5BoundaryContext['uuidBindings']>;
  package_sha256: string;
}

/** A server-owned trust anchor. Never construct this from the submitted package. */
export interface TrustedPlanningResearchApproval {
  scenarioId: string;
  scenarioVersion: string;
  datasetId: string;
  datasetVersion: string;
  decisionId: string;
  approvedScope: string;
  approvalEvidenceSha256: string;
  manifestSha256: string;
  sourceLockSha256: string;
  fieldEvidenceSha256: string;
  approvedConversions: readonly string[];
}

export type PlanningSourceIssueCode =
  | 'PACKAGE_INVALID'
  | 'HASH_MISMATCH'
  | 'APPROVAL_UNTRUSTED'
  | 'SCENARIO_MISMATCH'
  | 'SOURCE_EVIDENCE_MISSING'
  | 'BINDING_INVALID'
  | 'CONVERSION_UNSUPPORTED'
  | 'PRECHECK_INVALID'
  | 'F5_INPUT_INVALID';

export interface PlanningSourceIssue {
  code: PlanningSourceIssueCode;
  path: string;
  message: string;
}

export interface PlanningSourceVerificationResult {
  valid: boolean;
  issues: PlanningSourceIssue[];
}

const SHA256_PATTERN = /^[a-f0-9]{64}$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function sha256(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

function canonical(value: unknown): string | undefined {
  return canonicalize(value);
}

function addIssue(
  issues: PlanningSourceIssue[],
  code: PlanningSourceIssueCode,
  path: string,
  message: string,
): void {
  issues.push({ code, path, message });
}

function sourceLockDigestEntries(
  value: unknown,
): Record<string, string> | null {
  if (!isRecord(value)) return null;
  const entries: Record<string, string> = {};
  for (const [path, entry] of Object.entries(value)) {
    const digest =
      typeof entry === 'string'
        ? entry
        : isRecord(entry) && typeof entry.sha256 === 'string'
          ? entry.sha256
          : null;
    if (digest === null) return null;
    entries[path] = digest;
  }
  return entries;
}

export function expectedFieldUnit(target: string): string | null {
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
  return null;
}

export function expectedPrecision(target: string): string {
  if (target === 'seed') return 'exact-integer';
  if (/\.ready_at$|\.cutoff_at$|\.departure_at$|\.arrival_at$/.test(target))
    return 'exact-UTC';
  if (/\.chartered$/.test(target)) return 'exact-boolean';
  if (
    /\.(seed|n20|n40|beta_bps|max_chartered_trips|emission_cap_kgco2e|capacity_teu|fixed_vnd|multimodal_vnd_per_container|p_bps|drayage_h|terminal_buffer_h|kgco2e|truck_vnd_per_container|penalty_vnd_per_container|truck_kgco2e)$/.test(
      target,
    ) ||
    /components\[\]\.amount_vnd$/.test(target)
  )
    return 'exact-integer';
  return 'exact-text';
}

export function computePlanningSourcePackageSha256(
  input: Omit<PlanningResearchSourcePackageV1, 'package_sha256'>,
): string {
  const value = canonical(input);
  if (value === undefined)
    throw new TypeError('Planning source package must be canonical JSON.');
  return sha256(value);
}

/**
 * Verifies an explicit research source package against a server-owned approval
 * registry. It does not derive values, repair evidence, access PostgreSQL, or
 * execute the optimizer.
 */
export function verifyPlanningResearchSourcePackage(
  value: unknown,
  trustedApprovals: readonly TrustedPlanningResearchApproval[],
): PlanningSourceVerificationResult {
  const issues: PlanningSourceIssue[] = [];
  if (!isRecord(value)) {
    addIssue(
      issues,
      'PACKAGE_INVALID',
      '$',
      'Source package must be an object.',
    );
    return { valid: false, issues };
  }

  const pkg = value as unknown as PlanningResearchSourcePackageV1;
  const allowedTopLevel = [
    'contract_version',
    'scenario',
    'dataset',
    'f5_input_schema_version',
    'manifest',
    'source_lock',
    'approval',
    'f5_input',
    'f5_input_sha256',
    'source_artifacts',
    'source_bindings',
    'scenario_bindings',
    'prechecks',
    'precheck_evidence',
    'uuid_bindings',
    'package_sha256',
  ];
  if (
    Object.keys(value).length !== allowedTopLevel.length ||
    allowedTopLevel.some((key) => !Object.hasOwn(value, key))
  ) {
    addIssue(
      issues,
      'PACKAGE_INVALID',
      '$',
      'Source package has missing or unsupported top-level fields.',
    );
    return { valid: false, issues };
  }
  if (pkg.contract_version !== PLANNING_SOURCE_PACKAGE_VERSION)
    addIssue(
      issues,
      'PACKAGE_INVALID',
      'contract_version',
      'Unsupported planning source package version.',
    );
  if (
    !isRecord(pkg.scenario) ||
    typeof pkg.scenario.id !== 'string' ||
    !pkg.scenario.id.trim() ||
    typeof pkg.scenario.version !== 'string' ||
    !pkg.scenario.version.trim() ||
    !isRecord(pkg.dataset) ||
    typeof pkg.dataset.id !== 'string' ||
    !pkg.dataset.id.trim() ||
    typeof pkg.dataset.version !== 'string' ||
    !pkg.dataset.version.trim()
  ) {
    addIssue(
      issues,
      'PACKAGE_INVALID',
      'scenario/dataset',
      'Scenario and dataset identifiers and versions are required.',
    );
    return { valid: false, issues };
  }
  if (pkg.f5_input_schema_version !== 'f5-offline.1')
    addIssue(
      issues,
      'PACKAGE_INVALID',
      'f5_input_schema_version',
      'Only f5-offline.1 is supported by this verifier.',
    );

  const approval = trustedApprovals.find(
    (entry) =>
      entry.scenarioId === pkg.scenario.id &&
      entry.scenarioVersion === pkg.scenario.version &&
      entry.datasetId === pkg.dataset.id &&
      entry.datasetVersion === pkg.dataset.version &&
      entry.decisionId === pkg.approval?.decision_id,
  );
  if (!approval) {
    addIssue(
      issues,
      'APPROVAL_UNTRUSTED',
      'approval',
      'No server-owned research approval matches this scenario, dataset and decision.',
    );
  }

  const artifactByPath = new Map<string, PlanningSourceArtifact>();
  if (!Array.isArray(pkg.source_artifacts)) {
    addIssue(
      issues,
      'SOURCE_EVIDENCE_MISSING',
      'source_artifacts',
      'Source artifact contents are required for byte-hash verification.',
    );
  } else {
    for (const [index, artifact] of pkg.source_artifacts.entries()) {
      const path = `source_artifacts[${index}]`;
      if (
        !isRecord(artifact) ||
        typeof artifact.artifactId !== 'string' ||
        !artifact.artifactId.trim() ||
        typeof artifact.path !== 'string' ||
        !artifact.path.trim() ||
        artifact.path.startsWith('/') ||
        artifact.path.split(/[\\/]/).includes('..') ||
        typeof artifact.content !== 'string' ||
        typeof artifact.sha256 !== 'string' ||
        !SHA256_PATTERN.test(artifact.sha256)
      ) {
        addIssue(
          issues,
          'SOURCE_EVIDENCE_MISSING',
          path,
          'Artifact path, UTF-8 content and SHA-256 are required.',
        );
        continue;
      }
      if (artifactByPath.has(artifact.path)) {
        addIssue(
          issues,
          'SOURCE_EVIDENCE_MISSING',
          path,
          'Artifact paths must be unique.',
        );
        continue;
      }
      artifactByPath.set(artifact.path, artifact);
      if (sha256(artifact.content) !== artifact.sha256)
        addIssue(
          issues,
          'HASH_MISMATCH',
          `${path}.sha256`,
          'Artifact SHA-256 does not match its exact UTF-8 content.',
        );
    }
  }

  if (
    !isRecord(pkg.manifest) ||
    typeof pkg.manifest.path !== 'string' ||
    typeof pkg.manifest.content !== 'string' ||
    !SHA256_PATTERN.test(pkg.manifest.sha256) ||
    sha256(pkg.manifest.content) !== pkg.manifest.sha256
  ) {
    addIssue(
      issues,
      'HASH_MISMATCH',
      'manifest',
      'Dataset manifest content and digest are missing or inconsistent.',
    );
  } else if (approval && pkg.manifest.sha256 !== approval.manifestSha256) {
    addIssue(
      issues,
      'APPROVAL_UNTRUSTED',
      'manifest.sha256',
      'Dataset manifest digest is not covered by the trusted approval.',
    );
  }

  if (
    !isRecord(pkg.source_lock) ||
    typeof pkg.source_lock.path !== 'string' ||
    typeof pkg.source_lock.content !== 'string' ||
    !SHA256_PATTERN.test(pkg.source_lock.sha256) ||
    sha256(pkg.source_lock.content) !== pkg.source_lock.sha256
  ) {
    addIssue(
      issues,
      'HASH_MISMATCH',
      'source_lock',
      'Source-lock bytes and digest are missing or inconsistent.',
    );
  } else {
    let parsedLock: unknown;
    try {
      parsedLock = JSON.parse(pkg.source_lock.content) as unknown;
    } catch {
      parsedLock = null;
    }
    const parsedEntries = sourceLockDigestEntries(parsedLock);
    const normalizedEntries = sourceLockDigestEntries(pkg.source_lock.entries);
    if (
      !parsedEntries ||
      !normalizedEntries ||
      canonical(parsedEntries) !== canonical(normalizedEntries)
    ) {
      addIssue(
        issues,
        'SOURCE_EVIDENCE_MISSING',
        'source_lock.entries',
        'Declared source-lock entries do not match the locked artifact.',
      );
    }
    if (approval && pkg.source_lock.sha256 !== approval.sourceLockSha256)
      addIssue(
        issues,
        'APPROVAL_UNTRUSTED',
        'source_lock.sha256',
        'Source-lock digest is not covered by the trusted approval.',
      );
    for (const [path, digest] of Object.entries(normalizedEntries ?? {})) {
      if (!SHA256_PATTERN.test(digest)) {
        addIssue(
          issues,
          'SOURCE_EVIDENCE_MISSING',
          `source_lock.entries.${path}`,
          'Locked source digest must be lowercase SHA-256 hex.',
        );
        continue;
      }
      const artifact = artifactByPath.get(path);
      if (!artifact || artifact.sha256 !== digest)
        addIssue(
          issues,
          'HASH_MISMATCH',
          `source_lock.entries.${path}`,
          'Locked source bytes are missing or do not match the source lock.',
        );
    }
  }

  const approvalEvidence = pkg.approval?.evidence_content;
  if (
    !isRecord(pkg.approval) ||
    pkg.approval.status !== 'APPROVED_RESEARCH_ONLY' ||
    typeof pkg.approval.decision_id !== 'string' ||
    typeof pkg.approval.approved_scope !== 'string' ||
    typeof approvalEvidence !== 'string' ||
    !SHA256_PATTERN.test(pkg.approval.evidence_sha256) ||
    sha256(approvalEvidence) !== pkg.approval.evidence_sha256
  ) {
    addIssue(
      issues,
      'APPROVAL_UNTRUSTED',
      'approval',
      'Approval status and content-addressed evidence are required.',
    );
  } else {
    let approvalRecord: unknown;
    try {
      approvalRecord = JSON.parse(approvalEvidence) as unknown;
    } catch {
      approvalRecord = null;
    }
    if (
      !isRecord(approvalRecord) ||
      approvalRecord.status !== 'APPROVED_RESEARCH_ONLY' ||
      approvalRecord.scenario_id !== pkg.scenario.id ||
      approvalRecord.decision_id !== pkg.approval.decision_id ||
      approvalRecord.approved_scope !== pkg.approval.approved_scope
    )
      addIssue(
        issues,
        'APPROVAL_UNTRUSTED',
        'approval.evidence_content',
        'Approval evidence does not identify the exact scenario, decision and scope.',
      );
    if (
      approval &&
      (pkg.approval.evidence_sha256 !== approval.approvalEvidenceSha256 ||
        pkg.approval.approved_scope !== approval.approvedScope)
    )
      addIssue(
        issues,
        'APPROVAL_UNTRUSTED',
        'approval.evidence_sha256',
        'Approval evidence digest or scope is not trusted by the server registry.',
      );
  }

  const f5InputCanonical = canonical(pkg.f5_input);
  if (
    f5InputCanonical === undefined ||
    !SHA256_PATTERN.test(pkg.f5_input_sha256) ||
    sha256(f5InputCanonical) !== pkg.f5_input_sha256
  )
    addIssue(
      issues,
      'HASH_MISMATCH',
      'f5_input_sha256',
      'F5 input digest must hash the exact JCS canonical input.',
    );
  if (
    !isRecord(pkg.f5_input) ||
    pkg.f5_input.contract_version !== 'f5-offline.1' ||
    pkg.f5_input.scenario_id !== pkg.scenario.id
  )
    addIssue(
      issues,
      'SCENARIO_MISMATCH',
      'f5_input',
      'F5 input schema or scenario does not match the source package.',
    );

  const bindingTargets = new Set<string>();
  if (!Array.isArray(pkg.source_bindings)) {
    addIssue(
      issues,
      'BINDING_INVALID',
      'source_bindings',
      'Complete field-level source bindings are required.',
    );
  } else {
    for (const [index, binding] of pkg.source_bindings.entries()) {
      const path = `source_bindings[${index}]`;
      if (
        !isRecord(binding) ||
        typeof binding.dataset !== 'string' ||
        !binding.dataset.trim() ||
        typeof binding.field !== 'string' ||
        !binding.field.trim() ||
        typeof binding.target !== 'string' ||
        typeof binding.conversion !== 'string' ||
        !binding.conversion.trim() ||
        !isRecord(binding.key) ||
        Object.keys(binding.key).length === 0 ||
        binding.joint_scenario_id !== pkg.scenario.id ||
        typeof binding.artifact_path !== 'string' ||
        typeof binding.artifact_sha256 !== 'string' ||
        !['source', 'approved_derivation', 'approved_scenario'].includes(
          String(binding.authority),
        ) ||
        typeof binding.unit !== 'string' ||
        !binding.unit.trim() ||
        typeof binding.precision !== 'string' ||
        !binding.precision.trim()
      ) {
        addIssue(
          issues,
          'BINDING_INVALID',
          path,
          'Field binding requires source key, target, authority, unit, precision and conversion.',
        );
        continue;
      }
      if (!REQUIRED_F5_FIELD_PATHS.includes(binding.target)) {
        addIssue(
          issues,
          'BINDING_INVALID',
          `${path}.target`,
          'Field binding target is not part of f5-offline.1.',
        );
      }
      if (bindingTargets.has(binding.target))
        addIssue(
          issues,
          'BINDING_INVALID',
          `${path}.target`,
          'Field target is duplicated.',
        );
      bindingTargets.add(binding.target);
      const artifact = artifactByPath.get(binding.artifact_path);
      if (
        !artifact ||
        artifact.sha256 !== binding.artifact_sha256 ||
        pkg.source_lock?.entries?.[binding.artifact_path] !==
          binding.artifact_sha256
      )
        addIssue(
          issues,
          'HASH_MISMATCH',
          `${path}.artifact_sha256`,
          'Field binding is not linked to exact content in the source lock.',
        );
      const expectedUnit = expectedFieldUnit(binding.target);
      if (expectedUnit && binding.unit !== expectedUnit)
        addIssue(
          issues,
          'BINDING_INVALID',
          `${path}.unit`,
          `Expected exact unit ${expectedUnit} for this F5 field.`,
        );
      if (binding.precision !== expectedPrecision(binding.target))
        addIssue(
          issues,
          'BINDING_INVALID',
          `${path}.precision`,
          `Expected ${expectedPrecision(binding.target)} precision for this F5 field.`,
        );
      if (
        approval &&
        !approval.approvedConversions.includes(binding.conversion)
      )
        addIssue(
          issues,
          'CONVERSION_UNSUPPORTED',
          `${path}.conversion`,
          'Conversion is not included in the trusted research approval.',
        );
    }
  }
  const requiredTargets = new Set<string>(REQUIRED_F5_FIELD_PATHS);
  for (const target of requiredTargets)
    if (!bindingTargets.has(target))
      addIssue(
        issues,
        'SOURCE_EVIDENCE_MISSING',
        `source_bindings.${target}`,
        'No field-level source or approved derivation evidence is bound to this F5 field.',
      );
  for (const target of bindingTargets)
    if (!requiredTargets.has(target))
      addIssue(
        issues,
        'BINDING_INVALID',
        `source_bindings.${target}`,
        'Unsupported field binding target.',
      );
  const fieldBindingsCanonical = canonical(pkg.source_bindings);
  if (
    approval &&
    (fieldBindingsCanonical === undefined ||
      sha256(fieldBindingsCanonical) !== approval.fieldEvidenceSha256)
  )
    addIssue(
      issues,
      'APPROVAL_UNTRUSTED',
      'source_bindings',
      'Field-level source/conversion evidence is not covered by the trusted approval digest.',
    );

  const precheckCanonical = canonical(pkg.prechecks);
  if (
    precheckCanonical === undefined ||
    !isRecord(pkg.precheck_evidence) ||
    typeof pkg.precheck_evidence.content !== 'string' ||
    !SHA256_PATTERN.test(pkg.precheck_evidence.sha256) ||
    sha256(pkg.precheck_evidence.content) !== pkg.precheck_evidence.sha256 ||
    pkg.precheck_evidence.content !== precheckCanonical ||
    pkg.precheck_evidence.f5_input_sha256 !== pkg.f5_input_sha256
  )
    addIssue(
      issues,
      'PRECHECK_INVALID',
      'precheck_evidence',
      'Precheck evidence must be content-addressed and bound to the exact F5 input digest.',
    );

  if (approval) {
    const context: F5BoundaryContext = {
      usage: 'research',
      inputSource: 'planning-request',
      researchApproval: {
        status: 'APPROVED_RESEARCH_ONLY',
        scenarioId: pkg.scenario.id,
        decisionId: pkg.approval?.decision_id ?? '',
      },
      sourceLineage: {
        sourceLock: pkg.source_lock?.entries ?? {},
        sourceBindings: pkg.source_bindings ?? [],
        scenarioBindings: pkg.scenario_bindings ?? {},
      },
      prechecks: pkg.prechecks,
      uuidBindings: pkg.uuid_bindings,
    };
    const result = validateF5InputBoundary(pkg.f5_input, context);
    for (const error of result.errors)
      addIssue(issues, 'F5_INPUT_INVALID', 'f5_input', error);
  }

  const { package_sha256: packageSha256, ...body } = pkg;
  const packageCanonical = canonical(body);
  if (
    packageCanonical === undefined ||
    !SHA256_PATTERN.test(packageSha256) ||
    sha256(packageCanonical) !== packageSha256
  )
    addIssue(
      issues,
      'HASH_MISMATCH',
      'package_sha256',
      'Package digest does not match its canonical content.',
    );

  return { valid: issues.length === 0, issues };
}
