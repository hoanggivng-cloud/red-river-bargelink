import type {
  BreakevenResponse,
  ContainerProfile,
  FixtureContainerScope,
  MockBreakevenScenarioKey,
} from '../types/breakeven'

/**
 * UI-only static mock fixtures modeling proposed D3/D9/D11 F4 response shapes.
 * IMPORTANT:
 * - Static demonstration data ONLY: NOT computed by TypeScript, NOT calculated from
 *   selected shipments/tariffs, and NOT doubling 20ft rates to approximate 40ft.
 * - Keeps breakeven_point separate from breakeven_p_star (pending TV1 sign-off on D9).
 */
export const MOCK_BREAKEVEN_SCENARIOS: ReadonlyArray<{
  key: MockBreakevenScenarioKey
  label: string
  fixtureScope: FixtureContainerScope
  description: string
}> = [
  {
    key: 'OK',
    label: 'OK — Tìm thấy điểm hòa vốn (mẫu cố định 20 ft, chuỗi D9)',
    fixtureScope: '20ft',
    description:
      'Fixture tĩnh cho 1 container 20 ft với chuỗi phân số "50/3" (D9). Không áp dụng cho lô 40 ft hoặc lô hỗn hợp.',
  },
  {
    key: 'NO_BREAKEVEN',
    label: 'NO_BREAKEVEN — Không có điểm hòa vốn (mẫu cố định 40 ft)',
    fixtureScope: '40ft',
    description:
      'Fixture tĩnh cho 1 container 40 ft khi phương án đa phương thức không hòa vốn so với xe tải thẳng.',
  },
  {
    key: 'INSUFFICIENT_DATA',
    label: 'INSUFFICIENT_DATA — Thiếu dữ liệu có nguồn (mọi cỡ cont)',
    fixtureScope: 'all',
    description:
      'Minh họa trạng thái thiếu cước có nguồn, nâng hạ hoặc tiền phạt lỡ tàu π (D14), giữ null.',
  },
  {
    key: 'BARGE_RISK_INFEASIBLE',
    label: 'BARGE_RISK_INFEASIBLE — Vượt ngưỡng rủi ro β (mọi cỡ cont)',
    fixtureScope: 'all',
    description:
      'Minh họa xác suất lỡ tàu của phương án sà lan vượt ngưỡng β nên không khả thi.',
  },
  {
    key: 'BARGE_CAPACITY_INFEASIBLE',
    label: 'BARGE_CAPACITY_INFEASIBLE — Vượt sức chở sà lan (mọi cỡ cont)',
    fixtureScope: 'all',
    description:
      'Minh họa tổng TEU lô hàng vượt sức chở khả dụng của chuyến sà lan.',
  },
  {
    key: 'HTTP_502_UNAVAILABLE',
    label: 'HTTP 502 — OPTIMIZER_UNAVAILABLE',
    fixtureScope: 'all',
    description: 'Mô phỏng lỗi NestJS khi Python Optimizer không phản hồi (D3).',
  },
  {
    key: 'HTTP_504_TIMEOUT',
    label: 'HTTP 504 — OPTIMIZER_TIMEOUT',
    fixtureScope: 'all',
    description: 'Mô phỏng quá thời gian chờ tính hòa vốn (D3/D13).',
  },
]

export const MOCK_BREAKEVEN_RESPONSES: Record<
  Exclude<
    MockBreakevenScenarioKey,
    'HTTP_502_UNAVAILABLE' | 'HTTP_504_TIMEOUT'
  >,
  BreakevenResponse
