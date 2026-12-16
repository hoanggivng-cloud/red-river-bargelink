import { ApiClientError, type PaginatedResponse } from '../api/client'
import type {
  ListPlanAllocationsQuery,
  ListPlansQuery,
} from '../api/plans'
import {
  MOCK_EIR_DOCUMENTS,
} from '../data/mockEirFixtures'
import { MOCK_PLAN_DETAIL_RESPONSES } from '../data/mockPlanningFixtures'
import { MOCK_F7_COMPARISONS } from '../data/mockComparisonFixtures'
import {
  MOCK_LOCATIONS,
  MOCK_ROUTES,
  MOCK_SHIPMENTS,
  MOCK_TARIFFS,
} from '../data/mockCatalogAndShipments'
import type {
  CreateLocationInput,
  CreateRouteInput,
  CreateTariffInput,
  ListLocationsQuery,
  ListRoutesQuery,
  ListTariffsQuery,
  LocationRecord,
  RouteLocationSummary,
  RouteRecord,
  TariffRecord,
  UpdateLocationInput,
  UpdateRouteInput,
  UpdateTariffInput,
} from '../types/catalog'
import {
  POSTGRES_INTEGER_MAX,
  type CreateShipmentInput,
  type ExcelImportSuccessResponse,
  type ListShipmentsQuery,
  type ShipmentRecord,
  type UpdateShipmentInput,
} from '../types/shipments'
import type {
  EirDocumentItem,
  EirExtractedFields,
  MockEirScenarioKey,
} from '../types/eir'
import {
  hasCompleteAllocationChoice,
  hasLockableMockPlanStatus,
  type CreatePlanDraftPayload,
  type MockAllocationLockChange,
  type MockPlanScenarioKey,
  type PlanDetailRecord,
} from '../types/planning'
import type {
  CatalogAndShipmentDataService,
  MockSimulationBehavior,
} from './dataService'
import { validateEirFieldsMock } from '../utils/eirValidation'

type MockStore = {
  locations: LocationRecord[]
  routes: RouteRecord[]
  tariffs: TariffRecord[]
  shipments: ShipmentRecord[]
  eirDocuments: EirDocumentItem[]
  plans: PlanDetailRecord[]
}

function buildInitialEirDocuments(): EirDocumentItem[] {
  return [
    structuredClone(MOCK_EIR_DOCUMENTS.valid_icd_barge),
    structuredClone(MOCK_EIR_DOCUMENTS.suggestion_lookalike),
    structuredClone(MOCK_EIR_DOCUMENTS.bad_check_digit),
    structuredClone(MOCK_EIR_DOCUMENTS.missing_time),
    structuredClone(MOCK_EIR_DOCUMENTS.non_blocking_warning),
  ]
}

function buildInitialPlans(): PlanDetailRecord[] {
  return [
    structuredClone(MOCK_PLAN_DETAIL_RESPONSES.succeeded_shape),
    structuredClone(MOCK_PLAN_DETAIL_RESPONSES.feasible_time_limit_shape),
    structuredClone(MOCK_PLAN_DETAIL_RESPONSES.infeasible_shape),
  ]
}

function cloneStore(): MockStore {
  return {
    locations: structuredClone(MOCK_LOCATIONS),
    routes: structuredClone(MOCK_ROUTES),
    tariffs: structuredClone(MOCK_TARIFFS),
    shipments: structuredClone(MOCK_SHIPMENTS),
    eirDocuments: buildInitialEirDocuments(),
    plans: buildInitialPlans(),
  }
}

let store: MockStore = cloneStore()
let simulationBehavior: MockSimulationBehavior = 'normal'
let nextSequence = 9000

function nextMockUuid(kind: 'loc' | 'rte' | 'trf' | 'shp'): string {
  nextSequence += 1
  const prefix =
    kind === 'loc'
      ? '1000'
      : kind === 'rte'
        ? '2000'
        : kind === 'trf'
          ? '3000'
          : '4000'
  return `00000000-0000-4000-8000-${prefix}${String(nextSequence).padStart(8, '0')}`
}

export function setMockSimulationBehavior(behavior: MockSimulationBehavior) {
  simulationBehavior = behavior
}

export function resetMockStore() {
  store = cloneStore()
}

async function applySimulation(
  kind: 'read' | 'write',
  signal?: AbortSignal,
): Promise<{ returnEmpty: boolean }> {
  if (signal?.aborted) {
    throw new DOMException('Aborted', 'AbortError')
  }
  const delayMs = simulationBehavior === 'slow' ? 1200 : 120
  await new Promise<void>((resolve, reject) => {
    const timer = window.setTimeout(resolve, delayMs)
    const onAbort = () => {
      window.clearTimeout(timer)
      reject(new DOMException('Aborted', 'AbortError'))
    }
    signal?.addEventListener('abort', onAbort, { once: true })
  })

  if (simulationBehavior === 'error') {
    throw new ApiClientError({
      kind: 'http',
      statusCode: 500,
      message:
        '[MOCK ERROR] Lỗi API mô phỏng để kiểm thử giao diện (Error state / Retry).',
      details: ['Tắt mô phỏng lỗi ở thanh Mock Data để thao tác lại bình thường.'],
    })
  }
  if (kind === 'read' && simulationBehavior === 'empty') {
    return { returnEmpty: true }
  }
  return { returnEmpty: false }
}

