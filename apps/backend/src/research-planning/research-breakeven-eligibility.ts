import { ResearchFiles } from './research-package';

/** F4 checks one lot, not the all-lots MILP admission or a booking guarantee. */
export function researchTripEligibility(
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
  if (!s || !t) throw new Error('Unknown research lot/trip');
  const external = files.prechecks.external_checks as {
    shipment_gross?: Record<string, { kg_per_lot?: number }>;
    trip_weight_budgets?: Record<
      string,
      { available_container_gross_kg?: number }
    >;
    road_times?: Record<string, { planned_elapsed_h?: number }>;
  };
  const rows = files.prechecks.icd_loading_checks as {
    shipment: string;
    trip: string;
    status?: string;
    basis?: string;
    accept_complete_utc?: string;
    icd_cutoff_utc?: string;
    earliest_loading_complete_utc?: string;
    departure_utc?: string;
  }[];
  const loading = rows.find((r) => r.shipment === s.id && r.trip === t.id);
  const gross = external.shipment_gross?.[s.id]?.kg_per_lot;
  const budget =
    external.trip_weight_budgets?.[t.id]?.available_container_gross_kg;
  const roadHours = external.road_times?.[s.id]?.planned_elapsed_h;
  const time = (v: string | undefined) => Date.parse(v ?? '');
  const checks = {
    route: Boolean(p && s.terminal === t.terminal && t.icd === 'ICD001'),
    readyForTrip: Boolean(
      p && time(s.ready_at) + p.drayage_h * 3600000 <= time(t.departure_at),
    ),
    meetsCutoff: Boolean(
      p &&
      time(t.arrival_at) + p.terminal_buffer_h * 3600000 <= time(s.cutoff_at),
    ),
    withinBeta: Boolean(p && p.p_bps <= betaBps),
    fitsOneTrip:
      s.n20 + 2 * s.n40 <= t.capacity_teu &&
      s.n40 <= Math.floor(t.capacity_teu / 2),
    grossBudget:
      typeof gross === 'number' &&
      typeof budget === 'number' &&
      gross <= budget,
    roadDeadline:
      typeof roadHours === 'number' &&
      time(s.ready_at) + roadHours * 3600000 <= time(s.cutoff_at),
    icdWindow: Boolean(
      loading?.status === 'PASS' &&
      loading.basis &&
      time(s.ready_at) <= time(loading.accept_complete_utc) &&
      time(loading.accept_complete_utc) <= time(loading.icd_cutoff_utc) &&
      time(loading.accept_complete_utc) <=
        time(loading.earliest_loading_complete_utc) &&
      time(loading.earliest_loading_complete_utc) <= time(t.departure_at) &&
      time(loading.departure_utc) === time(t.departure_at),
    ),
  };
  const labels: Record<keyof typeof checks, string> = {
    route: 'Không có cặp tuyến phù hợp trong kịch bản.',
    readyForTrip: 'Không kịp đưa lô đến chuyến.',
    meetsCutoff: 'Không đáp ứng cut-off tại cảng.',
    withinBeta: 'Xác suất lỡ tàu vượt β.',
    fitsOneTrip: 'Lô vượt sức chở TEU/40ft của chuyến đã chọn.',
    grossBudget: 'Thiếu hoặc vượt ngân sách trọng lượng nghiên cứu của chuyến.',
    roadDeadline: 'Thiếu hoặc không đạt kiểm tra thời hạn đường bộ.',
    icdWindow: 'Thiếu hoặc không đạt cửa sổ nhận/xếp hàng tại ICD.',
  };
  const reasons = (Object.keys(checks) as (keyof typeof checks)[])
    .filter((k) => !checks[k])
    .map((k) => labels[k]);
  return {
    selectable: reasons.length === 0,
    checks,
    reasons,
    scope: 'ASSUMED_RESEARCH_SINGLE_LOT_ONLY',
    unverifiedConditions: [
      'Lịch, cửa sổ ICD và ngân sách gross là giả định/suy dẫn nghiên cứu, không phải xác nhận đặt chỗ.',
      'Chưa kiểm chứng chỗ còn trống, quyền tiếp cận tuyến/cổng và lịch tàu vận hành.',
      'Kiểm tra một lô không thay thế admission toàn kịch bản hoặc phân bổ F5.',
    ],
  };
}
