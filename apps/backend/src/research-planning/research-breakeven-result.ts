import { F4Response } from '../integrations/f4-wire';

/** Presentation only: all economic decisions and thresholds come from TV1. */
export function researchBreakevenAssessment(
  result: F4Response,
  blockers: string[],
  capacityTeu: number,
  containers40ft: number,
  containers20ft: number,
) {
  const incomplete =
    blockers.length > 0 || result.status === 'INSUFFICIENT_DATA';
  const supported = !incomplete && result.status === 'OK';
  const min = supported ? result.breakeven_min_containers : null;
  const teuPerBox = containers40ft > 0 ? 2 : 1;
  const withinSelectedTrip =
    min === null ? null : min * teuPerBox <= capacityTeu;
  const delta = incomplete ? null : result.delta_vnd;
  const road = incomplete ? null : result.road_cost_vnd;
  const percentage =
    delta !== null && road !== null && road > 0n
      ? `${delta < 0n ? '-' : ''}${((delta < 0n ? -delta : delta) * 10000n) / road / 100n}.${String((((delta < 0n ? -delta : delta) * 10000n) / road) % 100n).padStart(2, '0')}`
      : null;
  return {
    status: incomplete ? 'INSUFFICIENT_DATA' : result.status,
    recommendation: incomplete ? null : result.recommendation,
    roadCostVnd: road?.toString() ?? null,
    multimodalCostVnd: incomplete
      ? null
      : (result.multimodal_cost_vnd?.toString() ?? null),
    deltaVnd: delta?.toString() ?? null,
    savingsPercent: percentage,
    breakevenMinContainers: min,
    breakevenContinuous: supported
      ? result.breakeven_containers_continuous
      : null,
    thresholdWithinSelectedTrip: withinSelectedTrip,
    thresholdUnit:
      containers20ft > 0 && containers40ft > 0
        ? 'MIXED_NO_SCALAR'
        : containers40ft > 0
          ? 'CONTAINER_40FT'
          : 'CONTAINER_20FT',
    capacityTeu,
    missingInputs: [...result.missing_inputs, ...blockers],
    notes: [
      ...result.notes,
      'Chênh lệch = xe tải − đa phương thức; % lấy chi phí xe tải làm gốc, hiển thị cắt đến 2 chữ số.',
      'n* là tham chiếu liên tục; n_min do lõi f4.1 tính với số chuyến theo sức chứa. Kết quả không điều chỉnh F5.',
      ...(withinSelectedTrip === false
        ? [
            'Ngưỡng vượt sức chứa chuyến đã chọn; không phải lượng có thể đặt trên chuyến này.',
          ]
        : []),
      'Ngưỡng chỉ có ý nghĩa với đơn giá, loại container và giả định rủi ro đã giữ cố định; cần kiểm tra lại lịch và gross khi đổi nhu cầu.',
    ],
  };
}