function paginate<T>(
  items: T[],
  page = 1,
  limit = 20,
): PaginatedResponse<T> {
  const safePage = Math.max(1, page)
  const safeLimit = Math.min(100, Math.max(1, limit))
  const total = items.length
  const totalPages = Math.ceil(total / safeLimit)
  const start = (safePage - 1) * safeLimit
  return {
    data: items.slice(start, start + safeLimit),
    meta: {
      page: safePage,
      limit: safeLimit,
      total,
      totalPages,
    },
  }
}

function toLocationSummary(loc: LocationRecord): RouteLocationSummary {
  return {
    id: loc.id,
    code: loc.code,
    name: loc.name,
    nodeType: loc.nodeType,
    province: loc.province,
  }
}

function badRequest(message: string): never {
  throw new ApiClientError({
    kind: 'http',
    statusCode: 400,
    message,
    details: [message],
  })
}

function notFound(message: string): never {
  throw new ApiClientError({
    kind: 'http',
    statusCode: 404,
    message,
  })
}

function conflict(message: string): never {
  throw new ApiClientError({
    kind: 'http',
    statusCode: 409,
    message,
  })
}

function syncLocationReferences(updated: LocationRecord) {
  const summary = toLocationSummary(updated)
  store.routes = store.routes.map((route) => ({
    ...route,
    originNode: route.originNodeId === updated.id ? summary : route.originNode,
    destinationNode:
      route.destinationNodeId === updated.id ? summary : route.destinationNode,
  }))
  store.shipments = store.shipments.map((shipment) => ({
    ...shipment,
    originNode:
      shipment.originNodeId === updated.id ? summary : shipment.originNode,
    destinationNode:
      shipment.destinationNodeId === updated.id
        ? summary
        : shipment.destinationNode,
  }))
}

function syncRouteReferences(updated: RouteRecord) {
  store.tariffs = store.tariffs.map((tariff) =>
    tariff.routeId === updated.id
      ? {
          ...tariff,
          route: { id: updated.id, code: updated.code, mode: updated.mode },
        }
      : tariff,
  )
}

