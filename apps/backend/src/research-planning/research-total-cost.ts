import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { F4CostItem, F4Request } from '../integrations/f4-wire';
import {
  digest,
  jsonHash,
  packageRoot,
  ResearchFiles,
} from './research-package';

export const TLC_PACKAGE = 'f4-total-logistics-v1-2026-12-14';
export const TLC_MANIFEST =
  '7eda9fd340ee29c935cd844e8516eac8b995866ce5c5fffcb6a8329a13c392f7';
type Source = {
  source_id: string;
  source_url: string;
  accessed_at: string;
  quote: string;
  evidence_file: string;
};
type Fee = {
  price_vnd: string;
  unit: string;
  source_id: string;
  conditions: string;
  includes: string;
  excludes: string;
  effective_at: string;
};
type Profile = {
  profile_id: string;
  boundary: string;
  assumptions: {
    id: string;
    value: string | number;
    status: string;
    reason: string;
  }[];
  fees: Record<string, Fee>;
  fuel_tier: { price_20_vnd: string; price_40_vnd: string };
  barge_tariffs: Record<string, { price_usd: string; source_id: string }>;
  sources: Record<string, Source>;
  source_gaps: string[];
};
export function loadTotalCostProfile(root = packageRoot()): Profile {
  const directory = resolve(root, 'data/research', TLC_PACKAGE);
  const bytes = readFileSync(resolve(directory, 'manifest.json'));
  if (digest(bytes) !== TLC_MANIFEST)
    throw new Error('F4 TLC manifest differs from pinned profile');
  const manifest = JSON.parse(bytes.toString()) as {
    inputs: Record<string, string>;
    outputs: Record<string, string>;
  };
  for (const [path, hash] of Object.entries(manifest.inputs))
    if (digest(readFileSync(resolve(root, path))) !== hash)
      throw new Error(`F4 TLC input changed: ${path}`);
  for (const [path, hash] of Object.entries(manifest.outputs))
    if (digest(readFileSync(resolve(directory, path))) !== hash)
      throw new Error(`F4 TLC output changed: ${path}`);
  return JSON.parse(
    readFileSync(resolve(directory, 'profile.json'), 'utf8'),
  ) as Profile;
}
export type TlcVariant =
  | 'BASE'
  | 'FX_LOW'
  | 'FX_HIGH'
  | 'BUNDLED_LIFTS'
  | 'ROAD_TERMINAL_BUNDLED'
  | 'TOLLS_SEPARATE'
  | 'STORAGE_DOUBLE'
  | 'CAPACITY_STEP'
  | 'CHARTER_LOW'
  | 'CHARTER_HIGH';
export type TlcLine = {
  id: string;
  mode: 'ROAD' | 'MULTIMODAL' | 'COMMON';
  name: string;
  scope: string;
  basis: 'PER_CONTAINER' | 'PER_TRIP';
  unit: string;
  containerFt: 20 | 40 | null;
  quantity: number;
  unitAmountVnd: number | null;
  status: 'SOURCE_BASED' | 'DERIVED' | 'ASSUMED' | 'MISSING';
  inclusion:
    'SEPARATE_ASSUMPTION' | 'INCLUDED_ASSUMPTION' | 'NOT_APPLICABLE_ASSUMPTION';
  includedIn: string | null;
  sourceIds: string[];
  assumptionIds: string[];
  conditions: string;
  wireItemId: string | null;
};

