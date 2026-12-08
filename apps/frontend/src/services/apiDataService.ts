import { ApiClientError } from '../api/client'
import {
  createLocation,
  createRoute,
  createTariff,
  deleteLocation,
  deleteRoute,
  deleteTariff,
  getLocation,
  getRoute,
  getTariff,
  listAllLocations,
  listLocations,
  listRoutes,
  listTariffs,
  updateLocation,
  updateRoute,
  updateTariff,
} from '../api/catalog'
import {
  getPlanDetail,
  listPlanAllocations,
  listPlans,
} from '../api/plans'
import {
  createShipment,
  deleteShipment,
  getShipment,
  importExcelWorkbook,
  listShipments,
  updateShipment,
} from '../api/shipments'
import type { RouteRecord } from '../types/catalog'
import type { CatalogAndShipmentDataService } from './dataService'

async function fetchAllRoutes(signal?: AbortSignal): Promise<RouteRecord[]> {
  const first = await listRoutes({ page: 1, limit: 100 }, signal)
  const all = [...first.data]
  const totalPages = first.meta.totalPages
  for (let p = 2; p <= totalPages; p += 1) {
    const next = await listRoutes({ page: p, limit: 100 }, signal)
    all.push(...next.data)
  }
  return all
}

function eirApiNotImplemented(): never {
  throw new ApiClientError({
    kind: 'http',
    statusCode: 501,
    code: 'EIR_API_NOT_IMPLEMENTED',
    message:
      'Module EIR chưa được triển khai trên NestJS Backend (apps/backend/src/ chưa có controller EIR và docs/api/ocr-contract.md vẫn ở trạng thái v0.2-proposed). Frontend không gọi trực tiếp Python OCR và không tự chuyển sang confirmed.',
  })
}

function planWriteApiNotImplemented(): never {
  throw new ApiClientError({
    kind: 'http',
    statusCode: 501,
    code: 'PLAN_WRITE_API_NOT_IMPLEMENTED',
    message:
      'API tạo kế hoạch POST /api/v1/plans hiện ở trạng thái PROPOSED (docs/api/planning-write-api-v1.md) và chưa có trong apps/backend/src/plans/plans.controller.ts (mới có GET /api/v1/plans). Frontend không gọi endpoint chưa tồn tại và không gọi trực tiếp Python Optimizer.',
  })
}

function comparisonApiNotImplemented(): never {
  throw new ApiClientError({
    kind: 'http',
    statusCode: 501,
    code: 'COMPARISON_API_NOT_IMPLEMENTED',
    message:
      'NestJS Backend chưa triển khai endpoint F7 so sánh phương án (All-Truck & Heuristic) trong apps/backend/src/plans/plans.controller.ts. Frontend chỉ đọc kế hoạch tối ưu qua GET /api/v1/plans/:id, không gọi endpoint chưa tồn tại và không tự fallback sang Mock.',
  })
}

export const apiDataService: CatalogAndShipmentDataService = {
  mode: 'api',

  listLocations,
  listAllLocations,
  getLocation,
  createLocation,
  updateLocation,
  deleteLocation,

  listRoutes,
  listAllRoutes: fetchAllRoutes,
  getRoute,
  createRoute,
  updateRoute,
  deleteRoute,

  listTariffs,
  getTariff,
  createTariff,
  updateTariff,
  deleteTariff,

  listShipments,
  getShipment,
  createShipment,
  updateShipment,
  deleteShipment,

  importExcelWorkbook,

  async listEirDocuments() {
    eirApiNotImplemented()
  },

  async loadEirFixtureScenario() {
    eirApiNotImplemented()
  },

  async validateEirRecord() {
    eirApiNotImplemented()
  },

  async decideEirRecord() {
    eirApiNotImplemented()
  },

  listPlans,
  getPlanDetail,
  listPlanAllocations,

  async createWeeklyPlan() {
    planWriteApiNotImplemented()
  },

  async loadMockPlanScenario() {
    planWriteApiNotImplemented()
  },

  async updateMockAllocationLocks() {
    throw new ApiClientError({
      kind: 'http',
      statusCode: 501,
      code: 'F8_API_NOT_IMPLEMENTED',
      message: 'API NestJS cho khóa phân bổ và tối ưu lại chưa khả dụng.',
    })
  },

  async getPlanComparisonBaselines() {
    comparisonApiNotImplemented()
  },
}