> = {
  OK: {
    contract_version: 'f4-proposed.d1-d11',
    data_status: 'synthetic',
    status: 'OK',
    fixture_container_scope: '20ft',
    fixture_container_label: 'Mẫu cố định cho 1 container 20 ft tham chiếu',
    cost_scope_label:
      'Phạm vi mẫu (D2/D11): chi phí tham chiếu trên 1 container 20 ft (gồm cước chính và nâng hạ; Frontend không tự cộng hoặc nhân theo số lượng lô hàng)',
    road_total_vnd: '5850000',
    multimodal_total_vnd: '4640800',
    breakeven_point: '50/3',
    breakeven_p_star: null,
    p_star_confirmed: false,
    interpretation:
      'Dữ liệu mẫu UI cố định cho 1 container 20 ft theo đề xuất D3/D9 (không tính toán từ biểu phí vừa chọn). Giá trị phân số "50/3" được giữ nguyên dạng chuỗi, chưa gán đơn vị hoặc đánh đồng với p* khi chờ TV1 xác nhận.',
    breakdown: [
      {
        item_id: 'MOCK_ROAD_DIRECT_20FT',
        label: 'Cước xe tải thẳng KCN → Cảng (20 ft)',
        applies_to: 'ROAD',
        basis: 'per_container',
        amount_vnd: '4500000',
        status: 'SYNTHETIC',
        container_type: '20ft',
        source_id: 'MOCK_SRC_ROAD_01',
      },
      {
        item_id: 'MOCK_PORT_LIFT_20FT',
        label: 'Phí nâng hạ bãi – xe tại cảng (20 ft)',
        applies_to: 'ROAD',
        basis: 'per_container',
        amount_vnd: '1350000',
        status: 'SYNTHETIC',
        container_type: '20ft',
        source_id: 'MOCK_SRC_HICT_01',
      },
      {
        item_id: 'MOCK_FEEDER_20FT',
        label: 'Đầu kéo chặng đầu KCN → ICD Quế Võ (20 ft)',
        applies_to: 'MULTIMODAL',
        basis: 'per_container',
        amount_vnd: '2000000',
        status: 'SYNTHETIC',
        container_type: '20ft',
        source_id: 'MOCK_SRC_FEEDER_01',
      },
      {
        item_id: 'MOCK_ICD_HANDLING_20FT',
        label: 'Nâng hạ bãi – xe tại ICD Quế Võ (20 ft)',
        applies_to: 'MULTIMODAL',
        basis: 'per_container',
        amount_vnd: '820800',
        status: 'SYNTHETIC',
        container_type: '20ft',
        source_id: 'MOCK_SRC_ICD_01',
      },
      {
        item_id: 'MOCK_BARGE_SLOT_20FT',
        label: 'Cước slot sà lan ICD Quế Võ → Cảng (20 ft)',
        applies_to: 'MULTIMODAL',
        basis: 'per_container',
        amount_vnd: '1820000',
        status: 'SYNTHETIC',
        container_type: '20ft',
        source_id: 'MOCK_SRC_BARGE_01',
      },
    ],
    missing_items: [],
  },
  NO_BREAKEVEN: {
    contract_version: 'f4-proposed.d1-d11',
    data_status: 'synthetic',
    status: 'NO_BREAKEVEN',
    fixture_container_scope: '40ft',
    fixture_container_label: 'Mẫu cố định cho 1 container 40 ft tham chiếu',
    cost_scope_label:
      'Phạm vi mẫu (D2/D11): tổng chi phí cửa-đến-cửa trên 1 container 40 ft tham chiếu (không nhân đôi từ giá 20 ft và không nhân theo số cont của lô)',
    road_total_vnd: '6879200',
    multimodal_total_vnd: '7009600',
    breakeven_point: null,
    breakeven_p_star: null,
    p_star_confirmed: false,
    interpretation:
      'Dữ liệu mẫu UI cố định cho 1 container 40 ft: phương án đa phương thức không tạo được điểm hòa vốn so với xe tải thẳng; giá trị điểm hòa vốn giữ nguyên null.',
    breakdown: [
      {
        item_id: 'MOCK_ROAD_DIRECT_40FT',
        label: 'Chi phí đường bộ cửa-đến-cửa (40 ft)',
        applies_to: 'ROAD',
        basis: 'per_container',
        amount_vnd: '6879200',
        status: 'SYNTHETIC',
        container_type: '40ft',
        source_id: 'MOCK_SRC_ROAD_40',
      },
      {
        item_id: 'MOCK_MULTIMODAL_40FT',
        label: 'Chi phí đa phương thức cửa-đến-cửa (40 ft)',
        applies_to: 'MULTIMODAL',
        basis: 'per_container',
        amount_vnd: '7009600',
        status: 'SYNTHETIC',
        container_type: '40ft',
        source_id: 'MOCK_SRC_MULTI_40',
      },
    ],
    missing_items: [],
  },
  INSUFFICIENT_DATA: {
    contract_version: 'f4-proposed.d1-d11',
    data_status: 'synthetic',
    status: 'INSUFFICIENT_DATA',
    fixture_container_scope: 'all',
    fixture_container_label: 'Mẫu chung cho mọi cỡ container',
    cost_scope_label:
      'Chưa xác định phạm vi tổng chi phí do thiếu dữ liệu có nguồn hoặc tiền phạt lỡ tàu π (D14)',
    road_total_vnd: null,
    multimodal_total_vnd: null,
    breakeven_point: null,
    breakeven_p_star: null,
    p_star_confirmed: false,
    interpretation:
      'Thiếu dữ liệu có nguồn hoặc tiền phạt lỡ tàu π (D14). Hệ thống giữ null cho toàn bộ kết quả, không tự điền 0 hay suy diễn biểu phí.',
    breakdown: [],
    missing_items: [
      'Cước xe tải thẳng có nguồn cho cặp KCN → Cảng (chờ TV2)',
      'Biểu phí nâng hạ/bến sà lan xác nhận phân loại COMMON/ROAD/MULTIMODAL (D11)',
      'Tiền phạt lỡ tàu π theo lô (D14)',
    ],
  },
  BARGE_RISK_INFEASIBLE: {
    contract_version: 'f4-proposed.d1-d11',
    data_status: 'synthetic',
    status: 'BARGE_RISK_INFEASIBLE',
    fixture_container_scope: 'all',
    fixture_container_label:
      'Mẫu minh họa trạng thái ràng buộc rủi ro (không gắn số tiền theo cỡ cont)',
    cost_scope_label:
      'Phương án sà lan vượt ngưỡng β; mẫu giữ null chi phí để không gắn nhầm đơn giá 20 ft cho lô hàng khác cỡ',
    road_total_vnd: null,
    multimodal_total_vnd: null,
    breakeven_point: null,
    breakeven_p_star: null,
    p_star_confirmed: false,
    interpretation:
      'Phương án đi sà lan vượt ngưỡng xác suất lỡ tàu β nên không khả thi; không trả điểm hòa vốn giả.',
    breakdown: [],
    missing_items: [],
  },
  BARGE_CAPACITY_INFEASIBLE: {
    contract_version: 'f4-proposed.d1-d11',
    data_status: 'synthetic',
    status: 'BARGE_CAPACITY_INFEASIBLE',
    fixture_container_scope: 'all',
    fixture_container_label:
      'Mẫu minh họa trạng thái vượt sức chở (không gắn số tiền theo cỡ cont)',
    cost_scope_label:
      'Tổng TEU lô hàng vượt sức chở khả dụng của chuyến sà lan; mẫu giữ null chi phí',
    road_total_vnd: null,
    multimodal_total_vnd: null,
    breakeven_point: null,
    breakeven_p_star: null,
    p_star_confirmed: false,
    interpretation:
      'Tổng TEU lô hàng vượt sức chở khả dụng Q_j(s) của chuyến sà lan ứng viên.',
    breakdown: [],
    missing_items: [],
  },
}

export function isFixtureCompatibleWithProfile(
  fixtureScope: FixtureContainerScope,
  profile: ContainerProfile,
): boolean {
  return fixtureScope === 'all' || fixtureScope === profile
}
