// Deterministic research overlay compiler. Run from repository root; never writes original Hybrid.
import { writeFileSync } from 'node:fs';
import {
  buildTotalCost,
  loadTotalCostProfile,
  TLC_MANIFEST,
} from '../src/research-planning/research-total-cost';
import {
  loadResearchPackage,
  jsonHash,
} from '../src/research-planning/research-package';

const files = loadResearchPackage().readScenario('HYB_MEDIUM_WET_R3');
const profile = loadTotalCostProfile();
const variants = [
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
const cases = [];
for (const variant of variants) {
  const input = structuredClone(files.input) as typeof files.input & {
    trip_costs: {
      trip: string;
      basis: string;
      components: { code: string; amount_vnd: number }[];
    }[];
    generation_method: string;
  };
  const pairEvidence = [];
  for (const s of input.model.shipments) {
    for (const t of input.model.trips) {
      const built = buildTotalCost(
        files,
        [s.id],
        t.id,
        input.model.beta_bps,
        variant,
        profile,
      );
      if (built.missing.length)
        throw Error(`Missing applied fee: ${built.missing}`);
      const applied = (mode: string) =>
        built.lines
          .filter(
            (r) =>
              (r.mode === mode || r.mode === 'COMMON') &&
              r.wireItemId &&
              r.basis !== 'PER_TRIP',
          )
          .map((r) => ({ code: r.id, amount_vnd: r.unitAmountVnd! }));
      const road = applied('ROAD'),
        multi = applied('MULTIMODAL');
      if (t.id === input.model.trips[0].id) {
        s.truck_vnd_per_container = road.reduce((n, r) => n + r.amount_vnd, 0);
        input.road_costs.find((r) => r.shipment === s.id)!.components = road;
      }
      const p = input.model.pairs.find(
        (r) => r.shipment === s.id && r.trip === t.id,
      )!;
      p.multimodal_vnd_per_container = multi.reduce(
        (n, r) => n + r.amount_vnd,
        0,
      );
      input.multimodal_costs.find(
        (r) => r.shipment === s.id && r.trip === t.id,
      )!.components = multi;
      if (s.id === input.model.shipments[0].id && t.chartered) {
        t.fixed_vnd = built.request.cost_items
          .filter(
            (r) => r.basis === 'PER_TRIP' && r.applicability === 'APPLIES',
          )
          .reduce((n, r) => n + r.amount_vnd!, 0);
        input.trip_costs.find((r) => r.trip === t.id)!.components = [
          { code: 'TLC_CHARTER_PROXY', amount_vnd: t.fixed_vnd },
        ];
      }
      pairEvidence.push({ shipment: s.id, trip: t.id, lines: built.lines });
    }
  }
  input.generation_method += `; COST ALIGNMENT EXPERIMENT ONLY: F4 TLC ${variant}, profile ${TLC_MANIFEST}; EXPERIMENTAL_RESEARCH_ONLY_NOT_OFFICIAL`;
  cases.push({
    variant,
    input,
    input_sha256: jsonHash(input),
    pair_evidence: pairEvidence,
  });
}
const output = {
  status: 'EXPERIMENTAL_RESEARCH_ONLY',
  source_sha256: jsonHash(files.input),
  overlay_manifest_sha256: TLC_MANIFEST,
  cases,
};
const bytes = JSON.stringify(output);
writeFileSync(
  'data/research/tlc-alignment-experimental-v1-2026-12-14/inputs.json',
  bytes,
);
console.log(
  'Compiled experimental cost overlay; update/review byte hash pins only with model approval.',
);
