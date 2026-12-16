import type { MockPlanScenarioKey, PlanDetailRecord } from '../types/planning'
import type { F7ComparisonScope } from '../types/comparison'
import { MOCK_SHIPMENTS } from './mockCatalogAndShipments'

/**
 * UI-only contract-shape mock fixtures for F5 (TV6-06).
 *
 * IMPORTANT:
 * - No TV1 MILP solver output JSON exists in this repository snapshot
 *   (services/optimizer/milp.py is a stub and feature/optimizer-f4 is on a separate branch).
 * - These fixtures are modeled strictly after the DTO shapes in
 *   docs/api/f5-http-integration-contract-v1.md and docs/api/planning-write-api-v1.md
 *   to test UI states & F6 handoff structures.
 * - They are NOT computed from user-selected shipments and NOT real MILP results.
 */
export const MOCK_PLAN_SCENARIOS: ReadonlyArray<{
  key: MockPlanScenarioKey
  label: string
  contractRef: string
  description: string
}> = [
  {
    key: 'queued_to_running',
    label: 'queued / running — Trạng thái hàng đợi 202 Accepted (chưa có kết quả)',
    contractRef: 'docs/api/planning-write-api-v1.md §4.3 & §5.1',
    description:
      'Mô phỏng phản hồi sau POST /api/v1/plans (202 Accepted) ở trạng thái queued/running trước khi worker chốt kết quả.',
  },
  {
    key: 'succeeded_shape',
    label: 'succeeded — Mẫu hình dạng OPTIMAL (UI contract-shape only)',
    contractRef:
      'docs/api/f5-http-integration-contract-v1.md §4.1 (mẫu minh họa DTO, chưa có fixture MILP TV1)',
    description:
      'Mô phỏng PlanDetailDto khi solve_status = OPTIMAL; dùng dữ liệu shape minh họa để kiểm tra giao diện & cấu trúc F6.',
  },
  {
    key: 'feasible_time_limit_shape',
    label: 'feasible — Mẫu hình dạng FEASIBLE (TIME_LIMIT)',
    contractRef: 'docs/api/f5-http-integration-contract-v1.md §4.1',
    description:
      'Mô phỏng trường hợp đạt incumbent hợp lệ trong ngân sách thời gian nhưng chưa chứng minh tối ưu.',
  },
  {
    key: 'infeasible_shape',
    label: 'infeasible — Bài toán vô nghiệm (R1–R7)',
    contractRef: 'docs/api/f5-http-integration-contract-v1.md §4.2',
    description:
      'Mô phỏng solver trả INFEASIBLE (assignments rỗng, totalCostVnd/totalCo2eKg = null).',
  },
  {
    key: 'timed_out_shape',
    label: 'timed_out — Hết thời gian giải không có incumbent',
    contractRef: 'docs/api/f5-http-integration-contract-v1.md §4.2',
    description:
      'Mô phỏng trạng thái resource timed_out sau khi quá deadline worker (assignments rỗng, tổng null).',
  },
  {
    key: 'failed_shape',
    label: 'failed — Lỗi worker / sai contract / queue lỗi',
    contractRef: 'docs/api/planning-write-api-v1.md §5.1',
    description:
      'Mô phỏng trạng thái failed khi Optimizer hoặc validator trả lỗi không khôi phục được.',
  },
]

const BASE_TIME = '2026-11-23T00:00:00.000Z'
const END_TIME = '2026-11-26T05:00:00.000Z'

// The paired Mock fixtures declare their own frozen input and display metrics.
// These IDs describe synthetic UI fixtures only and confer no API or TV1 compatibility.
const mockScope = (inputSnapshotId: string, shipmentIds: string[]): F7ComparisonScope => ({
  shipmentIds,
  inputSnapshotId,
  dataVersion: 'mock-f7-fixtures.v1',
  windowStart: BASE_TIME,
  windowEnd: END_TIME,
  assumptionsId: 'mock-f7-ui-comparison.v1',
  metricDefinitions: {
    costUnit: 'VND',
    cost: 'mock-total-plan-cost.v1',
    co2eUnit: 'kgCO2e',
    co2e: 'mock-total-plan-co2e.v1',
    modalSplit: 'mock-whole-shipment-road-or-multimodal.v1',
  },
})

