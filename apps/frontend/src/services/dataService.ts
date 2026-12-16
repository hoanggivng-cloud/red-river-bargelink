import type { PaginatedResponse } from '../api/client'
import type {
  CreateLocationInput,
  CreateRouteInput,
  CreateTariffInput,
  ListLocationsQuery,
  ListRoutesQuery,
  ListTariffsQuery,
  LocationRecord,
  RouteRecord,
  TariffRecord,
  UpdateLocationInput,
  UpdateRouteInput,
  UpdateTariffInput,
} from '../types/catalog'
import type {
  EirDocumentItem,
  EirExtractedFields,
  EirValidateResponse,
  MockEirScenarioKey,
} from '../types/eir'
import type { F7BaselineResponse } from '../types/comparison'
import type {
  CreatePlanDraftPayload,
  MockAllocationLockChange,
  MockAllocationLockDraft,
  MockPlanScenarioKey,
  PlanAssignmentRecord,
  PlanDetailRecord,
  PlanSummaryRecord,
} from '../types/planning'
import type {
  ListPlanAllocationsQuery,
  ListPlansQuery,
} from '../api/plans'
import type {
  CreateShipmentInput,
  ExcelImportSuccessResponse,
  ListShipmentsQuery,
  ShipmentRecord,
  UpdateShipmentInput,
} from '../types/shipments'

export type DataMode = 'api' | 'mock'

export type MockSimulationBehavior = 'normal' | 'slow' | 'empty' | 'error'

export interface CatalogAndShipmentDataService {
  readonly mode: DataMode

  listLocations(
    query: ListLocationsQuery,
    signal?: AbortSignal,
  ): Promise<PaginatedResponse<LocationRecord>>
  listAllLocations(signal?: AbortSignal): Promise<LocationRecord[]>
  getLocation(id: string, signal?: AbortSignal): Promise<LocationRecord>
  createLocation(
    input: CreateLocationInput,
    signal?: AbortSignal,
  ): Promise<LocationRecord>
  updateLocation(
    id: string,
    input: UpdateLocationInput,
    signal?: AbortSignal,
  ): Promise<LocationRecord>
  deleteLocation(id: string, signal?: AbortSignal): Promise<void>

  listRoutes(
    query: ListRoutesQuery,
    signal?: AbortSignal,
  ): Promise<PaginatedResponse<RouteRecord>>
  listAllRoutes(signal?: AbortSignal): Promise<RouteRecord[]>
  getRoute(id: string, signal?: AbortSignal): Promise<RouteRecord>
  createRoute(
    input: CreateRouteInput,
    signal?: AbortSignal,
  ): Promise<RouteRecord>
  updateRoute(
    id: string,
    input: UpdateRouteInput,
    signal?: AbortSignal,
  ): Promise<RouteRecord>
  deleteRoute(id: string, signal?: AbortSignal): Promise<void>

  listTariffs(
    query: ListTariffsQuery,
    signal?: AbortSignal,
  ): Promise<PaginatedResponse<TariffRecord>>
  getTariff(id: string, signal?: AbortSignal): Promise<TariffRecord>
  createTariff(
    input: CreateTariffInput,
    signal?: AbortSignal,
  ): Promise<TariffRecord>
  updateTariff(
    id: string,
    input: UpdateTariffInput,
    signal?: AbortSignal,
  ): Promise<TariffRecord>
  deleteTariff(id: string, signal?: AbortSignal): Promise<void>

  listShipments(
    query: ListShipmentsQuery,
    signal?: AbortSignal,
  ): Promise<PaginatedResponse<ShipmentRecord>>
  getShipment(id: string, signal?: AbortSignal): Promise<ShipmentRecord>
  createShipment(
    input: CreateShipmentInput,
    signal?: AbortSignal,
  ): Promise<ShipmentRecord>
  updateShipment(
    id: string,
    input: UpdateShipmentInput,
    signal?: AbortSignal,
  ): Promise<ShipmentRecord>
  deleteShipment(id: string, signal?: AbortSignal): Promise<void>

  importExcelWorkbook(
    file: File,
    dryRun: boolean,
    signal?: AbortSignal,
  ): Promise<ExcelImportSuccessResponse>

  listEirDocuments(signal?: AbortSignal): Promise<EirDocumentItem[]>
  loadEirFixtureScenario(
    scenario: MockEirScenarioKey,
    signal?: AbortSignal,
  ): Promise<EirDocumentItem>
  validateEirRecord(
    eirId: string,
    page: number,
    fields: EirExtractedFields,
    signal?: AbortSignal,
    options?: { eventTimeConfirmed?: boolean },
  ): Promise<EirValidateResponse>
  decideEirRecord(
    eirId: string,
    page: number,
    decision: 'confirmed' | 'rejected',
    options?: {
      reviewSnapshot?: import('../types/eir').EirReviewSnapshot | null
      shipmentId?: string | null
      reason?: string | null
      editedFields?: EirExtractedFields
      allPages?: Array<{
        pageNumber: number
        editedFields: EirExtractedFields
        eventTimeConfirmed: boolean
        multiContainerResolved?: boolean
      }>
      eventTimeConfirmed?: boolean
      multiContainerResolved?: boolean
    },
    signal?: AbortSignal,
  ): Promise<EirDocumentItem>

  listPlans(
    query: ListPlansQuery,
    signal?: AbortSignal,
  ): Promise<PaginatedResponse<PlanSummaryRecord>>
  getPlanDetail(id: string, signal?: AbortSignal): Promise<PlanDetailRecord>
  listPlanAllocations(
    id: string,
    query: ListPlanAllocationsQuery,
    signal?: AbortSignal,
  ): Promise<PaginatedResponse<PlanAssignmentRecord>>
  createWeeklyPlan(
    payload: CreatePlanDraftPayload,
    signal?: AbortSignal,
  ): Promise<PlanSummaryRecord>
  loadMockPlanScenario(
    scenario: MockPlanScenarioKey,
    signal?: AbortSignal,
  ): Promise<PlanDetailRecord>
  updateMockAllocationLocks(
    change: MockAllocationLockChange,
    signal?: AbortSignal,
  ): Promise<MockAllocationLockDraft>
  getPlanComparisonBaselines(
    planId: string,
    signal?: AbortSignal,
  ): Promise<F7BaselineResponse | null>
}
