import {
  buildTotalCost,
  loadTotalCostProfile,
  TLC_MANIFEST,
  TlcVariant,
} from './research-total-cost';
import { ResearchFiles, jsonHash } from './research-package';

/** One coefficient mapper shared by registry production and live F4 reconciliation. */
export function compileCostCase(files: ResearchFiles, variant: TlcVariant) {
  const profile = loadTotalCostProfile();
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
        throw Error(`Missing applied fee: ${built.missing.join(', ')}`);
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
  return {
    variant,
    input,
    input_sha256: jsonHash(input),
    pair_evidence: pairEvidence,
  };
}
