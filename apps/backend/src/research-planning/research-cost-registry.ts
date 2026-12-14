import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { digest, MANIFEST_SHA256, packageRoot } from './research-package';
import { TLC_MANIFEST } from './research-total-cost';

export const REGISTRY_SHA =
  'cc68eb2b6559ddba71fe2991297c358786e7505a707428d8a06f25f4cea768c4';
export const REGISTRY_DIRECTORY =
  'data/research/tlc-alignment-experimental-v1-2026-12-14/multi-scenario-v1';
type Entry = {
  id: string;
  file: string;
  sha256: string;
  sourceInputHash: string;
};
export function loadCostRegistry() {
  const bytes = readFileSync(
    resolve(packageRoot(), REGISTRY_DIRECTORY, 'registry.json'),
  );
  if (digest(bytes) !== REGISTRY_SHA)
    throw new Error('Cost admission registry digest mismatch');
  const registry = JSON.parse(bytes.toString('utf8')) as {
    registryVersion: string;
    datasetVersion: string;
    sourceManifestSha256: string;
    profileManifestSha256: string;
    scenarios: Entry[];
    rejected: { id: string; reason: string }[];
  };
  if (
    registry.registryVersion !== 'tlc-admission.v1' ||
    registry.datasetVersion !== 'hybrid-v1' ||
    registry.sourceManifestSha256 !== MANIFEST_SHA256 ||
    registry.profileManifestSha256 !== TLC_MANIFEST
  )
    throw new Error('Cost admission registry version mismatch');
  return registry;
}
export function admittedCostScenario(id: string) {
  const registry = loadCostRegistry();
  const entry = registry.scenarios.find((s) => s.id === id);
  if (!entry || entry.file !== id + '.json')
    throw new Error(
      registry.rejected.find((s) => s.id === id)?.reason ??
        'Scenario not admitted to experimental TLC registry',
    );
  return entry;
}