/** Itemized model costs mapped into unchanged f4.1; all decisions stay in TV1. */
export function buildTotalCost(
  files: ResearchFiles,
  shipmentIds: string[],
  tripId: string,
  betaBps: number,
  variant: TlcVariant = 'BASE',
  profile = loadTotalCostProfile(),
) {
  const lots = shipmentIds.map((id) =>
    files.input.model.shipments.find((s) => s.id === id),
  );
  const trip = files.input.model.trips.find((t) => t.id === tripId);
  if (
    !trip ||
    !lots.length ||
    lots.some((s) => !s) ||
    new Set(shipmentIds).size !== lots.length
  )
    throw new Error('Unknown or duplicate TLC selection');
  const selected = lots.filter((s) => s !== undefined);
  if (new Set(selected.map((s) => s.park)).size !== 1)
    throw new Error(
      'f4.1 TLC cohort must share one KCN/tariff lane; heterogeneous lane thresholds require TV1 decision',
    );
  const penalties = new Set(selected.map((s) => s.penalty_vnd_per_container));
  if (penalties.size !== 1)
    throw new Error('f4.1 has one penalty policy per cohort');
  const pairs = selected.map((s) =>
    files.input.model.pairs.find(
      (p) => p.shipment === s.id && p.trip === trip.id,
    ),
  );
  if (pairs.some((p) => !p)) throw new Error('TLC pair missing');
  const probabilityBps = Math.max(...pairs.map((p) => p!.p_bps));
  const n20 = selected.reduce((n, s) => n + s.n20, 0),
    n40 = selected.reduce((n, s) => n + s.n40, 0);
  if (n20 + n40 > 500) throw new Error('f4.1 supports at most 500 containers');
  const assumption = (id: string) =>
    profile.assumptions.find((a) => a.id === `TLC1_${id}`)!;
  const number = (id: string) => Number(assumption(id).value);
  const fx = number(
    variant === 'FX_LOW'
      ? 'FX_LOW'
      : variant === 'FX_HIGH'
        ? 'FX_HIGH'
        : 'FX_VND_USD',
  );
  const storageUnits =
    number('ICD_STORAGE_UNITS') * (variant === 'STORAGE_DOUBLE' ? 2 : 1);
  const hictDays =
    number('HICT_BILLED_DAYS') * (variant === 'STORAGE_DOUBLE' ? 2 : 1);
  const vat = number('ICD_VAT_PERCENT');
  const bundled = variant === 'BUNDLED_LIFTS' && !trip.chartered;
  const roadBundled = variant === 'ROAD_TERMINAL_BUNDLED';
  const lines: TlcLine[] = [],
    items: F4CostItem[] = [];
  const addItem = (
    id: string,
    mode: F4CostItem['scope'],
    code: string,
    size: 20 | 40 | null,
    amount: number | null,
    basis: F4CostItem['basis'] = 'PER_CONTAINER',
    includedIn?: string,
  ) => {
    items.push({
      item_id: id,
      scope: mode,
      cost_code: code,
      applies_to: size === null ? 'ALL' : (String(size) as '20' | '40'),
      basis,
      unit: basis === 'PER_TRIP' ? 'VND/trip' : 'VND/container',
      amount_vnd: amount,
      status: 'synthetic',
      applicability: includedIn ? 'INCLUDED_IN' : 'APPLIES',
      ...(includedIn ? { included_in: includedIn } : {}),
      source_id: `TLC1_MAPPING_SCOPE/${files.input.scenario_id}`,
    });
  };
  const line = (
    id: string,
    mode: TlcLine['mode'],
    name: string,
    size: 20 | 40 | null,
    amount: number | null,
    status: TlcLine['status'],
    sourceIds: string[],
    assumptions: string[],
    wireItemId: string | null,
    includedIn: string | null = null,
    conditions = '',
  ) => {
    lines.push({
      id,
      mode,
      name,
      scope: profile.boundary,
      basis: size === null ? 'PER_TRIP' : 'PER_CONTAINER',
      unit: size === null ? 'VND/chuyến' : 'VND/container',
      containerFt: size,
      quantity:
        !wireItemId && !includedIn
          ? 0
          : size === null
            ? 1
            : size === 20
              ? n20
              : n40,
      unitAmountVnd: amount,
      status,
      inclusion: includedIn
        ? 'INCLUDED_ASSUMPTION'
        : wireItemId
          ? 'SEPARATE_ASSUMPTION'
          : 'NOT_APPLICABLE_ASSUMPTION',
      includedIn,
      sourceIds,
      assumptionIds: assumptions.map((a) => `TLC1_${a}`),
      conditions,
      wireItemId,
    });
  };
  const missing: string[] = [];
  const fee = (id: string) => {
    const row = profile.fees[id];
    if (!row) {
      missing.push(id);
      return null;
    }
    return Number(row.price_vnd);
  };
  const sum = (...values: (number | null)[]) =>
    values.some((v) => v === null)
      ? null
      : values.reduce<number>((n, v) => n + v!, 0);
  const gross = (v: number | null) =>
    v === null ? null : (v * (100 + vat)) / 100;
  for (const size of [20, 40] as const) {
    if ((size === 20 ? n20 : n40) === 0) continue;
    const sameType = selected.filter((s) => (size === 20 ? s.n20 : s.n40));
    const roadCosts = sameType.map(
      (s) =>
        files.input.road_costs
          .find((r) => r.shipment === s.id)!
          .components.find((c) => c.code === 'TTL_LINEHAUL_REFERENCE')
          ?.amount_vnd ?? null,
    );
    const feederCosts = sameType.map(
      (s) =>
        files.input.multimodal_costs
          .find((r) => r.shipment === s.id && r.trip === trip.id)!
          .components.find((c) => c.code === 'FEEDER_DERIVED')?.amount_vnd ??
        null,
    );
    if (new Set(roadCosts).size > 1 || new Set(feederCosts).size > 1)
      throw new Error('One lane/type must have consistent research tariffs');
    const r = `R_BUNDLE_${size}`,
      toll = `R_TOLL_${size}`,
      infraR = `R_INFRA_${size}`;
    const feeder = `M_FEEDER_${size}`,
      lift = `M_ICD_${size}`,
      freight = trip.chartered ? 'M_CHARTER' : `M_SLOT_${size}`,
      discharge = `M_DISCHARGE_${size}`,
      infraM = `M_INFRA_${size}`,
      common = `C_STORAGE_${size}`;
    const roadBase = roadCosts[0],
      feederBase = feederCosts[0];
    const hTruck = fee(`H_TRUCK.${size}.8`),
      hBarge = fee(`H_BARGE.${size}.8`),
      storage = fee(`H_STORAGE_1.${size}.8`);
    const qReceive = gross(fee(`QV_YARD.${size}.UNVERIFIED`)),
      qLoad = gross(fee(`QV_BARGE.${size}.UNVERIFIED`)),
      qStorage = gross(fee(`QV_STORAGE.${size}.UNVERIFIED`));
    const fuel = gross(
      Number(
        size === 20
          ? profile.fuel_tier.price_20_vnd
          : profile.fuel_tier.price_40_vnd,
      ),
    );
    const infra = fee(`HP_BASE.${size}.UNVERIFIED`);
    const hId = (name: string) =>
      profile.fees[`${name}.${size}.8`]?.source_id ?? 'MISSING';
    const qId = (name: string) =>
      profile.fees[`${name}.${size}.UNVERIFIED`]?.source_id ?? 'MISSING';
    const tariff = profile.barge_tariffs[`MSC_EXPORT_AUG_${size}`];
    const slot = tariff ? Number(tariff.price_usd) * fx : null;
    if (slot === null) missing.push(`MSC_EXPORT_AUG_${size}`);
    addItem(
      r,
      'ROAD',
      'truck_kcn_port',
      size,
      sum(roadBase, roadBundled ? 0 : hTruck, roadBundled ? 0 : fuel),
    );
    addItem(
      toll,
      'ROAD',
      'expressway_fee',
      size,
      variant === 'TOLLS_SEPARATE'
        ? number('TOLL_STRESS_VND_PER_CONTAINER')
        : null,
      'PER_CONTAINER',
      variant === 'TOLLS_SEPARATE' ? undefined : r,
    );
    addItem(infraR, 'ROAD', 'port_infra_fee', size, infra);
    addItem(feeder, 'MULTIMODAL', 'truck_kcn_icd', size, feederBase);
    addItem(
      lift,
      'MULTIMODAL',
      'lift_icd',
      size,
      sum(
        qReceive,
        bundled ? 0 : qLoad,
        qStorage === null ? null : qStorage * storageUnits,
      ),
    );
    if (!trip.chartered)
      addItem(freight, 'MULTIMODAL', 'barge_freight', size, slot);
    if (bundled)
      addItem(
        discharge,
        'MULTIMODAL',
        'barge_discharge_port',
        size,
        null,
        'PER_CONTAINER',
        freight,
      );
    else addItem(discharge, 'MULTIMODAL', 'barge_discharge_port', size, hBarge);
    addItem(infraM, 'MULTIMODAL', 'port_infra_fee', size, infra);
    addItem(
      common,
      'COMMON',
      'terminal_handling',
      size,
      storage === null ? null : storage * hictDays,
    );
    const roadSource = `SRC_TTL_${selected[0].park}_${size}.price_vnd`;
    line(
      `ROAD_LINEHAUL_${size}`,
      'ROAD',
      'Cước KCN → TC-HICT (proxy TTL)',
      size,
      roadBase,
      'SOURCE_BASED',
      [roadSource],
      ['ROAD_SCOPE', 'TIME_SCOPE'],
      r,
    );
    line(
      `ROAD_TOLL_${size}`,
      'ROAD',
      'Phí cao tốc/cầu đường',
      size,
      variant === 'TOLLS_SEPARATE'
        ? number('TOLL_STRESS_VND_PER_CONTAINER')
        : null,
      variant === 'TOLLS_SEPARATE' ? 'ASSUMED' : 'MISSING',
      [],
      [
        variant === 'TOLLS_SEPARATE'
          ? 'TOLL_STRESS_VND_PER_CONTAINER'
          : 'ROAD_SCOPE',
      ],
      variant === 'TOLLS_SEPARATE' ? toll : null,
      variant === 'TOLLS_SEPARATE' ? null : `ROAD_LINEHAUL_${size}`,
      'Giá riêng MISSING; baseline giả định đã nằm trong cước, không gán giá bằng 0.',
    );
    line(
      `ROAD_HICT_RECEIPT_${size}`,
      'ROAD',
      'HICT nhận container từ xe tải',
      size,
      hTruck,
      'SOURCE_BASED',
      [hId('H_TRUCK')],
      ['SEPARATE_EVENTS', 'HICT_VAT_COLUMN'],
      roadBundled ? null : r,
      roadBundled ? `ROAD_LINEHAUL_${size}` : null,
    );
    line(
      `ROAD_HICT_FUEL_${size}`,
      'ROAD',
      'Phụ phí nhiên liệu nhận xe, tier HF2',
      size,
      fuel,
      'DERIVED',
      [`HP1_HF2_${size}`],
      ['ICD_VAT_PERCENT', 'TIME_SCOPE'],
      roadBundled ? null : r,
      roadBundled ? `ROAD_LINEHAUL_${size}` : null,
    );
    line(
      `ROAD_INFRA_${size}`,
      'ROAD',
      'Phí hạ tầng công cộng (tham chiếu lịch sử)',
      size,
      infra,
      'SOURCE_BASED',
      [qId('HP_BASE')],
      ['INFRA_SCOPE'],
      infraR,
    );
    line(
      `MM_FEEDER_${size}`,
      'MULTIMODAL',
      'Cước KCN → ICD (Hybrid suy dẫn)',
      size,
      feederBase,
      'DERIVED',
      [`TLC1_HYBRID_FEEDER_VND.${selected[0].park}.${size}`],
      ['ROAD_SCOPE'],
      feeder,
    );
    line(
      `MM_ICD_RECEIPT_${size}`,
      'MULTIMODAL',
      'ICD nhận container từ xe tải',
      size,
      qReceive,
      'DERIVED',
      [qId('QV_YARD')],
      ['SEPARATE_EVENTS', 'ICD_VAT_PERCENT'],
      lift,
    );
    line(
      `MM_ICD_LOAD_${size}`,
      'MULTIMODAL',
      'ICD xếp container lên sà lan',
      size,
      qLoad,
      'DERIVED',
      [qId('QV_BARGE')],
      ['SEPARATE_EVENTS', 'ICD_VAT_PERCENT'],
      bundled ? null : lift,
      bundled ? `MM_SLOT_${size}` : null,
    );
    line(
      `MM_ICD_STORAGE_${size}`,
      'MULTIMODAL',
      `Lưu bãi ICD: ${storageUnits} đơn vị thanh toán giả định`,
      size,
      qStorage === null ? null : qStorage * storageUnits,
      'ASSUMED',
      [qId('QV_STORAGE')],
      ['ICD_STORAGE_UNITS', 'STORAGE_SCOPE', 'ICD_VAT_PERCENT'],
      lift,
      null,
      'Không gọi là giá/ngày: nguồn chưa rõ mẫu số thời gian.',
    );
    line(
      `MM_SLOT_${size}`,
      'MULTIMODAL',
      'Mua chỗ sà lan định kỳ (đã gồm thuế theo nguồn MSC)',
      size,
      trip.chartered ? null : slot,
      trip.chartered ? 'MISSING' : 'DERIVED',
      tariff ? [tariff.source_id] : [],
      ['FX_VND_USD', 'TIME_SCOPE', 'CHARTER_SCOPE'],
      trip.chartered ? null : freight,
      trip.chartered ? 'CHARTER_FIXED' : null,
      trip.chartered
        ? 'Không cộng giá slot cùng phí thuê chuyến.'
        : 'Không cộng VAT lần hai vào giá MSC.',
    );
    line(
      `MM_HICT_DISCHARGE_${size}`,
      'MULTIMODAL',
      'HICT dỡ sà lan → bãi',
      size,
      hBarge,
      'SOURCE_BASED',
      [hId('H_BARGE')],
      ['SEPARATE_EVENTS', 'HICT_VAT_COLUMN'],
      bundled ? null : discharge,
      bundled ? `MM_SLOT_${size}` : null,
    );
    line(
      `MM_INFRA_${size}`,
      'MULTIMODAL',
      'Phí hạ tầng công cộng (không tự giảm 50%)',
      size,
      infra,
      'SOURCE_BASED',
      [qId('HP_BASE')],
      ['INFRA_SCOPE'],
      infraM,
    );
    line(
      `COMMON_HICT_STORAGE_${size}`,
      'COMMON',
      `HICT lưu bãi ${hictDays} ngày tính phí tier 1`,
      size,
      storage === null ? null : storage * hictDays,
      'ASSUMED',
      [hId('H_STORAGE_1')],
      ['HICT_BILLED_DAYS', 'STORAGE_SCOPE'],
      common,
    );
    for (const [event, title, code] of [
      ['WEIGH', 'Cân bổ sung tại HICT', 'H_WEIGH_CUSTOMER'],
      [
        'TRANSFER',
        'Đảo chuyển nội bộ HICT (đã gồm nâng/xe/hạ của cùng sự kiện)',
        'H_TRANSFER',
      ],
    ]) {
      const candidate = profile.fees[`${code}.${size}.8`];
      line(
        `EXTRA_${event}_${size}`,
        'COMMON',
        title,
        size,
        candidate ? Number(candidate.price_vnd) : null,
        candidate ? 'SOURCE_BASED' : 'MISSING',
        candidate ? [candidate.source_id] : [],
        ['EXTRA_EVENTS_COUNT', 'EVENT_SCOPE'],
        null,
        null,
        'Số sự kiện giả định bằng 0; nếu có phát sinh phải lập lại hồ sơ và kiểm tra trùng phí.',
      );
    }
    line(
      `EXTRA_INSPECTION_${size}`,
      'COMMON',
      'Kiểm hóa/dịch vụ phát sinh chưa có báo giá',
      size,
      null,
      'MISSING',
      [],
      ['EXTRA_EVENTS_COUNT', 'EVENT_SCOPE'],
      null,
      null,
      'Không phát sinh theo hồ sơ sealed dry FCL giả định, không phải giá dịch vụ bằng 0.',
    );
    line(
      `ROAD_WAIT_${size}`,
      'ROAD',
      'Chờ xe/lưu xe thông thường',
      size,
      null,
      'MISSING',
      [],
      ['ROAD_SCOPE'],
      null,
      `ROAD_LINEHAUL_${size}`,
      'Giả định cước đã bao gồm chờ thông thường; chưa có đơn giá chờ vượt mức.',
    );
    line(
      `MM_WAIT_${size}`,
      'MULTIMODAL',
      'Chờ xe trung chuyển ICD thông thường',
      size,
      null,
      'MISSING',
      [],
      ['ROAD_SCOPE'],
      null,
      `MM_FEEDER_${size}`,
      'Giả định gói feeder đã bao gồm chờ thông thường; nếu vượt mức phải bổ sung phí.',
    );
  }
  if (trip.chartered) {
    const slot20 =
      Number(profile.barge_tariffs.MSC_EXPORT_AUG_20.price_usd) * fx;
    const fixed =
      variant === 'CHARTER_LOW'
        ? number('CHARTER_LOW_SLOT_EQUIVALENTS') * slot20
        : variant === 'CHARTER_HIGH'
          ? number('CHARTER_HIGH_SLOT_EQUIVALENTS') * slot20
          : (trip.fixed_vnd * fx) / number('FX_VND_USD');
    addItem(
      'M_CHARTER',
      'MULTIMODAL',
      'barge_freight',
      null,
      fixed,
      'PER_TRIP',
    );
    line(
      'CHARTER_FIXED',
      'MULTIMODAL',
      'Thuê nguyên chuyến cho toàn tập lô',
      null,
      fixed,
      'ASSUMED',
      ['TLC1_HYBRID_CHARTER_FIXED_VND_PER_TRIP'],
      ['CHARTER_SCOPE'],
      'M_CHARTER',
    );
  }
  const probability = (bps: number) => (bps / 10000).toFixed(4);
  const request: F4Request = {
    contract_version: 'f4.1',
    request_id: randomUUID(),
    lot_id: `TLC_${jsonHash({ shipmentIds: [...shipmentIds].sort(), tripId }).slice(0, 24)}`,
    containers: { '20FT': n20, '40FT': n40 },
    cost_items: items,
    barge_capacity_teu: trip.capacity_teu,
    capacity_status: 'synthetic',
    risk: {
      miss_probability: probability(probabilityBps),
      penalty_vnd_per_container: selected[0].penalty_vnd_per_container,
      risk_beta: probability(betaBps),
      status: 'synthetic',
    },
    allow_synthetic: true,
  };
  // An economic sensitivity probe, not a change to the selected DB demand or
  // a claim that another physical sailing is available.
  if (variant === 'CAPACITY_STEP') {
    if (n20 && n40)
      throw new Error('Capacity-step probe requires a single container type');
    request.containers = n20
      ? { '20FT': trip.capacity_teu + 1, '40FT': 0 }
      : { '20FT': 0, '40FT': Math.floor(trip.capacity_teu / 2) + 1 };
  }
  const missingWire = items
    .filter((i) => i.applicability === 'APPLIES' && i.amount_vnd === null)
    .map((i) => i.item_id);
  return {
    request,
    lines,
    missing: [...missing, ...missingWire],
    variant,
    profile,
    trip,
    selected,
    risk: {
      probabilityBps,
      penaltyVndPerContainer: selected[0].penalty_vnd_per_container,
      source:
        'Hybrid pair Monte Carlo p_bps; maximum over selected lots; not a new simulation',
    },
  };
}