export const mockDataService: CatalogAndShipmentDataService = {
  mode: 'mock',

  async listLocations(query: ListLocationsQuery, signal?: AbortSignal) {
    const { returnEmpty } = await applySimulation('read', signal)
    if (returnEmpty) return paginate([], query.page, query.limit)

    const search = query.q?.trim().toLowerCase() ?? ''
    const filtered = store.locations
      .filter((loc) => {
        if (query.nodeType && loc.nodeType !== query.nodeType) return false
        if (
          search &&
          !loc.code.toLowerCase().includes(search) &&
          !loc.name.toLowerCase().includes(search)
        ) {
          return false
        }
        return true
      })
      .sort((a, b) => a.name.localeCompare(b.name, 'vi'))
    return paginate(filtered, query.page, query.limit)
  },

  async listAllLocations(signal?: AbortSignal) {
    const { returnEmpty } = await applySimulation('read', signal)
    if (returnEmpty) return []
    return [...store.locations].sort((a, b) => a.name.localeCompare(b.name, 'vi'))
  },

  async getLocation(id: string, signal?: AbortSignal) {
    await applySimulation('read', signal)
    const record = store.locations.find((location) => location.id === id)
    if (!record) notFound('[MOCK 404] Location not found.')
    return structuredClone(record)
  },

  async createLocation(input: CreateLocationInput, signal?: AbortSignal) {
    await applySimulation('write', signal)
    if (store.locations.some((item) => item.code === input.code.trim())) {
      conflict('[MOCK 409] Location code already exists.')
    }
    const now = new Date().toISOString()
    const created: LocationRecord = {
      id: nextMockUuid('loc'),
      code: input.code.trim(),
      name: input.name.trim(),
      nodeType: input.nodeType,
      province: input.province ?? null,
      address: input.address ?? null,
      longitude: input.longitude,
      latitude: input.latitude,
      isActive: input.isActive ?? true,
      dataLabel: input.dataLabel,
      sourceName: input.sourceName.trim(),
      sourceUrl: input.sourceUrl ?? null,
      sourceRetrievedAt: input.sourceRetrievedAt ?? null,
      createdAt: now,
      updatedAt: now,
    }
    store.locations.push(created)
    return structuredClone(created)
  },

  async updateLocation(
    id: string,
    input: UpdateLocationInput,
    signal?: AbortSignal,
  ) {
    await applySimulation('write', signal)
    const idx = store.locations.findIndex((item) => item.id === id)
    if (idx < 0) notFound('[MOCK 404] Location not found.')

    const hasLon = input.longitude !== undefined
    const hasLat = input.latitude !== undefined
    if (hasLon !== hasLat) {
      badRequest('longitude and latitude must be provided together.')
    }

    const current = store.locations[idx]
    const nextCode = input.code !== undefined ? input.code.trim() : current.code
    if (
      store.locations.some(
        (item) => item.id !== id && item.code === nextCode,
      )
    ) {
      conflict('[MOCK 409] Location code already exists.')
    }

    const updated: LocationRecord = {
      ...current,
      code: nextCode,
      name: input.name !== undefined ? input.name.trim() : current.name,
      nodeType: input.nodeType ?? current.nodeType,
      province:
        input.province !== undefined ? input.province : current.province,
      address: input.address !== undefined ? input.address : current.address,
      longitude: input.longitude ?? current.longitude,
      latitude: input.latitude ?? current.latitude,
      isActive: input.isActive ?? current.isActive,
      dataLabel: input.dataLabel ?? current.dataLabel,
      sourceName:
        input.sourceName !== undefined
          ? input.sourceName.trim()
          : current.sourceName,
      sourceUrl:
        input.sourceUrl !== undefined ? input.sourceUrl : current.sourceUrl,
      sourceRetrievedAt:
        input.sourceRetrievedAt !== undefined
          ? input.sourceRetrievedAt
          : current.sourceRetrievedAt,
      updatedAt: new Date().toISOString(),
    }
    store.locations[idx] = updated
    syncLocationReferences(updated)
    return structuredClone(updated)
  },

  async deleteLocation(id: string, signal?: AbortSignal) {
    await applySimulation('write', signal)
    const exists = store.locations.some((item) => item.id === id)
    if (!exists) notFound('[MOCK 404] Location not found.')

    const referencedByRoute = store.routes.some(
      (r) => r.originNodeId === id || r.destinationNodeId === id,
    )
    const referencedByShipment = store.shipments.some(
      (s) => s.originNodeId === id || s.destinationNodeId === id,
    )
    if (referencedByRoute || referencedByShipment) {
      conflict(
        '[MOCK 409] Location is referenced by routes or shipments and cannot be deleted.',
      )
    }
    store.locations = store.locations.filter((item) => item.id !== id)
  },

  async listRoutes(query: ListRoutesQuery, signal?: AbortSignal) {
    const { returnEmpty } = await applySimulation('read', signal)
    if (returnEmpty) return paginate([], query.page, query.limit)

    const search = query.q?.trim().toLowerCase() ?? ''
    const filtered = store.routes
      .filter((route) => {
        if (query.mode && route.mode !== query.mode) return false
        if (query.dataLabel && route.dataLabel !== query.dataLabel) return false
        if (query.originNodeId && route.originNodeId !== query.originNodeId) {
          return false
        }
        if (
          query.destinationNodeId &&
          route.destinationNodeId !== query.destinationNodeId
        ) {
          return false
        }
        if (search) {
          const haystacks = [
            route.code,
            route.originNode.code,
            route.originNode.name,
            route.destinationNode.code,
            route.destinationNode.name,
          ]
          if (!haystacks.some((val) => val.toLowerCase().includes(search))) {
            return false
          }
        }
        return true
      })
      .sort((a, b) => a.code.localeCompare(b.code, 'en'))
    return paginate(filtered, query.page, query.limit)
  },

  async listAllRoutes(signal?: AbortSignal) {
    const { returnEmpty } = await applySimulation('read', signal)
    if (returnEmpty) return []
    return [...store.routes].sort((a, b) => a.code.localeCompare(b.code, 'en'))
  },

  async getRoute(id: string, signal?: AbortSignal) {
    await applySimulation('read', signal)
    const record = store.routes.find((route) => route.id === id)
    if (!record) notFound('[MOCK 404] Route not found.')
    return structuredClone(record)
  },

  async createRoute(input: CreateRouteInput, signal?: AbortSignal) {
    await applySimulation('write', signal)
    if (input.originNodeId === input.destinationNodeId) {
      badRequest('Origin and destination locations must be different.')
    }
    if (store.routes.some((item) => item.code === input.code.trim())) {
      conflict('[MOCK 409] Route code already exists.')
    }
    const origin = store.locations.find((l) => l.id === input.originNodeId)
    const dest = store.locations.find((l) => l.id === input.destinationNodeId)
    if (!origin) notFound('[MOCK 404] Origin location not found.')
    if (!dest) notFound('[MOCK 404] Destination location not found.')

    const now = new Date().toISOString()
    const created: RouteRecord = {
      id: nextMockUuid('rte'),
      code: input.code.trim(),
      originNodeId: origin.id,
      destinationNodeId: dest.id,
      originNode: toLocationSummary(origin),
      destinationNode: toLocationSummary(dest),
      mode: input.mode,
      distanceKm: input.distanceKm ?? null,
      durationHours: input.durationHours ?? null,
      dataLabel: input.dataLabel,
      sourceName: input.sourceName.trim(),
      sourceUrl: input.sourceUrl ?? null,
      sourceRetrievedAt: input.sourceRetrievedAt ?? null,
      createdAt: now,
      updatedAt: now,
    }
    store.routes.push(created)
    return structuredClone(created)
  },

  async updateRoute(id: string, input: UpdateRouteInput, signal?: AbortSignal) {
    await applySimulation('write', signal)
    const idx = store.routes.findIndex((item) => item.id === id)
    if (idx < 0) notFound('[MOCK 404] Route not found.')

    const current = store.routes[idx]
    const originNodeId = input.originNodeId ?? current.originNodeId
    const destinationNodeId =
      input.destinationNodeId ?? current.destinationNodeId
    if (originNodeId === destinationNodeId) {
      badRequest('Origin and destination locations must be different.')
    }

    const origin = store.locations.find((l) => l.id === originNodeId)
    const dest = store.locations.find((l) => l.id === destinationNodeId)
    if (!origin) notFound('[MOCK 404] Origin location not found.')
    if (!dest) notFound('[MOCK 404] Destination location not found.')

    const nextCode = input.code !== undefined ? input.code.trim() : current.code
    if (store.routes.some((item) => item.id !== id && item.code === nextCode)) {
      conflict('[MOCK 409] Route code already exists.')
    }

    const updated: RouteRecord = {
      ...current,
      code: nextCode,
      originNodeId,
      destinationNodeId,
      originNode: toLocationSummary(origin),
      destinationNode: toLocationSummary(dest),
      mode: input.mode ?? current.mode,
      distanceKm:
        input.distanceKm !== undefined ? input.distanceKm : current.distanceKm,
      durationHours:
        input.durationHours !== undefined
          ? input.durationHours
          : current.durationHours,
      dataLabel: input.dataLabel ?? current.dataLabel,
      sourceName:
        input.sourceName !== undefined
          ? input.sourceName.trim()
          : current.sourceName,
      sourceUrl:
        input.sourceUrl !== undefined ? input.sourceUrl : current.sourceUrl,
      sourceRetrievedAt:
        input.sourceRetrievedAt !== undefined
          ? input.sourceRetrievedAt
          : current.sourceRetrievedAt,
      updatedAt: new Date().toISOString(),
    }
    store.routes[idx] = updated
    syncRouteReferences(updated)
    return structuredClone(updated)
  },

  async deleteRoute(id: string, signal?: AbortSignal) {
    await applySimulation('write', signal)
    if (!store.routes.some((item) => item.id === id)) {
      notFound('[MOCK 404] Route not found.')
    }
    if (store.tariffs.some((t) => t.routeId === id)) {
      conflict(
        '[MOCK 409] Route is referenced by tariffs and cannot be deleted.',
      )
    }
    store.routes = store.routes.filter((item) => item.id !== id)
  },

  async listTariffs(query: ListTariffsQuery, signal?: AbortSignal) {
    const { returnEmpty } = await applySimulation('read', signal)
    if (returnEmpty) return paginate([], query.page, query.limit)

    const search = query.q?.trim().toLowerCase() ?? ''
    const validAtMs = query.validAt ? new Date(query.validAt).getTime() : null

    const filtered = store.tariffs
      .filter((t) => {
        if (query.mode && t.mode !== query.mode) return false
        if (query.feeKind && t.feeKind !== query.feeKind) return false
        if (query.basis && t.basis !== query.basis) return false
        if (query.dataLabel && t.dataLabel !== query.dataLabel) return false
        if (query.routeId && t.routeId !== query.routeId) return false
        if (validAtMs !== null) {
          const fromMs = new Date(t.validFrom).getTime()
          const toMs = t.validTo ? new Date(t.validTo).getTime() : Infinity
          if (!(fromMs <= validAtMs && validAtMs < toMs)) return false
        }
        if (
          search &&
          !t.code.toLowerCase().includes(search) &&
          !t.name.toLowerCase().includes(search)
        ) {
          return false
        }
        return true
      })
      .sort((a, b) => a.code.localeCompare(b.code, 'en'))
    return paginate(filtered, query.page, query.limit)
  },

  async getTariff(id: string, signal?: AbortSignal) {
    await applySimulation('read', signal)
    const record = store.tariffs.find((tariff) => tariff.id === id)
    if (!record) notFound('[MOCK 404] Tariff not found.')
    return structuredClone(record)
  },

  async createTariff(input: CreateTariffInput, signal?: AbortSignal) {
    await applySimulation('write', signal)
    const fromMs = new Date(input.validFrom).getTime()
    const toMs = input.validTo ? new Date(input.validTo).getTime() : Infinity
    if (input.validTo && toMs <= fromMs) {
      badRequest('validTo must be later than validFrom when provided.')
    }
    if (!/^\d{1,18}$/.test(input.amountVnd)) {
      badRequest('amountVnd must be a 1..18 digit integer string.')
    }
    const routeId = input.routeId ?? null
    const route = routeId
      ? store.routes.find((r) => r.id === routeId)
      : undefined
    if (routeId && !route) notFound('[MOCK 404] Route not found.')

    const code = input.code.trim()
    if (
      store.tariffs.some(
        (t) =>
          t.code === code && new Date(t.validFrom).getTime() === fromMs,
      )
    ) {
      conflict(
        '[MOCK 409] A tariff with this code and effective start already exists.',
      )
    }
    if (
      store.tariffs.some((t) => {
        if (t.code !== code || t.routeId !== routeId) return false
        const tFrom = new Date(t.validFrom).getTime()
        const tTo = t.validTo ? new Date(t.validTo).getTime() : Infinity
        return fromMs < tTo && tFrom < toMs
      })
    ) {
      conflict(
        '[MOCK 409] Tariff validity interval overlaps another tariff with the same code and route scope.',
      )
    }

    const now = new Date().toISOString()
    const created: TariffRecord = {
      id: nextMockUuid('trf'),
      code,
      name: input.name.trim(),
      mode: input.mode,
      feeKind: input.feeKind,
      basis: input.basis,
      amountVnd: input.amountVnd,
      routeId,
      route: route ? { id: route.id, code: route.code, mode: route.mode } : null,
      validFrom: input.validFrom,
      validTo: input.validTo ?? null,
      dataLabel: input.dataLabel,
      sourceName: input.sourceName.trim(),
      sourceUrl: input.sourceUrl ?? null,
      sourceRetrievedAt: input.sourceRetrievedAt ?? null,
      createdAt: now,
      updatedAt: now,
    }
    store.tariffs.push(created)
    return structuredClone(created)
  },

  async updateTariff(
    id: string,
    input: UpdateTariffInput,
    signal?: AbortSignal,
  ) {
    await applySimulation('write', signal)
    const idx = store.tariffs.findIndex((t) => t.id === id)
    if (idx < 0) notFound('[MOCK 404] Tariff not found.')
    const current = store.tariffs[idx]

    const code = input.code !== undefined ? input.code.trim() : current.code
    const routeId =
      input.routeId !== undefined ? input.routeId : current.routeId
    const validFrom = input.validFrom ?? current.validFrom
    const validTo =
      input.validTo !== undefined ? input.validTo : current.validTo
    const fromMs = new Date(validFrom).getTime()
    const toMs = validTo ? new Date(validTo).getTime() : Infinity
    if (validTo && toMs <= fromMs) {
      badRequest('validTo must be later than validFrom when provided.')
    }

    const route = routeId
      ? store.routes.find((r) => r.id === routeId)
      : undefined
    if (routeId && !route) notFound('[MOCK 404] Route not found.')

    if (
      store.tariffs.some(
        (t) =>
          t.id !== id &&
          t.code === code &&
          new Date(t.validFrom).getTime() === fromMs,
      )
    ) {
      conflict(
        '[MOCK 409] A tariff with this code and effective start already exists.',
      )
    }
    if (
      store.tariffs.some((t) => {
        if (t.id === id || t.code !== code || t.routeId !== routeId) {
          return false
        }
        const tFrom = new Date(t.validFrom).getTime()
        const tTo = t.validTo ? new Date(t.validTo).getTime() : Infinity
        return fromMs < tTo && tFrom < toMs
      })
    ) {
      conflict(
        '[MOCK 409] Tariff validity interval overlaps another tariff with the same code and route scope.',
      )
    }

    const updated: TariffRecord = {
      ...current,
      code,
      name: input.name !== undefined ? input.name.trim() : current.name,
      mode: input.mode ?? current.mode,
      feeKind: input.feeKind ?? current.feeKind,
      basis: input.basis ?? current.basis,
      amountVnd: input.amountVnd ?? current.amountVnd,
      routeId,
      route: route ? { id: route.id, code: route.code, mode: route.mode } : null,
      validFrom,
      validTo,
      dataLabel: input.dataLabel ?? current.dataLabel,
      sourceName:
        input.sourceName !== undefined
          ? input.sourceName.trim()
          : current.sourceName,
      sourceUrl:
        input.sourceUrl !== undefined ? input.sourceUrl : current.sourceUrl,
      sourceRetrievedAt:
        input.sourceRetrievedAt !== undefined
          ? input.sourceRetrievedAt
          : current.sourceRetrievedAt,
      updatedAt: new Date().toISOString(),
    }
    store.tariffs[idx] = updated
    return structuredClone(updated)
  },

  async deleteTariff(id: string, signal?: AbortSignal) {
    await applySimulation('write', signal)
    if (!store.tariffs.some((t) => t.id === id)) {
      notFound('[MOCK 404] Tariff not found.')
    }
    store.tariffs = store.tariffs.filter((t) => t.id !== id)
  },

  async listShipments(query: ListShipmentsQuery, signal?: AbortSignal) {
    const { returnEmpty } = await applySimulation('read', signal)
    if (returnEmpty) return paginate([], query.page, query.limit)

    const search = query.q?.trim().toLowerCase() ?? ''
    const filtered = store.shipments
      .filter((s) => {
        if (query.originNodeId && s.originNodeId !== query.originNodeId) {
          return false
        }
        if (
          query.destinationNodeId &&
          s.destinationNodeId !== query.destinationNodeId
        ) {
          return false
        }
        if (query.dataLabel && s.dataLabel !== query.dataLabel) return false
        if (search) {
          const haystacks = [
            s.referenceCode ?? '',
            s.originNode.code,
            s.originNode.name,
            s.destinationNode.code,
            s.destinationNode.name,
          ]
          if (!haystacks.some((val) => val.toLowerCase().includes(search))) {
            return false
          }
        }
        return true
      })
      .sort(
        (a, b) =>
          new Date(a.cutoffAt).getTime() - new Date(b.cutoffAt).getTime(),
      )
    const page = paginate(filtered, query.page, query.limit)
    const containers20ft = filtered.reduce((n, s) => n + s.containers20ft, 0)
    const containers40ft = filtered.reduce((n, s) => n + s.containers40ft, 0)
    return {
      ...page,
      meta: {
        ...page.meta,
        filteredTotals: {
          containers20ft,
          containers40ft,
          containerCount: containers20ft + containers40ft,
          teuTotal: containers20ft + 2 * containers40ft,
        },
      },
    }
  },

  async getShipment(id: string, signal?: AbortSignal) {
    await applySimulation('read', signal)
    const found = store.shipments.find((s) => s.id === id)
    if (!found) notFound('[MOCK 404] Shipment not found.')
    return structuredClone(found)
  },

  async createShipment(input: CreateShipmentInput, signal?: AbortSignal) {
    await applySimulation('write', signal)
    if (input.originNodeId === input.destinationNodeId) {
      badRequest('Origin and destination locations must be different.')
    }
    if (
      !Number.isInteger(input.containers20ft) ||
      !Number.isInteger(input.containers40ft) ||
      input.containers20ft < 0 ||
      input.containers40ft < 0 ||
      input.containers20ft > POSTGRES_INTEGER_MAX ||
      input.containers40ft > POSTGRES_INTEGER_MAX ||
      input.containers20ft + input.containers40ft <= 0
    ) {
      badRequest('At least one valid 20 ft or 40 ft container is required.')
    }
    if (
      new Date(input.cutoffAt).getTime() <= new Date(input.readyAt).getTime()
    ) {
      badRequest('cutoffAt must be later than readyAt.')
    }

    const origin = store.locations.find((l) => l.id === input.originNodeId)
    const dest = store.locations.find((l) => l.id === input.destinationNodeId)
    if (!origin) notFound('[MOCK 404] Origin location not found.')
    if (!dest) notFound('[MOCK 404] Destination location not found.')

    const now = new Date().toISOString()
    const created: ShipmentRecord = {
      id: nextMockUuid('shp'),
      referenceCode: input.referenceCode?.trim() || null,
      originNodeId: origin.id,
      destinationNodeId: dest.id,
      originNode: toLocationSummary(origin),
      destinationNode: toLocationSummary(dest),
      containers20ft: input.containers20ft,
      containers40ft: input.containers40ft,
      containerCount: input.containers20ft + input.containers40ft,
      teuTotal: input.containers20ft + 2 * input.containers40ft,
      readyAt: input.readyAt,
      cutoffAt: input.cutoffAt,
      dataLabel: input.dataLabel,
      sourceName: input.sourceName.trim(),
      sourceUrl: input.sourceUrl ?? null,
      sourceRetrievedAt: input.sourceRetrievedAt ?? null,
      createdAt: now,
      updatedAt: now,
    }
    store.shipments.push(created)
    return structuredClone(created)
  },

  async updateShipment(
    id: string,
    input: UpdateShipmentInput,
    signal?: AbortSignal,
  ) {
    await applySimulation('write', signal)
    const idx = store.shipments.findIndex((s) => s.id === id)
    if (idx < 0) notFound('[MOCK 404] Shipment not found.')
    const current = store.shipments[idx]

    const originNodeId = input.originNodeId ?? current.originNodeId
    const destinationNodeId =
      input.destinationNodeId ?? current.destinationNodeId
    if (originNodeId === destinationNodeId) {
      badRequest('Origin and destination locations must be different.')
    }

    const n20 = input.containers20ft ?? current.containers20ft
    const n40 = input.containers40ft ?? current.containers40ft
    if (
      !Number.isInteger(n20) ||
      !Number.isInteger(n40) ||
      n20 < 0 ||
      n40 < 0 ||
      n20 > POSTGRES_INTEGER_MAX ||
      n40 > POSTGRES_INTEGER_MAX ||
      n20 + n40 <= 0
    ) {
      badRequest('At least one valid 20 ft or 40 ft container is required.')
    }

    const readyAt = input.readyAt ?? current.readyAt
    const cutoffAt = input.cutoffAt ?? current.cutoffAt
    if (new Date(cutoffAt).getTime() <= new Date(readyAt).getTime()) {
      badRequest('cutoffAt must be later than readyAt.')
    }

    const origin = store.locations.find((l) => l.id === originNodeId)
    const dest = store.locations.find((l) => l.id === destinationNodeId)
    if (!origin) notFound('[MOCK 404] Origin location not found.')
    if (!dest) notFound('[MOCK 404] Destination location not found.')

    const updated: ShipmentRecord = {
      ...current,
      referenceCode:
        input.referenceCode !== undefined
          ? input.referenceCode?.trim() || null
          : current.referenceCode,
      originNodeId,
      destinationNodeId,
      originNode: toLocationSummary(origin),
      destinationNode: toLocationSummary(dest),
      containers20ft: n20,
      containers40ft: n40,
      containerCount: n20 + n40,
      teuTotal: n20 + 2 * n40,
      readyAt,
      cutoffAt,
      dataLabel: input.dataLabel ?? current.dataLabel,
      sourceName:
        input.sourceName !== undefined
          ? input.sourceName.trim()
          : current.sourceName,
      sourceUrl:
        input.sourceUrl !== undefined ? input.sourceUrl : current.sourceUrl,
      sourceRetrievedAt:
        input.sourceRetrievedAt !== undefined
          ? input.sourceRetrievedAt
          : current.sourceRetrievedAt,
      updatedAt: new Date().toISOString(),
    }
    store.shipments[idx] = updated
    return structuredClone(updated)
  },

  async deleteShipment(id: string, signal?: AbortSignal) {
    await applySimulation('write', signal)
    if (!store.shipments.some((s) => s.id === id)) {
      notFound('[MOCK 404] Shipment not found.')
    }
    // Simulate FK conflict for the first seeded mock shipment so 409 Delete UI can be tested.
    if (id === '00000000-0000-4000-8000-000000003001') {
      conflict(
        '[MOCK 409] Shipment is referenced by a simulated plan/EIR and cannot be deleted (mô phỏng xung đột 409).',
      )
    }
    store.shipments = store.shipments.filter((s) => s.id !== id)
  },

  async importExcelWorkbook(file: File, dryRun: boolean, signal?: AbortSignal) {
    await applySimulation('write', signal)
    if (!file.name.toLowerCase().endsWith('.xlsx')) {
      badRequest('Only .xlsx files are accepted.')
    }
    if (file.size === 0 || file.size > 5 * 1024 * 1024) {
      throw new ApiClientError({
        kind: 'http',
        statusCode: 413,
        message: 'Uploaded file exceeds 5 MiB or is empty.',
      })
    }

    // UI-only simulation response; does NOT parse XLSX or claim Backend ExcelJS validation.
    return {
      dryRun,
      status: dryRun ? 'validated' : 'imported',
      rowCounts: {
        Locations: 0,
        Routes: 0,
        Tariffs: 0,
        Shipments: 1,
      },
      totalRows: 1,
      errors: [],
    } satisfies ExcelImportSuccessResponse
  },

  async listEirDocuments(signal?: AbortSignal) {
    const { returnEmpty } = await applySimulation('read', signal)
    if (returnEmpty) return []
    return structuredClone(store.eirDocuments)
  },

  async loadEirFixtureScenario(
    scenario: MockEirScenarioKey,
    signal?: AbortSignal,
  ) {
    await applySimulation('write', signal)
    if (scenario === 'engine_unavailable') {
      throw new ApiClientError({
        kind: 'http',
        statusCode: 503,
        code: 'OCR_ENGINE_UNAVAILABLE',
        message: 'Engine OCR cho ảnh/PDF scan chưa được cài (extra [ocr]).',
      })
    }
    const template = structuredClone(MOCK_EIR_DOCUMENTS[scenario])
    const existingIdx = store.eirDocuments.findIndex(
      (doc) => doc.id === template.id,
    )
    if (existingIdx >= 0) {
      store.eirDocuments[existingIdx] = template
    } else {
      store.eirDocuments.unshift(template)
    }
    return structuredClone(template)
  },

  async validateEirRecord(
    eirId: string,
    page: number,
    fields: EirExtractedFields,
    signal?: AbortSignal,
  ) {
    await applySimulation('write', signal)
    const doc = store.eirDocuments.find((item) => item.id === eirId)
    if (!doc) {
      notFound('[MOCK 404] EIR document not found.')
    }
    const record = doc.extract.records.find((r) => r.page === page)
    if (!record) {
      notFound('[MOCK 404] EIR page record not found.')
    }
    const validated = validateEirFieldsMock(fields)
    record.extracted_fields = structuredClone(fields)
    record.validation_errors = validated.validation_errors
    record.suggestions = validated.suggestions
    record.can_confirm = validated.can_confirm
    const errorFields = new Set(validated.validation_errors.map((e) => e.field))
    const lowConfidenceFields = Object.entries(record.confidence_by_field)
      .filter(([, score]) => score < 0.8)
      .map(([field]) => field)
    record.needs_review_fields = Array.from(
      new Set([...errorFields, ...lowConfidenceFields]),
    )
    return structuredClone(validated)
  },

  async decideEirRecord(
    eirId: string,
    page: number,
    decision: 'confirmed' | 'rejected',
    options?: { shipmentId?: string | null; reason?: string | null },
    signal?: AbortSignal,
  ) {
    await applySimulation('write', signal)
    const doc = store.eirDocuments.find((item) => item.id === eirId)
    if (!doc) {
      notFound('[MOCK 404] EIR document not found.')
    }
    const record = doc.extract.records.find((r) => r.page === page)
    if (!record) {
      notFound('[MOCK 404] EIR page record not found.')
    }
    if (
      decision === 'confirmed' &&
      (!record.can_confirm ||
        record.validation_errors.some((e) => e.blocking))
    ) {
      throw new ApiClientError({
        kind: 'http',
        statusCode: 422,
        code: 'EIR_BLOCKING_ERRORS',
        message:
          'Không thể xác nhận bản ghi EIR khi còn lỗi blocking (can_confirm = false).',
      })
    }
    record.status = decision
    doc.shipmentId =
      options?.shipmentId !== undefined ? options.shipmentId : doc.shipmentId
    if (decision === 'confirmed') {
      doc.confirmedAt = new Date().toISOString()
      doc.rejectionReason = null
    } else {
      doc.confirmedAt = null
      doc.rejectionReason = options?.reason?.trim() || null
    }
    return structuredClone(doc)
  },

  async listPlans(query: ListPlansQuery, signal?: AbortSignal) {
    const { returnEmpty } = await applySimulation('read', signal)
    if (returnEmpty) {
      return paginate([], query.page, query.limit)
    }
    const filtered = query.status
      ? store.plans.filter((p) => p.status === query.status)
      : store.plans
    const summaries = filtered.map((p) => ({
      id: p.id,
      basedOnPlanId: p.basedOnPlanId,
      status: p.status,
      objectiveMode: p.objectiveMode,
      riskBeta: p.riskBeta,
      emissionLimitKg: p.emissionLimitKg,
      windowStart: p.windowStart,
      windowEnd: p.windowEnd,
      randomSeed: p.randomSeed,
      solverVersion: p.solverVersion,
      totalCostVnd: p.totalCostVnd,
      totalCo2eKg: p.totalCo2eKg,
      createdAt: p.createdAt,
      updatedAt: p.updatedAt,
    }))
    return paginate(summaries, query.page, query.limit)
  },

  async getPlanDetail(id: string, signal?: AbortSignal) {
    await applySimulation('read', signal)
    const found = store.plans.find((p) => p.id === id)
    if (!found) {
      notFound('[MOCK 404] Plan not found.')
    }
    return structuredClone(found)
  },

  async listPlanAllocations(
    id: string,
    query: ListPlanAllocationsQuery,
    signal?: AbortSignal,
  ) {
    await applySimulation('read', signal)
    const found = store.plans.find((p) => p.id === id)
    if (!found) {
      notFound('[MOCK 404] Plan not found.')
    }
    return paginate(structuredClone(found.assignments), query.page, query.limit)
  },

  async createWeeklyPlan(
    _payload: CreatePlanDraftPayload,
    signal?: AbortSignal,
  ) {
    await applySimulation('write', signal)
    throw new ApiClientError({
      kind: 'http',
      statusCode: 501,
      code: 'MOCK_MILP_NOT_SIMULATED',
      message:
        'MockDataService không chạy thuật toán MILP giả cho tập lô hàng tùy chọn (services/optimizer/milp.py đang là stub). Hãy dùng chế độ "Xem trạng thái / kết quả mẫu cố định" để kiểm thử UI.',
    })
  },

  async loadMockPlanScenario(
    scenario: MockPlanScenarioKey,
    signal?: AbortSignal,
  ) {
    await applySimulation('write', signal)
    const template = structuredClone(MOCK_PLAN_DETAIL_RESPONSES[scenario])
    const idx = store.plans.findIndex((p) => p.id === template.id)
    if (idx >= 0) {
      store.plans[idx] = template
    } else {
      store.plans.unshift(template)
    }
    return structuredClone(template)
  },

  async updateMockAllocationLocks(change: MockAllocationLockChange, signal?: AbortSignal) {
    await applySimulation('write', signal)
    signal?.throwIfAborted()
    const { draft, allocation, locked } = change
    if (allocation.planId !== draft.planId) {
      badRequest('Bản nháp khóa và phân bổ phải thuộc cùng một kế hoạch Mock.')
    }
    const plan = store.plans.find((item) => item.id === draft.planId)
    if (!plan) notFound('Không tìm thấy kế hoạch trong Mock Data.')
    if (!hasLockableMockPlanStatus(plan.status)) {
      conflict('Kế hoạch Mock chưa có kết quả phân bổ khả thi để khóa.')
    }

    const shipmentAllocations = plan.assignments.filter((row) => row.shipmentId === allocation.shipmentId)
    const [assignment] = shipmentAllocations
    if (shipmentAllocations.length !== 1 ||
        assignment.id !== allocation.allocationId ||
        assignment.mode !== allocation.mode ||
        assignment.bargeTripId !== allocation.bargeTripId ||
        !hasCompleteAllocationChoice(assignment)) {
      badRequest('Lô, phương án hoặc chuyến sà lan không khớp phân bổ của kế hoạch Mock.')
    }

    const lockedIds = new Set(draft.lockedAllocationIds)
    if ([...lockedIds].some((id) => !plan.assignments.some((row) => row.id === id))) {
      badRequest('Bản nháp chứa phân bổ ngoài kế hoạch Mock đang chọn.')
    }
    if (locked) lockedIds.add(assignment.id)
    else lockedIds.delete(assignment.id)
    return { planId: plan.id, lockedAllocationIds: [...lockedIds] }
  },

  async getPlanComparisonBaselines(planId: string, signal?: AbortSignal) {
    const { returnEmpty } = await applySimulation('read', signal)
    if (returnEmpty) return null
    const found = MOCK_F7_COMPARISONS[planId]
    return found ? structuredClone(found) : null
  },
}
