import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import canonicalize from 'canonicalize';

export const PACKAGE_ID = 'hybrid-scenarios-v1-2026-12-11';
export const MANIFEST_SHA256 =
  'a68c06f1f6bedd22f5ee7fe8d7c889e29c31bfd5b37ff38ed07382b5f45e40a3';
export type SourceShipment = {
  id: string;
  park: string;
  terminal: string;
  n20: number;
  n40: number;
  ready_at: string;
  cutoff_at: string;
  truck_vnd_per_container: number;
  penalty_vnd_per_container: number;
  truck_kgco2e: number;
};
export type SourceTrip = {
  id: string;
  icd: string;
  terminal: string;
  departure_at: string;
  arrival_at: string;
  capacity_teu: number;
  chartered: boolean;
  fixed_vnd: number;
};
export type SourcePair = {
  shipment: string;
  trip: string;
  multimodal_vnd_per_container: number;
  p_bps: number;
  kgco2e: number;
  drayage_h: number;
  terminal_buffer_h: number;
};
export type F5Input = {
  contract_version: string;
  scenario_id: string;
  data_status: string;
  seed: number;
  model: {
    shipments: SourceShipment[];
    trips: SourceTrip[];
    pairs: SourcePair[];
    locks: { shipment: string; option: string }[];
    beta_bps: number;
    emission_cap_kgco2e: number | null;
    max_chartered_trips: number;
  };
  road_costs: {
    shipment: string;
    components: { code: string; amount_vnd: number }[];
  }[];
  multimodal_costs: {
    shipment: string;
    trip: string;
    components: { code: string; amount_vnd: number }[];
  }[];
};
export type ResearchFiles = {
  input: F5Input;
  scenario: {
    scenario_id: string;
    demand_level: 'LOW' | 'MEDIUM' | 'HIGH';
    random_seed: number;
    week_start_utc: string;
    season: 'dry' | 'wet';
    logistics_ready: false;
    verification_status: string;
  };
  prechecks: {
    solver_mode_parameters: { epsilon_kgco2e: number; delta_vnd: number };
    external_checks: Record<string, unknown>;
    icd_loading_checks: unknown[];
  };
};
export type Bindings = {
  shipments: Record<string, string>;
  trips: Record<string, string>;
};
export function researchPrices(input: F5Input) {
  return [
    ...input.model.shipments.map((s) => ({
      code: `${s.id}:ROAD`,
      amount: s.truck_vnd_per_container,
      mode: 'road' as const,
      basis: 'per_container' as const,
      kind: 'linehaul' as const,
    })),
    ...input.model.pairs.map((p) => ({
      code: `${p.shipment}:${p.trip.split('_').at(-1)}:BARGE`,
      amount: p.multimodal_vnd_per_container,
      mode: 'waterway' as const,
      basis: 'per_container' as const,
      kind: 'variable' as const,
    })),
    ...input.model.trips.map((t) => ({
      code: `${t.id}:FIXED`,
      amount: t.fixed_vnd,
      mode: 'waterway' as const,
      basis: 'per_trip' as const,
      kind: 'fixed_trip' as const,
    })),
  ];
}
export const digest = (value: string | Buffer) =>
  createHash('sha256').update(value).digest('hex');
export function jsonHash(value: unknown): string {
  const text = canonicalize(value);
  if (text === undefined) throw new Error('Expected canonical JSON');
  return digest(text);
}
export function packageRoot(): string {
  return process.env.RESEARCH_DATA_ROOT ?? resolve(__dirname, '../../../../');
}
export function loadResearchPackage(root = packageRoot()) {
  const directory = resolve(root, 'data/research', PACKAGE_ID);
  const bytes = readFileSync(resolve(directory, 'manifest.json'));
  if (digest(bytes) !== MANIFEST_SHA256)
    throw new Error('Hybrid manifest hash mismatch');
  const manifest = JSON.parse(bytes.toString()) as {
    outputs: Record<string, string>;
    inputs: Record<string, string>;
  };
  for (const [relative, hash] of Object.entries(manifest.inputs)) {
    if (digest(readFileSync(resolve(root, relative))) !== hash)
      throw new Error(`Hybrid input hash mismatch: ${relative}`);
  }
  const ids = [
    ...new Set(
      Object.keys(manifest.outputs)
        .filter((key) =>
          /^scenarios\/HYB_[A-Z]+_(DRY|WET)_R[1-5]\/f5_input\.json$/.test(key),
        )
        .map((key) => key.split('/')[1]),
    ),
  ].sort();
  if (ids.length !== 30) throw new Error('Incomplete Hybrid registry');
  const read = <T>(relative: string): T => {
    const bytes = readFileSync(resolve(directory, relative));
    if (
      !manifest.outputs[relative] ||
      digest(bytes) !== manifest.outputs[relative]
    )
      throw new Error(`Hybrid output hash mismatch: ${relative}`);
    return JSON.parse(bytes.toString()) as T;
  };
  return {
    ids,
    readScenario(id: string): ResearchFiles {
      if (!ids.includes(id)) throw new Error('Unknown research scenario');
      const files: ResearchFiles = {
        input: read(`scenarios/${id}/f5_input.json`),
        scenario: read(`scenarios/${id}/scenario.json`),
        prechecks: read(`scenarios/${id}/tv1_prechecks.json`),
      };
      if (
        files.input.scenario_id !== id ||
        files.input.data_status !== 'synthetic' ||
        files.scenario.logistics_ready !== false
      )
        throw new Error('Invalid research scope');
      return files;
    },
  };
}

export function selectResearchInput(
  input: F5Input,
  ids: string[],
  betaBps: number,
): F5Input {
  const selected = new Set(ids);
  if (
    !ids.length ||
    ids.length > 120 ||
    selected.size !== ids.length ||
    ids.some((id) => !input.model.shipments.some((row) => row.id === id))
  )
    throw new Error('Unknown or duplicate source shipment');
  const result = structuredClone(input);
  result.model.beta_bps = betaBps;
  result.model.shipments = result.model.shipments.filter((s) =>
    selected.has(s.id),
  );
  result.model.pairs = result.model.pairs.filter((p) =>
    selected.has(p.shipment),
  );
  result.model.locks = result.model.locks.filter((p) =>
    selected.has(p.shipment),
  );
  result.road_costs = result.road_costs.filter((p) => selected.has(p.shipment));
  result.multimodal_costs = result.multimodal_costs.filter((p) =>
    selected.has(p.shipment),
  );
  return result;
}
