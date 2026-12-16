// Run from repository root. Writes additive research overlays, never original Hybrid.
import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { compileCostCase } from '../src/research-planning/research-cost-compiler';
import { ALIGNMENT_VARIANTS } from '../src/research-planning/research-cost-alignment';
import {
  digest,
  jsonHash,
  loadResearchPackage,
  MANIFEST_SHA256,
} from '../src/research-planning/research-package';
import { TLC_MANIFEST } from '../src/research-planning/research-total-cost';

const python =
  process.env.OPTIMIZER_PYTHON ??
  resolve(
    'services/optimizer/.venv',
    process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python',
  );
const code = `import json,sys
from pathlib import Path
sys.path.insert(0,'services/optimizer/src')
from bargelink_optimizer import hybrid_research
from bargelink_optimizer.f5_input import prepare_problem
from bargelink_optimizer.gross_admission import policy_context,PROPOSED
import os
os.environ['GROSS_POLICY_TEST_ENABLED']='true'
out=[]
for sid in hybrid_research.SCENARIO_IDS:
 f=hybrid_research.load_scenario(Path('.'),sid);p=f['f5_input.json'];c=f['tv1_prechecks.json']
 try:
  with policy_context(PROPOSED):prepare_problem(p,c['external_checks'],c['icd_loading_checks'],allow_synthetic=True)
  reason=None
 except ValueError as e:reason=str(e)
 out.append(dict(id=sid,reason=reason))
print(json.dumps(out))`;
const check = spawnSync(python, ['-c', code], { encoding: 'utf8' });
if (check.status !== 0) throw Error(`Admission check failed: ${check.stderr}`);
const admission = JSON.parse(check.stdout) as {
  id: string;
  reason: string | null;
}[];
const directory =
  'data/research/tlc-alignment-experimental-v1-2026-12-14/gross-allocation-test-v1';
mkdirSync(directory, { recursive: true });
const pkg = loadResearchPackage();
const scenarios = [];
for (const entry of admission.filter((r) => r.reason === null)) {
  const files = pkg.readScenario(entry.id);
  const artifact = {
    scenarioId: entry.id,
    datasetVersion: 'hybrid-v1',
    sourceInputHash: jsonHash(files.input),
    profileManifestSha256: TLC_MANIFEST,
    cases: ALIGNMENT_VARIANTS.filter((v) => v === 'BASE').map((v) => {
      const row = compileCostCase(files, v);
      return { variant: v, input: row.input, input_sha256: row.input_sha256 };
    }),
  };
  const bytes = JSON.stringify(artifact);
  const file = entry.id + '.json';
  writeFileSync(resolve(directory, file), bytes);
  scenarios.push({
    id: entry.id,
    file,
    sha256: digest(bytes),
    sourceInputHash: artifact.sourceInputHash,
  });
}
const registry = {
  registryVersion: 'tlc-admission.v1',
  datasetVersion: 'hybrid-v1',
  status: 'PENDING_TV1_TEST_ONLY',
  admissionPolicyVersion: 'gross-allocation.v1',
  admissionPolicyImplementationSha256: digest(
    readFileSync(
      'services/optimizer/src/bargelink_optimizer/gross_admission.py',
    ),
  ),
  sourceManifestSha256: MANIFEST_SHA256,
  profileManifestSha256: TLC_MANIFEST,
  scenarios,
  rejected: admission.filter((r) => r.reason !== null),
};
const bytes = JSON.stringify(registry);
writeFileSync(resolve(directory, 'registry.json'), bytes);
console.log(
  JSON.stringify({
    admitted: scenarios.length,
    rejected: registry.rejected.length,
    registrySha256: digest(bytes),
  }),
);