export const MOCK_F7_SCOPES = {
  succeeded_shape: mockScope('mock-plan-5002-input.v1', [
    '00000000-0000-4000-8000-000000003001',
    '00000000-0000-4000-8000-000000003003',
  ]),
  feasible_time_limit_shape: mockScope('mock-plan-5003-input.v1', [
    '00000000-0000-4000-8000-000000003001',
  ]),
  infeasible_shape: mockScope('mock-plan-5004-input.v1', [
    '00000000-0000-4000-8000-000000003001',
    '00000000-0000-4000-8000-000000003003',
  ]),
}

function mockComparisonSnapshot(comparisonScope: F7ComparisonScope) {
  return {
    comparisonScope,
    shipments: structuredClone(
      MOCK_SHIPMENTS.filter((shipment) => comparisonScope.shipmentIds.includes(shipment.id)),
    ),
  }
}

export const MOCK_PLAN_DETAIL_RESPONSES: Record<
  MockPlanScenarioKey,
  PlanDetailRecord
> = {
  queued_to_running: {
    id: '00000000-0000-4000-8000-000000005001',
    basedOnPlanId: null,
    status: 'running',
    objectiveMode: 'cheapest',
    riskBeta: '0.1000',
    emissionLimitKg: null,
    windowStart: BASE_TIME,
    windowEnd: END_TIME,
    randomSeed: '42',
    solverVersion: null,
    totalCostVnd: null,
    totalCo2eKg: null,
    createdAt: BASE_TIME,
    updatedAt: BASE_TIME,
    inputSnapshot: {
      snapshotVersion: 'mock-ui-shape.v1',
      note: 'UI-only contract shape from planning-write-api-v1.md; NOT computed from current form.',
    },
    outputSnapshot: null,
    assignments: [],
  },
  succeeded_shape: {
    id: '00000000-0000-4000-8000-000000005002',
    basedOnPlanId: null,
    status: 'succeeded',
    objectiveMode: 'cheapest',
    riskBeta: '0.1000',
    emissionLimitKg: '1000.000',
    windowStart: BASE_TIME,
    windowEnd: END_TIME,
    randomSeed: '1',
    solverVersion: 'mock-contract-shape-only',
    totalCostVnd: '18350000',
    totalCo2eKg: '360.000',
    createdAt: BASE_TIME,
    updatedAt: BASE_TIME,
    inputSnapshot: {
      contractVersion: 'planning-optimizer-http.v1',
      dataStatus: 'synthetic',
      note: 'Shape illustration only — no TV1 MILP fixture exists in this workspace.',
      ...mockComparisonSnapshot(MOCK_F7_SCOPES.succeeded_shape),
      trips: [
        {
          id: '00000000-0000-4000-8000-000000007001',
          code: 'MOCK-BARGE-7001',
          icd: 'ICD001',
          terminal: 'PORT001',
          departureAt: null,
          arrivalAt: null,
          capacityTeu: null,
        },
      ],
    },
    outputSnapshot: {
      solve_status: 'OPTIMAL',
      termination_reason: 'OPTIMALITY_PROVEN',
      data_status: 'synthetic',
    },
    assignments: [
      {
        id: '00000000-0000-4000-8000-000000006001',
        shipmentId: '00000000-0000-4000-8000-000000003001',
        mode: 'barge',
        bargeTripId: '00000000-0000-4000-8000-000000007001',
        costVnd: '9281600',
        co2eKg: '120.000',
        missProbability: '0.0320',
        createdAt: BASE_TIME,
      },
      {
        id: '00000000-0000-4000-8000-000000006002',
        shipmentId: '00000000-0000-4000-8000-000000003003',
        mode: 'truck',
        bargeTripId: null,
        costVnd: '9068400',
        co2eKg: '240.000',
        missProbability: null,
        createdAt: BASE_TIME,
      },
    ],
  },
  feasible_time_limit_shape: {
    id: '00000000-0000-4000-8000-000000005003',
    basedOnPlanId: null,
    status: 'feasible',
    objectiveMode: 'cheapest',
    riskBeta: '0.1000',
    emissionLimitKg: '1000.000',
    windowStart: BASE_TIME,
    windowEnd: END_TIME,
    randomSeed: '1',
    solverVersion: 'mock-contract-shape-only',
    totalCostVnd: '5850000',
    totalCo2eKg: '120.000',
    createdAt: BASE_TIME,
    updatedAt: BASE_TIME,
    inputSnapshot: {
      contractVersion: 'planning-optimizer-http.v1',
      dataStatus: 'synthetic',
      ...mockComparisonSnapshot(MOCK_F7_SCOPES.feasible_time_limit_shape),
    },
    outputSnapshot: {
      solve_status: 'FEASIBLE',
      termination_reason: 'TIME_LIMIT',
      data_status: 'synthetic',
    },
    assignments: [
      {
        id: '00000000-0000-4000-8000-000000006003',
        shipmentId: '00000000-0000-4000-8000-000000003001',
        mode: 'truck',
        bargeTripId: null,
        costVnd: '5850000',
        co2eKg: '120.000',
        missProbability: null,
        createdAt: BASE_TIME,
      },
    ],
  },
  infeasible_shape: {
    id: '00000000-0000-4000-8000-000000005004',
    basedOnPlanId: null,
    status: 'infeasible',
    objectiveMode: 'cheapest',
    riskBeta: '0.0100',
    emissionLimitKg: '50.000',
    windowStart: BASE_TIME,
    windowEnd: END_TIME,
    randomSeed: '42',
    solverVersion: 'mock-contract-shape-only',
    totalCostVnd: null,
    totalCo2eKg: null,
    createdAt: BASE_TIME,
    updatedAt: BASE_TIME,
    inputSnapshot: {
      contractVersion: 'planning-optimizer-http.v1',
      dataStatus: 'synthetic',
      ...mockComparisonSnapshot(MOCK_F7_SCOPES.infeasible_shape),
    },
    outputSnapshot: {
      solve_status: 'INFEASIBLE',
      termination_reason: 'NO_FEASIBLE_SOLUTION',
      diagnostics: [
        {
          code: 'NO_FEASIBLE_SOLUTION',
          message:
            '[MOCK UI SHAPE] Không tìm được phương án thỏa đồng thời β, R2, R3 và ε.',
        },
      ],
    },
    assignments: [],
  },
  timed_out_shape: {
    id: '00000000-0000-4000-8000-000000005005',
    basedOnPlanId: null,
    status: 'timed_out',
    objectiveMode: 'cheapest',
    riskBeta: '0.1000',
    emissionLimitKg: null,
    windowStart: BASE_TIME,
    windowEnd: END_TIME,
    randomSeed: '42',
    solverVersion: 'mock-contract-shape-only',
    totalCostVnd: null,
    totalCo2eKg: null,
    createdAt: BASE_TIME,
    updatedAt: BASE_TIME,
    inputSnapshot: {
      contractVersion: 'planning-optimizer-http.v1',
      dataStatus: 'synthetic',
      ...mockComparisonSnapshot(MOCK_F7_SCOPES.infeasible_shape),
    },
    outputSnapshot: {
      solve_status: 'TIMEOUT',
      termination_reason: 'TIME_LIMIT',
    },
    assignments: [],
  },
  failed_shape: {
    id: '00000000-0000-4000-8000-000000005006',
    basedOnPlanId: null,
    status: 'failed',
    objectiveMode: 'cheapest',
    riskBeta: '0.1000',
    emissionLimitKg: null,
    windowStart: BASE_TIME,
    windowEnd: END_TIME,
    randomSeed: '42',
    solverVersion: null,
    totalCostVnd: null,
    totalCo2eKg: null,
    createdAt: BASE_TIME,
    updatedAt: BASE_TIME,
    inputSnapshot: {
      contractVersion: 'planning-optimizer-http.v1',
      dataStatus: 'synthetic',
      ...mockComparisonSnapshot(MOCK_F7_SCOPES.infeasible_shape),
    },
    outputSnapshot: {
      error: {
        code: 'OPTIMIZER_UNAVAILABLE',
        message: '[MOCK UI SHAPE] Solver nội bộ không sẵn sàng hoặc lỗi contract.',
      },
    },
    assignments: [],
  },
}
