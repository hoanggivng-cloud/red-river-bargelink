import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  digest,
  F5Input,
  jsonHash,
  packageRoot,
  ResearchFiles,
  selectResearchInput,
} from './research-package';
import { compileCostCase } from './research-cost-compiler';
import {
  admittedCostScenario,
  costRegistrySettings,
} from './research-cost-registry';
import {
  buildTotalCost,
  loadTotalCostProfile,
  TLC_MANIFEST,
} from './research-total-cost';

export const ALIGNMENT_ID = 'tlc-alignment-experimental-v1-2026-12-14';
export const ALIGNMENT_SHA =
  'b79e7cd08e952401e4cd7492d14d1fbdf13877dc5deda3593a553695af7f8c65';
export const ALIGNMENT_VARIANTS = [
  'BASE',
  'BUNDLED_LIFTS',
  'ROAD_TERMINAL_BUNDLED',
  'STORAGE_DOUBLE',
  'TOLLS_SEPARATE',
  'FX_LOW',
  'FX_HIGH',
  'CHARTER_LOW',
  'CHARTER_HIGH',
] as const;
export type AlignmentVariant = (typeof ALIGNMENT_VARIANTS)[number];
type Evidence = {
  shipment: string;
  trip: string;
  lines: ReturnType<typeof buildTotalCost>['lines'];
};
type Case = {
  variant: AlignmentVariant;
  input: F5Input;
  input_sha256: string;
  pair_evidence: Evidence[];
};

/** Closed, pinned research overlay, never a browser supplied price payload. */
export function alignedResearchInput(
  files: ResearchFiles,
  ids: string[],
  beta: number,
  variant: AlignmentVariant,
) {
  const entry = admittedCostScenario(files.input.scenario_id);
  const bytes = readFileSync(
    resolve(packageRoot(), costRegistrySettings().directory, entry.file),
  );
  if (digest(bytes) !== entry.sha256)
    throw new Error('Scenario cost artifact changed');
  const artifact = JSON.parse(bytes.toString('utf8')) as {
    scenarioId: string;
    datasetVersion: string;
    sourceInputHash: string;
    profileManifestSha256: string;
    cases: Case[];
  };
  if (
    artifact.scenarioId !== files.input.scenario_id ||
    artifact.datasetVersion !== 'hybrid-v1' ||
    jsonHash(files.input) !== entry.sourceInputHash ||
    artifact.sourceInputHash !== entry.sourceInputHash ||
    artifact.profileManifestSha256 !== TLC_MANIFEST ||
    (files.scenario as { scenario_version?: string }).scenario_version !==
      'hybrid-v1'
  )
    throw new Error(
      'Scenario/dataset/source hash differs from cost admission registry',
    );
  const pinned = artifact.cases.find((c) => c.variant === variant);
  if (
    !pinned ||
    pinned.input.scenario_id !== artifact.scenarioId ||
    jsonHash(pinned.input) !== pinned.input_sha256
  )
    throw new Error('Unknown or corrupted cost assumption variant');
  const row = compileCostCase(files, variant);
  if (row.input_sha256 !== pinned.input_sha256)
    throw new Error('F4 cost ledger drift');
  const profile = loadTotalCostProfile();
  return {
    input: selectResearchInput(row.input, ids, beta),
    metadata: {
      modelId: ALIGNMENT_ID,
      status: 'EXPERIMENTAL_RESEARCH_ONLY',
      variant,
      artifactSha256: entry.sha256,
      registrySha256: costRegistrySettings().sha,
      registryVersion: 'tlc-admission.v1',
      profileManifestSha256: TLC_MANIFEST,
      sourceInputHash: artifact.sourceInputHash,
      datasetVersion: 'hybrid-v1',
      boundary:
        'Loaded KCN gate to TC-HICT yard receipt plus declared storage and expected risk',
      co2Scope: 'Hybrid transport WTW only; handling/storage emissions MISSING',
      riskPolicy:
        'Original per-shipment/per-trip probability; fixed charter charged once per opened trip',
      assumptions: profile.assumptions,
      sourceGaps: profile.source_gaps,
      ledger: row.pair_evidence.filter((e) => ids.includes(e.shipment)),
      cohortLimit:
        'Select aligned F4 for exact per-pair expectation when representable at f4.1 precision. Original F4 keeps max-p. Heterogeneous risk/lane/mixed-size cohort has no certified scalar threshold.',
    },
  };
}
