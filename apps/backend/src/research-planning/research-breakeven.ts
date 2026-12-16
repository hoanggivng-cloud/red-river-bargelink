import { randomUUID } from 'node:crypto';
import { F4CostItem, F4Request } from '../integrations/f4-wire';
import { addF5V2ExactVndAmounts } from '../integrations/f5-v2-optimizer.client';
import { parseExactVnd } from '../plans/planning-primitives';
import { ResearchFiles } from './research-package';
import { researchTripEligibility } from './research-breakeven-eligibility';

export function buildResearchBreakeven(
  files: ResearchFiles,
  shipmentId: string,
  tripId: string,
  betaBps: number,
) {
  const s = files.input.model.shipments.find((s) => s.id === shipmentId);
  const t = files.input.model.trips.find((t) => t.id === tripId);
  const p = files.input.model.pairs.find(
    (p) => p.shipment === shipmentId && p.trip === tripId,
  );
  if (!s || !t || !p) throw new Error('Unknown lot/trip research pair');
  const road = files.input.road_costs.find(
    (row) => row.shipment === s.id,
  )!.components;
  const barge = files.input.multimodal_costs.find(
    (row) => row.shipment === s.id && row.trip === t.id,
  )!.components;
  const sourceValue = (rows: typeof road, code: string) =>
    rows.find((c) => c.code === code)?.amount_vnd ?? null;
  const item = (
    id: string,
    scope: F4CostItem['scope'],
    code: string,
    amount: number | null,
    basis: F4CostItem['basis'] = 'PER_CONTAINER',
  ): F4CostItem => ({
    item_id: id,
    cost_code: code,
    scope,
    applies_to: 'ALL',
    basis,
    unit: basis === 'PER_TRIP' ? 'VND/trip' : 'VND/container',
    amount_vnd: amount,
    status: 'synthetic',
    applicability: 'APPLIES',
    source_id: `${files.input.scenario_id}/${s.id}/${t.id}`,
  });
  const costItems = [
    item(
      'R_LINEHAUL',
      'ROAD',
      'truck_kcn_port',
      sourceValue(road, 'TTL_LINEHAUL_REFERENCE'),
    ),
    item('R_TOLL_UNKNOWN', 'ROAD', 'expressway_fee', null),
    item('R_INFRA_UNKNOWN', 'ROAD', 'port_infra_fee', null),
    item(
      'M_FEEDER',
      'MULTIMODAL',
      'truck_kcn_icd',
      sourceValue(barge, 'FEEDER_DERIVED'),
    ),
    item(
      'M_LIFT_UNKNOWN',
      'MULTIMODAL',
      'lift_icd',
      sourceValue(barge, 'ICD_BARGE_LIFT_QV'),
    ),
    item(
      'M_FREIGHT',
      'MULTIMODAL',
      'barge_freight',
      // Shared charter attribution is not represented by f4.1. Never charge
      // the whole vessel to this lot or silently treat its share as zero.
      t.chartered ? null : sourceValue(barge, 'MSC_BARGE_SLOT'),
      t.chartered ? 'PER_TRIP' : 'PER_CONTAINER',
    ),
    item(
      'M_DISCHARGE_UNKNOWN',
      'MULTIMODAL',
      'barge_discharge_port',
      sourceValue(barge, 'HICT_BARGE_LIFT'),
    ),
    item('M_INFRA_UNKNOWN', 'MULTIMODAL', 'port_infra_fee', null),
  ];
  const probability = (bps: number) =>
    `${Math.floor(bps / 10000)}.${String(bps % 10000).padStart(4, '0')}`;
  const request: F4Request = {
    contract_version: 'f4.1',
    request_id: randomUUID(),
    lot_id: s.id,
    containers: { '20FT': s.n20, '40FT': s.n40 },
    cost_items: costItems,
    barge_capacity_teu: t.capacity_teu,
    capacity_status: 'synthetic',
    risk: {
      miss_probability: probability(p.p_bps),
      penalty_vnd_per_container: s.penalty_vnd_per_container,
      risk_beta: probability(betaBps),
      status: 'synthetic',
    },
    allow_synthetic: true,
  };
  const count = BigInt(s.n20 + s.n40);
  const risk = parseExactVnd(
    `${count * BigInt(s.penalty_vnd_per_container) * BigInt(p.p_bps)}/10000`,
  );
  const riskCost =
    risk.denominator === 1n
      ? String(risk.numerator)
      : `${risk.numerator}/${risk.denominator}`;
  const roadCost = String(count * BigInt(s.truck_vnd_per_container));
  const variableCost = String(count * BigInt(p.multimodal_vnd_per_container));
  const fixedCost = String(t.fixed_vnd);
  const modelCost = t.chartered
    ? null
    : addF5V2ExactVndAmounts(variableCost, riskCost);
  const eligibility = researchTripEligibility(
    files,
    shipmentId,
    tripId,
    betaBps,
  );
  const blockers = [
    'FEE_BOUNDARIES_UNVERIFIED: H13/H14 chưa xác nhận cước bao gồm VAT, cao tốc, hạ tầng và nâng hạ nào.',
    'TERMINAL_MAPPING_UNRESOLVED: Phí nhận xe/phụ phí nhiên liệu HICT và phí nhận xe ICD chưa có ánh xạ phạm vi f4.1 đã xác nhận; không bỏ qua hoặc cộng trùng.',
    ...(t.chartered
      ? [
          'CHARTER_ALLOCATION_UNDEFINED: Chưa có quy tắc chia phí thuê chuyến giữa các lô; f4.1 chỉ có phí nguyên chuyến, không có phân bổ chia sẻ.',
        ]
      : []),
  ];
  return {
    request,
    eligibility,
    blockers,
    serviceType: t.chartered ? 'FULL_CHARTER' : 'SCHEDULED_SLOT',
    comparison: {
      scope: 'PINNED_RESEARCH_MODEL_ONLY',
      roadCostVnd: roadCost,
      multimodalVariableCostVnd: variableCost,
      fixedTripCostVnd: fixedCost,
      allocatedFixedCostVnd: t.chartered ? null : '0',
      riskCostVnd: riskCost,
      multimodalCostVnd: modelCost,
      ...eligibility.checks,
      missProbability: probability(p.p_bps),
    },
    components: { road, multimodal: barge },
    limitations: [
      'H13: Chiều vận chuyển, VAT, phí cao tốc và phí cảng trong cước TTL chưa xác minh.',
      'H14: Giá slot MSC chưa xác minh bao gồm phí nâng hạ ICD/HICT; không tự coi phí thiếu bằng 0.',
      'Các khoản nhận xe, phụ phí nhiên liệu và ranh giới phí cần mapping F4; bảng hệ số mô hình không phải báo giá đầy đủ.',
      'Phí thuê nguyên chuyến chỉ là tổng phí tham chiếu; chưa phân bổ cho lô và không cộng vào tổng chi phí lô.',
      'Điểm hòa vốn giữ nguyên loại container, đơn giá và xác suất của lô; thay số lượng không đồng nghĩa đã kiểm chứng lịch/gross cho lượng mới.',
      'Lịch chuyến giả định và trạng thái tuyến chưa được duyệt vận hành.',
    ],
  };
}
