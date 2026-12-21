import { lazy, Suspense, useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { formatApiError, isAbortError } from '../api/client'
import { readSavedAllRoad } from '../api/savedAllRoad'
import {
  AlertCircleIcon,
  AnchorIcon,
  InfoIcon,
  RefreshIcon,
} from '../components/icons/AppIcons'
import { BargeCostAllocationPanel } from '../components/results/BargeCostAllocationPanel'
import { BargeGanttPanel } from '../components/results/BargeGanttPanel'
import { F1CatalogMapSection } from '../components/results/F1CatalogMapSection'
import { F6RouteListCard } from '../components/results/F6RouteListCard'
import { HybridAllocationView } from '../components/research/HybridAllocationView'
import { EntityIdPill } from '../components/ui/EntityIdPill'
import { KpiCard } from '../components/ui/KpiCard'
import { PageHeader } from '../components/ui/PageHeader'
import { SectionCard } from '../components/ui/SectionCard'
import { StateNotice } from '../components/ui/StateNotice'
import { StatusBadge, type BadgeTone } from '../components/ui/StatusBadge'
import {
  getComparisonHash,
  getHashQueryParam,
  getResultsHash,
  navigateToHash,
  type ResultsSourceQuery,
} from '../config/navigation'
import { useDataMode } from '../context/useDataMode'
import {
  BASE_CONTROL_PLAN_ID,
  getBaseControlResearchBundle,
} from '../data/baseControlResearchAdapter'
import type { LocationRecord } from '../types/catalog'
import {
  DOMAIN_DATA_STATUS_LABELS,
  OBJECTIVE_MODE_META,
  PLAN_LIFECYCLE_META,
  SOLVER_STATUS_META,
  type F6AllocationViewRecord,
  type F6PlanResultBundle,
  type PlanDetailRecord,
  type PlanStatus,
  type PlanSummaryRecord,
} from '../types/planning'
import type { ShipmentRecord } from '../types/shipments'
import { formatDateTimeVn, formatShortEntityId } from '../utils/formatters'
import {
  formatDecimalVi,
  formatKgCo2eValue,
  formatPercentVi,
  formatProbabilityPercent,
  formatTeu,
  formatVnd,
} from '../utils/numberFormat'
import {
  buildF6PlanBundle,
  fetchAllPaginated,
  formatPlanShortId,
  verifyPlanAllocations,
} from '../utils/planningHelpers'
import {
  buildF6GanttModel,
  buildF6MapModel,
  buildF6TripCapacitySummaries,
  computeF6PlanKpis,
  filterF6Allocations,
  type F6AllocationFilters,
  type F6MapModel,
} from '../utils/resultsViewHelpers'
import {
  buildF6FullRouteNetwork,
  isSegmentHighlighted,
  type F6AggregatedRouteSegment,
  type F6MapFilterState,
} from '../utils/f6FullRouteMap'
import { buildF6SavedAllRoad } from '../utils/f6SavedAllRoad'
import { getHybridResultsHash, parseHybridMode } from '../utils/hybridResearch'

const CorridorLeafletMap = lazy(
  () => import('../components/results/CorridorLeafletMap'),
)
const PlanReportDialog = lazy(() => import('../components/results/PlanReportDialog')
  .then(({ PlanReportDialog }) => ({ default: PlanReportDialog })))

const PLAN_STATUS_TONE: Record<PlanStatus, BadgeTone> = {
  queued: 'info',
  running: 'info',
  succeeded: 'success',
  feasible: 'warning',
  infeasible: 'danger',
  timed_out: 'warning',
  failed: 'danger',
}

function parseSourceParam(raw: string | null): ResultsSourceQuery | null {
  if (raw === 'mock' || raw === 'research' || raw === 'api') return raw
  return null
}

function formatTripCapSummaryList(
  trips: ReturnType<typeof buildF6TripCapacitySummaries>,
): string {
  if (trips.length === 0) return 'Không dùng sà lan'
  return trips
    .map((t) =>
      t.utilizationPercent !== null
        ? `${t.code}: ${t.usedTeu}/${t.capacityTeu} TEU`
        : `${t.code}: tải ${formatTeu(t.usedTeu, 'chưa rõ')}, sức chứa ${formatTeu(t.capacityTeu, 'chưa có dữ liệu')}`,
    )
    .join(' · ')
}

function subscribeToHash(onChange: () => void) {
  window.addEventListener('hashchange', onChange)
  return () => window.removeEventListener('hashchange', onChange)
}

function readHash() {
  return typeof window === 'undefined' ? '' : window.location.hash
}

/** F6 Hybrid research allocation: verified offline evidence only, no plan or API state. */
function HybridResultsPage({ hash }: { hash: string }) {
  return (
    <div className="page-stack">
      <PageHeader
        title="Kết quả vận chuyển · Nghiên cứu Hybrid"
        subtitle="Phân bổ từng lô của một kịch bản Hybrid do solver TV1 quyết định, đã đối soát với bằng chứng TV1."
        stageLabel="Nghiên cứu offline"
        stageTone="info"
        actions={
          <button type="button" className="btn btn--secondary" onClick={() => navigateToHash('#/results')}>
            Kết quả kế hoạch
          </button>
        }
      />
      <HybridAllocationView
        requestedScenarioId={getHashQueryParam(hash, 'scenario')}
        requestedMode={parseHybridMode(getHashQueryParam(hash, 'mode'))}
      />
    </div>
  )
}

export function ResultsPage() {
  const hash = useSyncExternalStore(subscribeToHash, readHash, readHash)
  return getHashQueryParam(hash, 'view') === 'hybrid' ? <HybridResultsPage hash={hash} /> : <PlanResultsPage hash={hash} />
}

function PlanResultsPage({ hash }: { hash: string }) {
  const { dataService, dataMode, mockSimulation, mockVersion } = useDataMode()
  const [hashState, setHashState] = useState<{
    planId: string
    source: ResultsSourceQuery | null
  }>(() => ({
    planId: getHashQueryParam(window.location.hash, 'planId') ?? '',
    source: parseSourceParam(getHashQueryParam(window.location.hash, 'source')),
  }))
  const [reloadTick, setReloadTick] = useState(0)
  const [openReportScope, setOpenReportScope] = useState<string | null>(null)

  const [loadedPlans, setPlans] = useState<PlanSummaryRecord[]>([])
  const [plansMeta, setPlansMeta] = useState<{
    totalAvailable: number
    truncated: boolean
  }>({ totalAvailable: 0, truncated: false })
  const [lookups, setLookups] = useState<{
    key: string
    shipments: ShipmentRecord[]
    locations: LocationRecord[]
    locationsError: string | null
    warnings: string[]
  } | null>(null)
  const [listError, setListError] = useState<{
    key: string
    title: string
    message: string
  } | null>(null)
  const [loadedListKey, setLoadedListKey] = useState('')

  const [loadedDetail, setLoadedDetail] = useState<{
    key: string
    detail: PlanDetailRecord
    origin: 'real_read_api' | 'mock_ui_shape_only'
    allocationWarning: string | null
  } | null>(null)
  const [detailError, setDetailError] = useState<{
    key: string
    title: string
    message: string
  } | null>(null)
  const [loadedDetailKey, setLoadedDetailKey] = useState('')

  // F6 interactive sync state (scoped to currently viewed plan key)
  const [filtersState, setFiltersState] = useState<{
    scopeKey: string
    filters: F6AllocationFilters
  }>({
    scopeKey: '',
    filters: { search: '', originCode: 'all', mode: 'all', tripId: 'all' },
  })
  const [selectionState, setSelectionState] = useState<{
    scopeKey: string
    shipmentIds: string[]
    nodeCode: string | null
    segmentId: string | null
  }>({
    scopeKey: '',
    shipmentIds: [],
    nodeCode: null,
    segmentId: null,
  })
  const [mapFilterState, setMapFilterState] = useState<{
    scopeKey: string
    filter: F6MapFilterState
  }>({
    scopeKey: '',
    filter: { kind: 'all' },
  })
  const [isMapExpanded, setIsMapExpanded] = useState(false)

  useEffect(() => {
    const handleHashChange = () => {
      setHashState({
        planId: getHashQueryParam(window.location.hash, 'planId') ?? '',
        source: parseSourceParam(
          getHashQueryParam(window.location.hash, 'source'),
        ),
      })
    }
    window.addEventListener('hashchange', handleHashChange)
    return () => window.removeEventListener('hashchange', handleHashChange)
  }, [])

  const listDepsKey = `${dataMode}-${mockSimulation}-${mockVersion}-${reloadTick}`
  const loadingList = loadedListKey !== listDepsKey
  const plans = loadingList ? [] : loadedPlans
  const currentLookups = lookups?.key === listDepsKey ? lookups : null

  useEffect(() => {
    const controller = new AbortController()
    fetchAllPaginated(
      (page, sig) => dataService.listPlans({ page, limit: 50 }, sig),
      controller.signal,
    )
      .then((planPage) => {
        if (controller.signal.aborted) return
        setPlans(planPage.items)
        setPlansMeta({
          totalAvailable: planPage.totalAvailable,
          truncated: planPage.truncated,
        })
        setListError(null)
        setLoadedListKey(listDepsKey)
      })
      .catch((error: unknown) => {
        if (isAbortError(error) || controller.signal.aborted) return
        const formatted = formatApiError(error)
        setPlans([])
        setPlansMeta({ totalAvailable: 0, truncated: false })
        setListError({
          key: listDepsKey,
          title: formatted.title,
          message: formatted.message,
        })
        setLoadedListKey(listDepsKey)
      })

    Promise.allSettled([
      dataMode === 'mock'
        ? fetchAllPaginated(
            (page, sig) => dataService.listShipments({ page, limit: 100 }, sig),
            controller.signal,
          )
        : Promise.resolve(null),
      dataService.listAllLocations(controller.signal),
    ]).then(([shipmentPage, locations]) => {
      if (controller.signal.aborted) return
      const warnings = []
      if (shipmentPage.status === 'rejected') {
        warnings.push(`Không tải được danh sách lô hàng. ${formatApiError(shipmentPage.reason).message}`)
      } else if (shipmentPage.value?.truncated) {
        warnings.push('Danh sách lô hàng tra cứu chưa được tải hết.')
      }
      if (locations.status === 'rejected') {
        warnings.push(`Không tải được danh mục địa điểm. ${formatApiError(locations.reason).message}`)
      }
      setLookups({
        key: listDepsKey,
        shipments: shipmentPage.status === 'fulfilled' ? shipmentPage.value?.items ?? [] : [],
        locations: locations.status === 'fulfilled' ? locations.value : [],
        locationsError: locations.status === 'rejected' ? formatApiError(locations.reason).message : null,
        warnings,
      })
    })

    return () => controller.abort()
  }, [dataMode, dataService, listDepsKey])

  const isResearchSelected =
    dataMode === 'mock' &&
    hashState.source === 'research' &&
    (!hashState.planId || hashState.planId === BASE_CONTROL_PLAN_ID)

  const foreignSourceBlocked =
    !isResearchSelected && hashState.source !== null && hashState.source !== dataMode

  const researchResult = useMemo(
    () => isResearchSelected ? getBaseControlResearchBundle() : null,
    [isResearchSelected],
  )

  const effectiveServicePlanId =
    isResearchSelected || foreignSourceBlocked
      ? ''
      : hashState.planId || plans[0]?.id || ''

  const detailDepsKey = effectiveServicePlanId
    ? `${dataMode}-${mockSimulation}-${mockVersion}-${effectiveServicePlanId}-${reloadTick}`
    : ''
  const loadingDetail =
    !isResearchSelected &&
    Boolean(effectiveServicePlanId) &&
    loadedDetailKey !== detailDepsKey

  useEffect(() => {
    if (!effectiveServicePlanId || isResearchSelected) return
    const controller = new AbortController()
    const currentOrigin: 'real_read_api' | 'mock_ui_shape_only' =
      dataMode === 'api' ? 'real_read_api' : 'mock_ui_shape_only'

    Promise.allSettled([
      dataService.getPlanDetail(effectiveServicePlanId, controller.signal),
      fetchAllPaginated(
        (page, sig) =>
          dataService.listPlanAllocations(
            effectiveServicePlanId,
            { page, limit: 100 },
            sig,
          ),
        controller.signal,
      ),
    ])
      .then(([detailResult, allocationsResult]) => {
        if (controller.signal.aborted) return
        if (detailResult.status === 'rejected') throw detailResult.reason
        const detail = detailResult.value
        let allocationWarning: string | null = null
        if (allocationsResult.status === 'rejected') {
          allocationWarning = formatApiError(allocationsResult.reason).message
        } else {
          verifyPlanAllocations(detail, allocationsResult.value)
          if (allocationsResult.value.truncated) {
            allocationWarning = 'Chưa tải hết các trang từ API danh sách phân bổ.'
          }
        }

        setLoadedDetail({
          key: detailDepsKey,
          detail,
          origin: currentOrigin,
          allocationWarning,
        })
        setDetailError(null)
        setLoadedDetailKey(detailDepsKey)
      })
      .catch((error: unknown) => {
        if (isAbortError(error) || controller.signal.aborted) return
        const formatted = formatApiError(error)
        setLoadedDetail(null)
        setDetailError({
          key: detailDepsKey,
          title: formatted.title,
          message: formatted.message,
        })
        setLoadedDetailKey(detailDepsKey)
      })

    return () => controller.abort()
  }, [dataMode, dataService, detailDepsKey, effectiveServicePlanId, isResearchSelected])

  const activeListError =
    !isResearchSelected && listError?.key === listDepsKey ? listError : null
  const activeDetailError =
    !isResearchSelected && detailError?.key === detailDepsKey
      ? detailError
      : null
  const activePlanDetail =
    !isResearchSelected && loadedDetail?.key === detailDepsKey
      ? loadedDetail.detail
      : null

  const milpBundle: F6PlanResultBundle | null = useMemo(() => {
    if (researchResult) return researchResult.bundle
    return activePlanDetail && loadedDetail
      ? buildF6PlanBundle(activePlanDetail, currentLookups?.shipments ?? [], loadedDetail.origin)
      : null
  }, [activePlanDetail, currentLookups?.shipments, loadedDetail, researchResult])
  const isPersistedResearchPlan = activePlanDetail?.inputSnapshot.snapshotVersion === 'research-planning.v1'
  const canViewAllRoad = !!(isPersistedResearchPlan && milpBundle?.dataOrigin === 'real_read_api')
  const showAllRoad = canViewAllRoad && getHashQueryParam(hash, 'reference') === 'all-road'
  const [allRoad, setAllRoad] = useState<{
    plan: PlanDetailRecord
    bundle: F6PlanResultBundle | null
    message: string
  } | null>(null)

  useEffect(() => {
    if (!showAllRoad || !activePlanDetail || !milpBundle) return
    const controller = new AbortController()
    const plan = activePlanDetail
    readSavedAllRoad(plan.id, controller.signal).then(response => {
      if (controller.signal.aborted) return
      if (response.status !== 'AVAILABLE') {
        const message = {
          DISABLED: 'Đọc đối chứng ALL_ROAD đang tắt.',
          NOT_COMPUTED: 'Kế hoạch này chưa có đối chứng ALL_ROAD đã lưu.',
          MISSING_DATA: 'Thiếu dữ liệu để đọc đối chứng của kế hoạch này.',
        }[response.status]
        setAllRoad({ plan, bundle: null, message })
        return
      }
      setAllRoad({ plan, bundle: buildF6SavedAllRoad(response, plan, milpBundle), message: '' })
    }).catch((error: unknown) => {
      if (!controller.signal.aborted && !isAbortError(error)) {
        setAllRoad({ plan, bundle: null, message: formatApiError(error).message })
      }
    })
    return () => controller.abort()
  }, [activePlanDetail, milpBundle, showAllRoad])

  const currentAllRoad = allRoad?.plan === activePlanDetail ? allRoad : null
  const f6Bundle = showAllRoad ? currentAllRoad?.bundle ?? null : milpBundle
  const setMapReference = (reference: 'milp' | 'all-road') => {
    if (!activePlanDetail || showAllRoad === (reference === 'all-road')) return
    setAllRoad(null)
    setOpenReportScope(null)
    const resultsHash = getResultsHash(activePlanDetail.id, 'api')
    navigateToHash(reference === 'all-road' ? `${resultsHash}&reference=all-road` : resultsHash)
  }

  const currentPlanScopeKey = f6Bundle
    ? `${f6Bundle.dataOrigin}:${f6Bundle.planId}:${mockVersion}${showAllRoad ? ':all-road' : ''}`
    : ''
  const reportScope = f6Bundle && !showAllRoad && !loadingDetail && !activeDetailError
    ? JSON.stringify([currentPlanScopeKey, detailDepsKey])
    : null

  const activeFilters: F6AllocationFilters =
    filtersState.scopeKey === currentPlanScopeKey
      ? filtersState.filters
      : { search: '', originCode: 'all', mode: 'all', tripId: 'all' }

  const updateFilters = (patch: Partial<F6AllocationFilters>) => {
    setFiltersState({
      scopeKey: currentPlanScopeKey,
      filters: { ...activeFilters, ...patch },
    })
  }

  const activeSelection = useMemo(
    () =>
      selectionState.scopeKey === currentPlanScopeKey
        ? selectionState
        : { scopeKey: currentPlanScopeKey, shipmentIds: [], nodeCode: null, segmentId: null },
    [selectionState, currentPlanScopeKey],
  )

  const activeMapFilter: F6MapFilterState = useMemo(
    () =>
      mapFilterState.scopeKey === currentPlanScopeKey
        ? mapFilterState.filter
        : { kind: 'all' },
    [mapFilterState, currentPlanScopeKey],
  )

  const updateMapFilter = (next: F6MapFilterState) => {
    setMapFilterState({ scopeKey: currentPlanScopeKey, filter: next })
    setSelectionState({
      scopeKey: currentPlanScopeKey,
      shipmentIds: [],
      nodeCode: null,
      segmentId: null,
    })
  }

  const kpis = f6Bundle ? computeF6PlanKpis(f6Bundle) : null
  const tripSummaries = f6Bundle ? buildF6TripCapacitySummaries(f6Bundle) : []
  const ganttModel = f6Bundle
    ? buildF6GanttModel(f6Bundle, tripSummaries)
    : {
        hasScheduledTrips: false,
        axisStartIso: null,
        axisEndIso: null,
        scheduledBars: [],
        unscheduledTrips: [],
        shipmentWindows: [],
      }

  const mapModel = useMemo<F6MapModel>(() => {
    if (!f6Bundle) {
      return { nodes: [], schematicLegs: [], endpointsByAllocationId: new Map(), geometryAvailable: false, geometryNotice: '' }
    }
    const model = buildF6MapModel(f6Bundle, currentLookups?.locations ?? [])
    if (!showAllRoad) return model
    return {
      ...model,
      nodes: model.nodes.filter(node => node.linkedShipmentIds.length > 0),
      schematicLegs: [],
      geometryNotice: 'Tuyến xe tải hiển thị theo hình học OSM có sẵn.',
    }
  }, [f6Bundle, currentLookups?.locations, showAllRoad])

  const fullRouteNetwork = useMemo(
    () => (f6Bundle ? buildF6FullRouteNetwork(f6Bundle, mapModel, showAllRoad) : null),
    [f6Bundle, mapModel, showAllRoad],
  )

  const selectedSegment: F6AggregatedRouteSegment | null =
    fullRouteNetwork && activeSelection.segmentId
      ? (fullRouteNetwork.segments.find((s) => s.id === activeSelection.segmentId) ?? null)
      : null

  const visibleSegmentsInPanel = useMemo(() => {
    if (!fullRouteNetwork) return []
    if (activeSelection.shipmentIds.length > 0) {
      return fullRouteNetwork.segments.filter((s) =>
        s.shipmentIds.some((id) => activeSelection.shipmentIds.includes(id)),
      )
    }
    if (activeMapFilter.kind === 'none') return []
    return fullRouteNetwork.segments.filter((s) =>
      isSegmentHighlighted(s, activeMapFilter, null, null),
    )
  }, [fullRouteNetwork, activeMapFilter, activeSelection.shipmentIds])

  const filteredAllocations = f6Bundle
    ? filterF6Allocations(f6Bundle.allocations, activeFilters)
    : []

  const selectedAllocations: F6AllocationViewRecord[] = useMemo(
    () =>
      f6Bundle && activeSelection.shipmentIds.length > 0
        ? f6Bundle.allocations.filter((a) =>
            activeSelection.shipmentIds.includes(a.shipmentId),
          )
        : [],
    [f6Bundle, activeSelection.shipmentIds],
  )

  const selectedAllocation: F6AllocationViewRecord | null =
    selectedAllocations.length === 1 ? selectedAllocations[0] : null

  const selectedAllocationEndpoints = selectedAllocation
    ? mapModel.endpointsByAllocationId.get(selectedAllocation.allocationId)
    : null
  const missingJourneyNodes = selectedAllocationEndpoints && (
    !selectedAllocationEndpoints.originCode ||
    (selectedAllocation?.mode === 'truck'
      ? !selectedAllocationEndpoints.truckDestCode
      : !selectedAllocationEndpoints.icdGateCode || !selectedAllocationEndpoints.icdBerthCode ||
        !selectedAllocationEndpoints.bargeDestCode)
  )

  const selectedNode =
    activeSelection.nodeCode
      ? (mapModel.nodes.find((n) => n.code === activeSelection.nodeCode) ?? null)
      : null

  const originFilterOptions = f6Bundle
    ? Array.from(
        new Set(
          f6Bundle.allocations
            .map((a) => a.originNode?.code)
            .filter((code): code is string => Boolean(code)),
        ),
      ).sort()
    : []

  const selectValue = isResearchSelected
    ? `research:${BASE_CONTROL_PLAN_ID}`
    : effectiveServicePlanId
      ? `${dataMode === 'api' ? 'api' : 'mock'}:${effectiveServicePlanId}`
      : ''

  const handleToggleShipmentSelection = (shipmentId: string) => {
    const exists = activeSelection.shipmentIds.includes(shipmentId)
    const nextIds = exists
      ? activeSelection.shipmentIds.filter((id) => id !== shipmentId)
      : [...activeSelection.shipmentIds, shipmentId]
    setSelectionState({
      scopeKey: currentPlanScopeKey,
      shipmentIds: nextIds,
      nodeCode: null,
      segmentId: null,
    })
    if (nextIds.length === 0) {
      setMapFilterState({ scopeKey: currentPlanScopeKey, filter: { kind: 'none' } })
    }
  }

  const handleToggleFilteredShipments = () => {
    if (filteredAllocations.length === 0) return
    const filteredIds = filteredAllocations.map((a) => a.shipmentId)
    const allFilteredSelected = filteredIds.every((id) =>
      activeSelection.shipmentIds.includes(id),
    )
    const nextIds = allFilteredSelected
      ? activeSelection.shipmentIds.filter((id) => !filteredIds.includes(id))
      : Array.from(new Set([...activeSelection.shipmentIds, ...filteredIds]))
    setSelectionState({
      scopeKey: currentPlanScopeKey,
      shipmentIds: nextIds,
      nodeCode: null,
      segmentId: null,
    })
    if (nextIds.length === 0) {
      setMapFilterState({ scopeKey: currentPlanScopeKey, filter: { kind: 'none' } })
    }
  }

  const handleSelectShipment = (shipmentId: string) => {
    const isSoleSelected =
      activeSelection.shipmentIds.length === 1 &&
      activeSelection.shipmentIds[0] === shipmentId
    const nextIds = isSoleSelected ? [] : [shipmentId]
    setSelectionState({
      scopeKey: currentPlanScopeKey,
      shipmentIds: nextIds,
      nodeCode: null,
      segmentId: null,
    })
    if (nextIds.length === 0) {
      setMapFilterState({ scopeKey: currentPlanScopeKey, filter: { kind: 'none' } })
    }
  }

  const handleSelectNode = (nodeCode: string | null) => {
    setSelectionState({
      scopeKey: currentPlanScopeKey,
      shipmentIds: [],
      nodeCode,
      segmentId: null,
    })
    if (nodeCode && nodeCode.startsWith('KCN')) {
      updateFilters({ originCode: nodeCode })
    } else if (!nodeCode) {
      updateFilters({ originCode: 'all' })
    }
  }

  const handleSelectSegment = (segmentId: string | null) => {
    setSelectionState({
      scopeKey: currentPlanScopeKey,
      shipmentIds: [],
      nodeCode: null,
      segmentId: activeSelection.segmentId === segmentId ? null : segmentId,
    })
  }

  const handleSelectTrip = (tripId: string | 'all' | 'none') => {
    updateFilters({ tripId })
    if (tripId === 'all' || tripId === 'none') {
      setSelectionState({
        scopeKey: currentPlanScopeKey,
        shipmentIds: [],
        nodeCode: null,
        segmentId: null,
      })
      return
    }
    const tripShipmentIds =
      f6Bundle?.allocations
        .filter((a) => a.bargeTripId === tripId)
        .map((a) => a.shipmentId) ?? []
    if (tripShipmentIds.length > 0) {
      setSelectionState({
        scopeKey: currentPlanScopeKey,
        shipmentIds: tripShipmentIds,
        nodeCode: null,
        segmentId: null,
      })
    }
  }

  return (
    <div className="page-stack">
      <PageHeader
        title="Kết quả vận tải"
        subtitle="Kết quả vận chuyển theo lô hàng, bản đồ hành lang và lịch trình chuyến sà lan."
        actions={
          <div className="action-row">
            <select
              className="field-select"
              aria-label="Chọn kế hoạch"
              value={selectValue}
              disabled={
                !isResearchSelected &&
                loadingList &&
                plans.length === 0 &&
                !hashState.planId
              }
              onChange={(e) => {
                setOpenReportScope(null)
                const raw = e.target.value
                if (!raw) {
                  window.location.hash = '#/results'
                  return
                }
                const sep = raw.indexOf(':')
                if (sep < 0) return
                const src = parseSourceParam(raw.slice(0, sep))
                const id = raw.slice(sep + 1)
                if (src && id) {
                  window.location.hash = getResultsHash(id, src)
                }
              }}
            >
              {foreignSourceBlocked && (
                <option value="">— Chọn kế hoạch theo nguồn hiện tại —</option>
              )}
              {dataMode === 'mock' && (
                <optgroup label="Bộ nghiên cứu · synthetic (16 lô)">
                  <option value={`research:${BASE_CONTROL_PLAN_ID}`}>
                    BASE CONTROL · {formatPlanShortId(BASE_CONTROL_PLAN_ID)} ·
                    OPTIMAL
                  </option>
                </optgroup>
              )}
              <optgroup
                label={
                  dataMode === 'api'
                    ? `Kế hoạch đã lưu (${plans.length}/${loadingList ? '…' : plansMeta.totalAvailable})`
                    : `Kế hoạch mô phỏng (${plans.length}/${loadingList ? '…' : plansMeta.totalAvailable})`
                }
              >
                {loadingList && plans.length === 0 && (
                  <option value="">Đang tải danh sách kế hoạch…</option>
                )}
                {!loadingList && !activeListError && plans.length === 0 && (
                  <option value="">Chưa có kế hoạch nào</option>
                )}
                {activeListError && !hashState.planId && (
                  <option value="">Không tải được danh sách kế hoạch</option>
                )}
                {!isResearchSelected &&
                  !foreignSourceBlocked &&
                  hashState.planId &&
                  !plans.some((p) => p.id === hashState.planId) && (
                    <option
                      value={`${dataMode === 'api' ? 'api' : 'mock'}:${hashState.planId}`}
                    >
                      Kế hoạch {formatPlanShortId(hashState.planId)} (theo URL)
                    </option>
                  )}
                {plans.map((p) => (
                  <option
                    key={p.id}
                    value={`${dataMode === 'api' ? 'api' : 'mock'}:${p.id}`}
                  >
                    Kế hoạch {formatPlanShortId(p.id)} ·{' '}
                    {PLAN_LIFECYCLE_META[p.status].label} ·{' '}
                    {OBJECTIVE_MODE_META[p.objectiveMode].shortLabel}
                  </option>
                ))}
              </optgroup>
            </select>
            <button
              type="button"
              className="btn btn--secondary"
              onClick={() => setReloadTick((t) => t + 1)}
              disabled={loadingList || loadingDetail}
            >
              <RefreshIcon
                size={14}
                className={loadingList || loadingDetail ? 'spin' : undefined}
              />
              <span>Tải lại</span>
            </button>
            <button
              type="button"
              className="btn btn--secondary"
              disabled={!milpBundle}
              onClick={() => {
                if (!milpBundle) return
                const targetSource: ResultsSourceQuery = isResearchSelected
                  ? 'research'
                  : dataMode === 'api'
                    ? 'api'
                    : 'mock'
                navigateToHash(
                  getComparisonHash(
                    isResearchSelected ? BASE_CONTROL_PLAN_ID : milpBundle.planId,
                    targetSource,
                  ),
                )
              }}
            >
              So sánh F7
            </button>
            <button
              type="button"
              className="btn btn--secondary"
              disabled={!reportScope}
              onClick={() => setOpenReportScope(reportScope)}
            >
              Xuất báo cáo
            </button>
            <button
              type="button"
              className="btn btn--secondary"
              onClick={() => {
                window.location.hash = '#/planning?tab=f5'
              }}
            >
              Quay lại F5
            </button>
            <button
              type="button"
              className="btn btn--secondary"
              onClick={() => navigateToHash(getHybridResultsHash())}
            >
              Nghiên cứu Hybrid
            </button>
          </div>
        }
      />

      {reportScope && openReportScope === reportScope && f6Bundle && (
        <Suspense fallback={<StateNotice kind="loading" title="Đang mở xuất báo cáo…" description="Đang tải giao diện F13." />}>
          <PlanReportDialog
            key={reportScope}
            bundle={f6Bundle}
            allocationWarning={isResearchSelected ? null : loadedDetail?.allocationWarning ?? null}
            onClose={() => setOpenReportScope(null)}
          />
        </Suspense>
      )}

      {foreignSourceBlocked && (
        <div className="f4-warning-box" role="alert">
          <AlertCircleIcon size={18} />
          <div className="page-stack">
            <div>
              <p className="f4-warning-box__title">
                Đường dẫn không khớp nguồn dữ liệu đang chọn
              </p>
              <p className="f4-warning-box__desc">
                Nguồn trong URL là <code>{hashState.source}</code>
                {hashState.planId && <> với Plan ID <code>{hashState.planId}</code></>}.
                Hãy chọn kế hoạch trong nguồn hiện tại hoặc đổi chế độ dữ liệu.
              </p>
            </div>
            {plans[0]?.id && (
              <div>
                <button
                  type="button"
                  className="btn btn--secondary btn--sm"
                  onClick={() => {
                    window.location.hash = getResultsHash(plans[0].id, dataMode)
                  }}
                >
                  Mở kế hoạch đầu tiên trong nguồn hiện tại
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {!isResearchSelected && (loadingList || loadingDetail) && (
        <StateNotice
          kind="loading"
          title="Đang tải dữ liệu kế hoạch F6…"
          description={
            dataMode === 'mock'
              ? 'Đang tải kế hoạch và tọa độ mô phỏng.'
              : 'Đang tải kế hoạch và các phân bổ đã lưu.'
          }
        />
      )}

      {!loadingList && activeListError && (
        <StateNotice
          kind="error"
          title={activeListError.title}
          description={activeListError.message}
          actionLabel="Thử lại"
          onAction={() => setReloadTick((t) => t + 1)}
        />
      )}

      {!loadingDetail && activeDetailError && (
        <StateNotice
          kind="error"
          title={activeDetailError.title}
          description={activeDetailError.message}
          actionLabel="Thử lại"
          onAction={() => setReloadTick((t) => t + 1)}
        />
      )}

      {!loadingList && !activeListError && !isResearchSelected && plansMeta.truncated && (
        <p role="status">Danh sách kế hoạch hiện chỉ hiển thị {plans.length}/{plansMeta.totalAvailable} mục.</p>
      )}

      {!loadingList &&
        !activeListError &&
        !loadingDetail &&
        !activeDetailError &&
        !foreignSourceBlocked &&
        !f6Bundle && (
          <StateNotice
            kind="empty"
            title="Chưa có kết quả kế hoạch"
            description="Khi có kế hoạch đã lưu, bạn có thể chọn ở danh sách phía trên. Để xem luồng thử nghiệm, mở mục Optimizer nghiên cứu trong Lập kế hoạch."
          />
        )}

      {dataMode === 'api' && !hashState.planId && !f6Bundle && (
        <F1CatalogMapSection
          state={
            !currentLookups
              ? { status: 'loading' }
              : currentLookups.locationsError
                ? { status: 'error', message: currentLookups.locationsError }
                : { status: 'ready', locations: currentLookups.locations }
          }
          onRetry={() => setReloadTick((t) => t + 1)}
        />
      )}

      {canViewAllRoad && !loadingDetail && !activeDetailError && (
        <div className="action-row" role="group" aria-label="Phương án hiển thị F6">
          <button type="button" aria-pressed={!showAllRoad}
            className={`btn btn--${showAllRoad ? 'secondary' : 'primary'}`}
            onClick={() => setMapReference('milp')}>Phương án MILP</button>
          <button type="button" aria-pressed={showAllRoad}
            className={`btn btn--${showAllRoad ? 'primary' : 'secondary'}`}
            onClick={() => setMapReference('all-road')}>Đối chứng ALL_ROAD</button>
        </div>
      )}
      {showAllRoad && !f6Bundle && (
        <StateNotice
          kind={currentAllRoad ? 'empty' : 'loading'}
          title={currentAllRoad ? 'Chưa thể mở đối chứng ALL_ROAD' : 'Đang đọc đối chứng ALL_ROAD đã lưu…'}
          description={currentAllRoad?.message ?? 'Đang đọc cache của kế hoạch đang xem.'}
          actionLabel={currentAllRoad ? 'Về phương án MILP' : undefined}
          onAction={currentAllRoad ? () => setMapReference('milp') : undefined}
        />
      )}

      {!loadingDetail &&
        !activeDetailError &&
        f6Bundle &&
        kpis && (
          <>
            {!isResearchSelected && loadedDetail?.allocationWarning && (
              <StateNotice
                kind="error"
                title="Chưa đối chiếu đầy đủ API danh sách phân bổ"
                description={`${loadedDetail.allocationWarning} Đang hiển thị phân bổ từ chi tiết của cùng kế hoạch.`}
                actionLabel="Thử lại"
                onAction={() => setReloadTick((t) => t + 1)}
              />
            )}
            {!isResearchSelected && currentLookups?.warnings.map((warning) => (
              <p key={warning} role="status">{warning}</p>
            ))}
            <div className="f6-summary-bar">
              <div className="f6-summary-cluster">
                <StatusBadge
                  tone={
                    f6Bundle.dataOrigin === 'real_read_api'
                      ? 'success'
                      : f6Bundle.dataOrigin === 'research_base_control'
                        ? 'info'
                        : 'warning'
                  }
                  dot
                >
                  {showAllRoad ? 'Đối chứng ALL_ROAD của kế hoạch đã lưu' : f6Bundle.dataOrigin === 'real_read_api'
                    ? 'Kế hoạch đã lưu'
                    : f6Bundle.dataOrigin === 'research_base_control'
                      ? 'Nghiên cứu TV1 (BASE CONTROL)'
                      : 'Mô phỏng · synthetic'}
                </StatusBadge>
                <span className="f6-summary-meta">
                  {f6Bundle.domainDataStatus === 'synthetic'
                    ? 'Dữ liệu: giả lập'
                    : DOMAIN_DATA_STATUS_LABELS[f6Bundle.domainDataStatus]}
                </span>
              </div>

              {!showAllRoad && <div className="f6-summary-cluster">
                <StatusBadge tone={PLAN_STATUS_TONE[f6Bundle.planStatus]} dot>
                  {PLAN_LIFECYCLE_META[f6Bundle.planStatus].label}
                </StatusBadge>
                <span className="f6-summary-meta">
                  {f6Bundle.solverStatus
                    ? SOLVER_STATUS_META[f6Bundle.solverStatus].label
                    : 'Chưa có solver'}
                  {' · '}
                  {OBJECTIVE_MODE_META[f6Bundle.objectiveMode].shortLabel}
                </span>
              </div>}
            </div>

            <div className="f6-kpi-grid">
              <KpiCard
                label="Tổng lô hàng"
                value={kpis.shipmentCount}
                unit="lô"
                accent="blue"
                hint={`${kpis.roadCount} đường bộ · ${kpis.bargeCount} đa phương thức${kpis.bargeSharePercent !== null ? ` (${formatPercentVi(kpis.bargeSharePercent, 0)})` : ''}`}
              />
              <KpiCard
                label="Container và TEU"
                value={kpis.teuTotal ?? '—'}
                unit="TEU"
                accent="navy"
                hint={
                  kpis.containers20ft !== null && kpis.containers40ft !== null
                    ? `${kpis.containerCount ?? '—'} cont (${kpis.containers20ft}×20ft · ${kpis.containers40ft}×40ft)`
                    : 'Thiếu dữ liệu container'
                }
              />
              <KpiCard
                label="Tổng chi phí vận tải"
                value={formatVnd(kpis.totalCostVnd)}
                accent="road"
                hint={showAllRoad ? 'Tổng chi phí từ cache đối chứng' : 'Tổng chi phí theo phạm vi kế hoạch'}
              />
              <KpiCard
                label="Tổng phát thải CO₂e"
                value={formatDecimalVi(kpis.totalCo2eKg) ?? 'Chưa có dữ liệu'}
                unit={formatDecimalVi(kpis.totalCo2eKg) !== null ? 'kgCO₂e' : undefined}
                accent="barge"
                hint={`Chuyến: ${formatTripCapSummaryList(tripSummaries)}`}
                hintTitle={formatTripCapSummaryList(tripSummaries)}
              />
            </div>

            <SectionCard
              title="Bản đồ hành lang vận tải"
              description={showAllRoad
                ? 'Đối chứng của cùng kế hoạch đã lưu. Bản đồ chỉ vẽ tuyến xe tải trực tiếp có hình học OSM.'
                : 'Toàn bộ hành trình xe tải (OSM) và sà lan từ các KCN Bắc Ninh → ICD Quế Võ → TC-HICT.'}
              headerRight={
                (selectedAllocations.length > 0 || selectedSegment || selectedNode || activeMapFilter.kind !== 'all') ? (
                  <button
                    type="button"
                    className="btn btn--secondary btn--sm"
                    onClick={() => updateMapFilter({ kind: 'all' })}
                  >
                    Hiển thị toàn bộ kế hoạch
                  </button>
                ) : (
                  <StatusBadge tone="neutral">
                    {mapModel.nodes.length} điểm WGS84
                  </StatusBadge>
                )
              }
            >
              {showAllRoad && !!fullRouteNetwork?.missingGeometryNotes.length && (
                <p role="status">
                  {fullRouteNetwork.missingGeometryNotes.join(' ')} Các lô này vẫn có trong bảng phân bổ.
                </p>
              )}
              {fullRouteNetwork && (
                <div className="f6-map-filters" role="region" aria-label="Bộ lọc tuyến bản đồ">
                  <div className="f6-map-filter-pills">
                    <button
                      type="button"
                      className={`btn btn--sm ${activeMapFilter.kind === 'all' && selectedAllocations.length === 0 && !selectedSegment ? 'btn--primary' : 'btn--secondary'}`}
                      onClick={() => updateMapFilter({ kind: 'all' })}
                    >
                      Toàn bộ ({fullRouteNetwork.totalLots} lô)
                    </button>
                    <button
                      type="button"
                      className={`btn btn--sm ${activeMapFilter.kind === 'truck' && selectedAllocations.length === 0 ? 'btn--primary' : 'btn--secondary'}`}
                      onClick={() => updateMapFilter({ kind: 'truck' })}
                    >
                      Xe tải trực tiếp ({fullRouteNetwork.roadLots})
                    </button>
                    {!showAllRoad && <button
                      type="button"
                      className={`btn btn--sm ${activeMapFilter.kind === 'barge' && selectedAllocations.length === 0 ? 'btn--primary' : 'btn--secondary'}`}
                      onClick={() => updateMapFilter({ kind: 'barge' })}
                    >
                      Kết hợp sà lan ({fullRouteNetwork.multimodalLots})
                    </button>}
                    {tripSummaries.map((trip) => (
                      <button
                        key={trip.tripId}
                        type="button"
                        className={`btn btn--sm ${activeMapFilter.kind === 'trip' && activeMapFilter.tripId === trip.tripId && selectedAllocations.length === 0 ? 'btn--primary' : 'btn--secondary'}`}
                        onClick={() => updateMapFilter({ kind: 'trip', tripId: trip.tripId })}
                      >
                        Chuyến {trip.code} ({trip.shipmentCount} lô · {trip.usedTeu ?? '—'} TEU)
                      </button>
                    ))}
                    <button
                      type="button"
                      className={`btn btn--sm ${activeMapFilter.kind === 'none' && selectedAllocations.length === 0 && !selectedSegment && !selectedNode ? 'btn--primary' : 'btn--secondary'}`}
                      onClick={() => updateMapFilter({ kind: 'none' })}
                    >
                      Chỉ bản đồ nền
                    </button>
                    {selectedAllocations.length > 0 && (
                      <button
                        type="button"
                        className="btn btn--secondary btn--sm"
                        onClick={() => updateMapFilter({ kind: 'none' })}
                      >
                        Bỏ chọn ({selectedAllocations.length} lô)
                      </button>
                    )}
                  </div>
                  <label className="f6-map-lot-select">
                    <span className="cell-secondary">Theo lô:</span>
                    <select
                      className="field-select f6-map-lot-select__control"
                      value={selectedAllocations.length === 1 ? selectedAllocations[0].shipmentId : ''}
                      onChange={(e) => {
                        const val = e.target.value
                        if (!val) {
                          updateMapFilter({ kind: 'none' })
                        } else {
                          setSelectionState({ scopeKey: currentPlanScopeKey, shipmentIds: [val], nodeCode: null, segmentId: null })
                        }
                      }}
                    >
                      <option value="">
                        {selectedAllocations.length > 1
                          ? `— Đang chọn ${selectedAllocations.length} lô —`
                          : '— Chọn nhanh một lô —'}
                      </option>
                      {f6Bundle.allocations.map((row) => (
                        <option key={row.allocationId} value={row.shipmentId}>
                          {row.shipmentReferenceCode ?? formatPlanShortId(row.shipmentId)} · {row.mode === 'barge' ? `Sà lan (${row.bargeTripSummary?.code ?? '—'})` : 'Xe tải'}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              )}

              <div className={`f6-map-layout${isMapExpanded ? ' f6-map-layout--expanded' : ''}`}>
                <div className="f6-map-primary">
                  <Suspense
                    fallback={
                      <StateNotice
                        kind="loading"
                        title="Đang nạp bản đồ Leaflet…"
                        description="Đang tải chunk bản đồ hành lang."
                      />
                    }
                  >
                    <CorridorLeafletMap
                      key={showAllRoad ? 'all-road' : 'milp'}
                      mapModel={mapModel}
                      selectedAllocation={selectedAllocation}
                      selectedAllocations={selectedAllocations}
                      selectedNodeCode={activeSelection.nodeCode}
                      onSelectNode={handleSelectNode}
                      onSelectShipment={handleSelectShipment}
                      routeNetwork={fullRouteNetwork}
                      filter={activeMapFilter}
                      selectedSegmentId={activeSelection.segmentId}
                      onSelectSegment={handleSelectSegment}
                      isExpanded={isMapExpanded}
                      onToggleExpand={() => setIsMapExpanded((v) => !v)}
                    />
                  </Suspense>
                </div>

                <aside className="f6-journey-panel" aria-label="Chi tiết hành trình và tuyến">
                  {selectedSegment ? (
                    <div className="page-stack">
                      <div className="f6-journey-panel__head">
                        <div>
                          <div className="cell-secondary">
                            {selectedSegment.mode === 'barge' ? 'Chặng sà lan / trung chuyển' : 'Tuyến đường bộ'}
                            {selectedSegment.tripLabel ? ` · Chuyến ${selectedSegment.tripLabel}` : ''}
                          </div>
                          <strong>{selectedSegment.fromCode} → {selectedSegment.toCode}</strong>
                        </div>
                        <button
                          type="button"
                          className="btn btn--secondary btn--sm"
                          onClick={() => handleSelectSegment(null)}
                        >
                          Đóng
                        </button>
                      </div>
                      <StatusBadge tone={selectedSegment.geometryKind === 'osm_verified' ? 'info' : 'neutral'}>
                        {selectedSegment.geometryLabel}
                      </StatusBadge>
                      <dl className="f6-twin-spec-list">
                        <div className="f6-twin-spec-row">
                          <dt>Số lô / Container</dt>
                          <dd className="f6-num">{selectedSegment.lotCount} lô · {selectedSegment.containerCount ?? '—'} cont</dd>
                        </div>
                        <div className="f6-twin-spec-row">
                          <dt>Tổng TEU</dt>
                          <dd className="f6-num">{selectedSegment.teuTotal ?? '—'} TEU</dd>
                        </div>
                        <div className="f6-twin-spec-row">
                          <dt>Khoảng cách OSM</dt>
                          <dd className="f6-num">{selectedSegment.distanceKm !== null ? `${selectedSegment.distanceKm} km` : 'Chưa có hình học'}</dd>
                        </div>
                        <div className="f6-twin-spec-row">
                          <dt>Tổng CO₂e các lô</dt>
                          <dd className="f6-num">{formatKgCo2eValue(selectedSegment.allocationsTotalCo2eKg)}</dd>
                        </div>
                        <div className="f6-twin-spec-row">
                          <dt>Tổng chi phí các lô qua tuyến</dt>
                          <dd className="f6-num">{formatVnd(selectedSegment.allocationsTotalCostVnd?.toString() ?? null)}</dd>
                        </div>
                      </dl>
                      <div className="f6-twin-spec-note">Không chia giả chi phí xuống từng chặng.</div>
                      <div>
                        <div className="cell-secondary" style={{ marginBottom: 6 }}>Các lô sử dụng tuyến này (bấm để xem cả hành trình):</div>
                        <div className="f6-node-shipments">
                          {selectedSegment.allocations.map((row) => (
                            <button
                              key={row.allocationId}
                              type="button"
                              className="btn btn--secondary btn--sm"
                              onClick={() => handleSelectShipment(row.shipmentId)}
                            >
                              {row.shipmentReferenceCode ?? formatPlanShortId(row.shipmentId)} ({row.teuTotal ?? '—'} TEU)
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  ) : selectedAllocations.length > 1 ? (
                    <div className="page-stack">
                      <div className="f6-journey-panel__head">
                        <div>
                          <div className="cell-secondary">Đa lô hàng đang chọn</div>
                          <strong>{selectedAllocations.length} lô hàng · {visibleSegmentsInPanel.length} chặng</strong>
                        </div>
                        <button
                          type="button"
                          className="btn btn--secondary btn--sm"
                          onClick={() => updateMapFilter({ kind: 'none' })}
                        >
                          Bỏ chọn
                        </button>
                      </div>
                      <dl className="f6-twin-spec-list">
                        <div className="f6-twin-spec-row">
                          <dt>Cơ cấu phương thức</dt>
                          <dd className="f6-num">
                            {selectedAllocations.filter((a) => a.mode === 'truck').length} xe tải ·{' '}
                            {selectedAllocations.filter((a) => a.mode === 'barge').length} đa phương thức
                          </dd>
                        </div>
                        <div className="f6-twin-spec-row">
                          <dt>Tổng TEU đang hiển thị</dt>
                          <dd className="f6-num">
                            {selectedAllocations.reduce((sum, a) => sum + (a.teuTotal ?? 0), 0)} TEU
                          </dd>
                        </div>
                      </dl>
                      <div>
                        <div className="cell-secondary" style={{ marginBottom: 6 }}>
                          Các lô đang bật (bấm để bỏ chọn từng lô):
                        </div>
                        <div className="f6-node-shipments">
                          {selectedAllocations.map((row) => (
                            <button
                              key={row.allocationId}
                              type="button"
                              className="btn btn--secondary btn--sm"
                              onClick={() => handleToggleShipmentSelection(row.shipmentId)}
                              title="Bấm để bỏ chọn lô này khỏi bản đồ"
                            >
                              {row.shipmentReferenceCode ?? formatPlanShortId(row.shipmentId)} ({row.teuTotal ?? '—'} TEU) ×
                            </button>
                          ))}
                        </div>
                      </div>
                      <div className="f6-segment-list">
                        {visibleSegmentsInPanel.map((seg) => (
                          <button
                            key={seg.id}
                            type="button"
                            className={`f6-segment-item f6-segment-item--${seg.mode}`}
                            onClick={() => handleSelectSegment(seg.id)}
                          >
                            <div className="f6-segment-item__top">
                              <strong>{seg.fromCode} → {seg.toCode}</strong>
                              <span className={`f6-step-tag f6-step-tag--${seg.mode}`}>
                                {seg.tripLabel ? `Sà lan ${seg.tripLabel}` : seg.mode === 'road' ? 'Xe tải' : 'Trung chuyển'}
                              </span>
                            </div>
                            <div className="f6-segment-item__meta">
                              <span>{seg.lotCount} lô toàn tuyến · {seg.teuTotal ?? '—'} TEU</span>
                              <span>{seg.geometryKind === 'osm_verified' ? `${seg.distanceKm ?? ''} km OSM` : 'Minh họa nét đứt'}</span>
                            </div>
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : selectedAllocation ? (
                    <div className="page-stack">
                      <div className="f6-journey-panel__head">
                        <div>
                          <div className="cell-secondary">Lô đang chọn</div>
                          <strong>
                            {selectedAllocation.shipmentReferenceCode ??
                              formatPlanShortId(selectedAllocation.shipmentId)}
                          </strong>
                        </div>
                        <StatusBadge
                          tone={
                            selectedAllocation.mode === 'barge'
                              ? 'info'
                              : 'neutral'
                          }
                        >
                          {selectedAllocation.mode === 'barge'
                            ? 'Đa phương thức'
                            : 'Xe tải trực tiếp'}
                        </StatusBadge>
                      </div>

                      {missingJourneyNodes && (
                        <div className="f6-panel-warning" role="status">
                          <AlertCircleIcon size={15} />
                          <span>
                            Chưa ánh xạ được đầy đủ điểm đi, cổng hoặc bến từ dữ liệu của nguồn đang chọn.
                          </span>
                        </div>
                      )}

                      <ol className="f6-timeline" aria-label="Tiến trình chặng vận chuyển">
                        {selectedAllocation.mode === 'truck' ? (
                          <li className="f6-timeline__item f6-timeline__item--road">
                            <span className="f6-timeline__dot" aria-hidden="true" />
                            <div className="f6-timeline__body">
                              <span className="f6-step-tag f6-step-tag--road">
                                Đường bộ trực tiếp · KCN → Cổng cảng
                              </span>
                              <strong className="f6-step-route">
                                {selectedAllocationEndpoints?.originCode ?? '—'} →{' '}
                                {selectedAllocationEndpoints?.truckDestCode ?? '—'}
                              </strong>
                              <span className="cell-secondary">
                                {selectedAllocation.originNode?.name ?? 'Chưa có dữ liệu'} →{' '}
                                {selectedAllocation.destinationNode?.name ?? 'Chưa có dữ liệu'}
                              </span>
                            </div>
                          </li>
                        ) : (
                          <>
                            <li className="f6-timeline__item f6-timeline__item--road">
                              <span className="f6-timeline__dot" aria-hidden="true" />
                              <div className="f6-timeline__body">
                                <span className="f6-step-tag f6-step-tag--road">
                                  Chặng 1 · KCN → Cổng ICD (Xe tải OSM)
                                </span>
                                <strong className="f6-step-route">
                                  {selectedAllocationEndpoints?.originCode ?? '—'} →{' '}
                                  {selectedAllocationEndpoints?.icdGateCode ?? '—'}
                                </strong>
                              </div>
                            </li>
                            <li className="f6-timeline__item f6-timeline__item--barge">
                              <span className="f6-timeline__dot" aria-hidden="true" />
                              <div className="f6-timeline__body">
                                <span className="f6-step-tag f6-step-tag--barge">
                                  Chặng 2 · Cổng ICD → Bến thủy ICD (Minh họa)
                                </span>
                                <strong className="f6-step-route">
                                  {selectedAllocationEndpoints?.icdGateCode ?? '—'} →{' '}
                                  {selectedAllocationEndpoints?.icdBerthCode ?? '—'}
                                </strong>
                              </div>
                            </li>
                            <li className="f6-timeline__item f6-timeline__item--barge">
                              <span className="f6-timeline__dot" aria-hidden="true" />
                              <div className="f6-timeline__body">
                                <span
                                  className="f6-step-tag f6-step-tag--barge"
                                  title={
                                    selectedAllocation.bargeTripId
                                      ? `ID đầy đủ chuyến sà lan: ${selectedAllocation.bargeTripId}`
                                      : undefined
                                  }
                                >
                                  Chặng 3 · Sà lan ({selectedAllocation.bargeTripSummary?.code ?? (selectedAllocation.bargeTripId ? formatShortEntityId(selectedAllocation.bargeTripId) : '—')}) — Minh họa
                                </span>
                                <strong className="f6-step-route">
                                  {selectedAllocationEndpoints?.icdBerthCode ?? '—'}{' '}
                                  →{' '}
                                  {selectedAllocationEndpoints?.bargeDestCode ??
                                    '—'}
                                </strong>
                                {selectedAllocation.bargeTripSummary?.departureAt && (
                                  <span className="cell-secondary">
                                    ETD{' '}
                                    {formatDateTimeVn(
                                      selectedAllocation.bargeTripSummary.departureAt,
                                    )}{' '}
                                    → ETA{' '}
                                    {formatDateTimeVn(
                                      selectedAllocation.bargeTripSummary.arrivalAt,
                                    )}
                                  </span>
                                )}
                              </div>
                            </li>
                            {/* Leg 4 is drawn on the map from the plan's own network; list it here too. */}
                            {visibleSegmentsInPanel
                              .filter(
                                (seg) =>
                                  seg.segmentKind === 'port_transfer' &&
                                  seg.shipmentIds.includes(selectedAllocation.shipmentId),
                              )
                              .slice(0, 1)
                              .map((seg) => (
                                <li key={seg.id} className="f6-timeline__item f6-timeline__item--barge">
                                  <span className="f6-timeline__dot" aria-hidden="true" />
                                  <div className="f6-timeline__body">
                                    <span className="f6-step-tag f6-step-tag--barge">
                                      Chặng 4 · Bến sà lan → Cổng cảng (Minh họa)
                                    </span>
                                    <strong className="f6-step-route">
                                      {seg.fromCode} → {seg.toCode}
                                    </strong>
                                  </div>
                                </li>
                              ))}
                          </>
                        )}
                      </ol>

                      <dl className="f6-twin-spec-list">
                        <div className="f6-twin-spec-row">
                          <dt>Container / TEU</dt>
                          <dd className="f6-num">
                            {selectedAllocation.containers20ft ?? '—'}×20 ·{' '}
                            {selectedAllocation.containers40ft ?? '—'}×40 ({selectedAllocation.teuTotal ?? '—'} TEU)
                          </dd>
                        </div>
                        <div className="f6-twin-spec-row">
                          <dt>Rủi ro lỡ tàu</dt>
                          <dd className="f6-num">
                            {formatProbabilityPercent(selectedAllocation.missProbability, 2, 'Chưa có')}
                          </dd>
                        </div>
                        <div className="f6-twin-spec-row">
                          <dt>Chi phí</dt>
                          <dd className="f6-num">
                            {formatVnd(selectedAllocation.costVnd)}
                          </dd>
                        </div>
                        <div className="f6-twin-spec-row">
                          <dt>Phát thải CO₂e</dt>
                          <dd className="f6-num">
                            {formatKgCo2eValue(selectedAllocation.co2eKg)}
                          </dd>
                        </div>
                        <div className="f6-twin-spec-row">
                          <dt>Cửa sổ lô hàng</dt>
                          <dd className="cell-secondary">
                            {selectedAllocation.readyAt &&
                            selectedAllocation.cutoffAt
                              ? `${formatDateTimeVn(selectedAllocation.readyAt)} → ${formatDateTimeVn(selectedAllocation.cutoffAt)}`
                              : 'Chưa có dữ liệu'}
                          </dd>
                        </div>
                        <div className="f6-twin-spec-row">
                          <dt>Route ID</dt>
                          <dd
                            className="cell-secondary cell-mono"
                            title={selectedAllocation.routeId ?? undefined}
                          >
                            {selectedAllocation.routeId
                              ? formatShortEntityId(selectedAllocation.routeId)
                              : 'Chưa có dữ liệu'}
                          </dd>
                        </div>
                      </dl>
                    </div>
                  ) : selectedNode ? (
                    <div className="page-stack">
                      <div className="f6-journey-panel__head">
                        <div>
                          <div className="cell-secondary">Điểm vừa chọn</div>
                          <strong>
                            {selectedNode.code} · {selectedNode.name}
                          </strong>
                        </div>
                      </div>
                      <dl className="f6-twin-spec-list">
                        <div className="f6-twin-spec-row">
                          <dt>WGS84</dt>
                          <dd className="cell-mono">
                            {selectedNode.latitude.toFixed(6)},{' '}
                            {selectedNode.longitude.toFixed(6)}
                          </dd>
                        </div>
                        <div className="f6-twin-spec-row">
                          <dt>Xác minh</dt>
                          <dd>{selectedNode.verificationStatus}</dd>
                        </div>
                        <div className="f6-twin-spec-row">
                          <dt>Lô đi qua điểm này</dt>
                          <dd>{selectedNode.linkedShipmentIds.length} lô</dd>
                        </div>
                      </dl>
                      {selectedNode.linkedShipmentIds.length > 0 && (
                        <div className="f6-node-shipments">
                          {selectedNode.linkedShipmentIds.slice(0, 6).map((sid) => {
                            const alloc = f6Bundle.allocations.find(
                              (a) => a.shipmentId === sid,
                            )
                            return (
                              <button
                                key={sid}
                                type="button"
                                className="btn btn--secondary btn--sm"
                                onClick={() => handleSelectShipment(sid)}
                              >
                                {alloc?.shipmentReferenceCode ??
                                  formatPlanShortId(sid)}
                              </button>
                            )
                          })}
                        </div>
                      )}
                    </div>
                  ) : activeMapFilter.kind === 'none' ? (
                    <div className="f6-basemap-hint page-stack">
                      <div className="f6-journey-panel__head">
                        <div>
                          <div className="cell-secondary">Trạng thái bản đồ</div>
                          <strong>Chỉ hiển thị bản đồ nền</strong>
                        </div>
                        <StatusBadge tone="neutral">0 tuyến</StatusBadge>
                      </div>
                      <p className="cell-secondary">
                        Chưa có lô hàng nào được chọn và bản đồ không ở chế độ toàn bộ kế hoạch. Hãy chọn một hoặc nhiều lô ở bảng bên dưới hoặc bật lại toàn bộ kế hoạch.
                      </p>
                      <button
                        type="button"
                        className="btn btn--primary btn--sm"
                        onClick={() => updateMapFilter({ kind: 'all' })}
                      >
                        Hiển thị toàn bộ kế hoạch
                      </button>
                    </div>
                  ) : (
                    <div className="f6-segment-list-panel">
                      <div className="f6-journey-panel__head">
                        <div>
                          <div className="cell-secondary">Danh sách tuyến vận chuyển</div>
                          <strong>
                            {activeMapFilter.kind === 'trip'
                              ? `Chuyến ${tripSummaries.find((t) => t.tripId === activeMapFilter.tripId)?.code ?? activeMapFilter.tripId}`
                              : activeMapFilter.kind === 'truck'
                                ? 'Xe tải trực tiếp'
                                : activeMapFilter.kind === 'barge'
                                  ? 'Vận tải kết hợp sà lan'
                                  : 'Toàn bộ kế hoạch'}
                          </strong>
                        </div>
                        <StatusBadge tone="neutral">{visibleSegmentsInPanel.length} tuyến</StatusBadge>
                      </div>
                      <div className="f6-segment-list">
                        {visibleSegmentsInPanel.map((seg) => (
                          <F6RouteListCard key={seg.id} segment={seg} onSelect={handleSelectSegment} />
                        ))}
                      </div>
                    </div>
                  )}
                </aside>
              </div>
            </SectionCard>

            {!showAllRoad && <SectionCard
              title="Lịch trình & sức chứa sà lan"
              description="Theo dõi ETD/ETA và tỷ lệ lấp đầy TEU từng chuyến."
              headerRight={
                <StatusBadge tone="info">
                  <AnchorIcon size={13} />
                  <span>{tripSummaries.length} chuyến sà lan</span>
                </StatusBadge>
              }
            >
              {f6Bundle.allocations.some((row) => row.mode === 'barge' && !row.bargeTripId) && (
                <p role="status">Có lô đa phương thức chưa có Barge Trip ID để xếp lịch.</p>
              )}
              {isPersistedResearchPlan ? <p role="note">Kế hoạch nghiên cứu bán giả lập đã lưu. Lịch chuyến là giả định, chưa được duyệt vận hành; không hiển thị Gantt như lịch chạy thật.</p> : <BargeGanttPanel
                ganttModel={ganttModel}
                tripSummaries={tripSummaries}
                selectedTripId={activeFilters.tripId}
                selectedShipmentId={
                  activeSelection.shipmentIds.length === 1
                    ? activeSelection.shipmentIds[0]
                    : null
                }
                onSelectTrip={handleSelectTrip}
                onSelectShipment={handleSelectShipment}
              />}
            </SectionCard>}

            <SectionCard
              title="Phân bổ lô hàng"
              description={`Hiển thị ${filteredAllocations.length}/${f6Bundle.allocations.length} phân bổ. Chọn một hoặc nhiều lô để đồng bộ bản đồ.`}
              headerRight={
                (activeFilters.search ||
                  activeFilters.originCode !== 'all' ||
                  activeFilters.mode !== 'all' ||
                  activeFilters.tripId !== 'all') && (
                  <button
                    type="button"
                    className="btn btn--secondary btn--sm"
                    onClick={() =>
                      updateFilters({
                        search: '',
                        originCode: 'all',
                        mode: 'all',
                        tripId: 'all',
                      })
                    }
                  >
                    Xóa bộ lọc
                  </button>
                )
              }
            >
              <div className="f6-filter-surface">
                <div className="f6-filter-bar">
                <input
                  type="search"
                  className="field-input"
                  aria-label="Tìm mã lô hàng hoặc chuyến"
                  placeholder="Tìm mã lô (SYN_KCN...), KCN hoặc trip..."
                  value={activeFilters.search}
                  onChange={(e) => updateFilters({ search: e.target.value })}
                />
                <select
                  className="field-select"
                  aria-label="Lọc theo KCN"
                  value={activeFilters.originCode}
                  onChange={(e) =>
                    updateFilters({ originCode: e.target.value })
                  }
                >
                  <option value="all">Tất cả KCN xuất phát</option>
                  {originFilterOptions.map((code) => (
                    <option key={code} value={code}>
                      {code}
                    </option>
                  ))}
                </select>
                <select
                  className="field-select"
                  aria-label="Lọc theo phương thức"
                  value={activeFilters.mode}
                  onChange={(e) =>
                    updateFilters({
                      mode: e.target.value as F6AllocationFilters['mode'],
                    })
                  }
                >
                  <option value="all">Tất cả phương thức</option>
                  <option value="truck">Xe tải trực tiếp</option>
                  <option value="barge">Đa phương thức</option>
                </select>
                <select
                  className="field-select"
                  aria-label="Lọc theo chuyến sà lan"
                  value={activeFilters.tripId}
                  onChange={(e) => updateFilters({ tripId: e.target.value })}
                >
                  <option value="all">Tất cả chuyến sà lan</option>
                  <option value="none">Không qua sà lan (Xe tải trực tiếp)</option>
                  {tripSummaries.map((t) => (
                    <option key={t.tripId} value={t.tripId}>
                      Chuyến {formatShortEntityId(t.code)}
                      {t.utilizationPercent !== null
                        ? ` (${t.usedTeu}/${t.capacityTeu} TEU)`
                        : ''}
                    </option>
                  ))}
                </select>
                </div>
              </div>

              {filteredAllocations.length > 0 ? (
                <div className="table-wrap f6-table-wrap">
                  <table className="data-table f6-alloc-table">
                    <thead>
                      <tr>
                        <th scope="col" className="f6-alloc-check-col">
                          <input
                            type="checkbox"
                            aria-label="Chọn hoặc bỏ chọn toàn bộ lô đang hiển thị"
                            checked={
                              filteredAllocations.length > 0 &&
                              filteredAllocations.every((row) =>
                                activeSelection.shipmentIds.includes(row.shipmentId),
                              )
                            }
                            onChange={handleToggleFilteredShipments}
                          />
                        </th>
                        <th scope="col">Mã lô</th>
                        <th scope="col">Xuất phát</th>
                        <th scope="col">Trung chuyển</th>
                        <th scope="col">Cảng đích</th>
                        <th scope="col">Phương thức</th>
                        <th scope="col">20ft · 40ft · TEU</th>
                        <th scope="col">Chuyến sà lan</th>
                        <th scope="col">Chi phí</th>
                        <th scope="col">CO₂e</th>
                        <th scope="col">Rủi ro lỡ tàu</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredAllocations.map((row) => {
                        const isSelected = activeSelection.shipmentIds.includes(
                          row.shipmentId,
                        )
                        return (
                          <tr
                            key={row.allocationId}
                            className={
                              isSelected ? 'f6-row--selected' : 'f6-row--clickable'
                            }
                            onClick={() => handleToggleShipmentSelection(row.shipmentId)}
                          >
                            <td className="f6-alloc-check-col">
                              <input
                                type="checkbox"
                                checked={isSelected}
                                aria-label={`Chọn lô ${row.shipmentReferenceCode ?? formatPlanShortId(row.shipmentId)}`}
                                onClick={(e) => e.stopPropagation()}
                                onChange={() =>
                                  handleToggleShipmentSelection(row.shipmentId)
                                }
                              />
                            </td>
                            <td>
                              <div className="cell-primary">
                                {row.shipmentReferenceCode ??
                                  formatPlanShortId(row.shipmentId)}
                              </div>
                              <div
                                className="cell-secondary cell-mono"
                                title={row.shipmentId}
                              >
                                {formatShortEntityId(row.shipmentId)}
                              </div>
                            </td>
                            <td>
                              {row.originNode
                                ? `${row.originNode.code}`
                                : '—'}
                            </td>
                            <td>
                              {row.mode === 'barge'
                                ? (row.intermediateNode?.code ?? 'ICD001')
                                : '—'}
                            </td>
                            <td>
                              {row.destinationNode
                                ? `${row.destinationNode.code}`
                                : '—'}
                            </td>
                            <td>
                              <span
                                className={
                                  row.mode === 'barge'
                                    ? 'f6-mode-pill f6-mode-pill--barge'
                                    : 'f6-mode-pill f6-mode-pill--road'
                                }
                              >
                                {row.mode === 'barge'
                                  ? 'Đa phương thức'
                                  : 'Xe tải trực tiếp'}
                              </span>
                            </td>
                            <td className="f6-num">
                              {row.containers20ft ?? '—'} · {row.containers40ft ?? '—'} ({row.teuTotal ?? '—'} TEU)
                            </td>
                            <td>
                              {row.bargeTripId ? (
                                <button
                                  type="button"
                                  className="code-pill"
                                  title={`ID đầy đủ: ${row.bargeTripId}`}
                                  onClick={(e) => {
                                    e.stopPropagation()
                                    handleSelectTrip(
                                      activeFilters.tripId === row.bargeTripId
                                        ? 'all'
                                        : (row.bargeTripId ?? 'all'),
                                    )
                                  }}
                                >
                                  {formatShortEntityId(row.bargeTripId)}
                                </button>
                              ) : (
                                '—'
                              )}
                            </td>
                            <td className="f6-num">
                              {formatVnd(row.costVnd, 'Chưa có')}
                            </td>
                            <td className="f6-num">
                              {formatKgCo2eValue(row.co2eKg, 'Chưa có')}
                            </td>
                            <td className="f6-num">
                              {formatProbabilityPercent(row.missProbability, 2, '—')}
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              ) : (
                <StateNotice
                  kind="empty"
                  title="Không có lô hàng nào khớp bộ lọc hiện tại"
                  description="Hãy nới điều kiện tìm kiếm, KCN, phương thức hoặc chuyến sà lan."
                />
              )}
            </SectionCard>

            <details className="f6-details-accordion">
              <summary>
                <InfoIcon size={15} />
                <span>
                  Thông tin kỹ thuật, ranh giới dữ liệu &amp; provenance (TV1 /
                  TV2 / TV5)
                </span>
              </summary>
              <div className="f6-details-accordion__body">
                <div>
                  <EntityIdPill id={f6Bundle.planId} label="Plan ID" />
                </div>
                <div>
                  <strong>Hình học tuyến:</strong> {mapModel.geometryNotice}
                </div>
                <div>
                  <strong>Cửa sổ kế hoạch:</strong>{' '}
                  {formatDateTimeVn(f6Bundle.windowStart)} →{' '}
                  {formatDateTimeVn(f6Bundle.windowEnd)}{!showAllRoad && <> · β ={' '}
                  {f6Bundle.riskBeta} · ε = {f6Bundle.emissionLimitKg ?? 'null'}{' '}
                  · Solver: {f6Bundle.solverVersion ?? 'null'}</>}
                </div>
                {f6Bundle.researchSummary && (
                  <div>
                    <strong>BASE CONTROL:</strong>{' '}
                    <code>{f6Bundle.researchSummary.scenarioId}</code> ·{' '}
                    <code>{f6Bundle.researchSummary.decisionId}</code> ·{' '}
                    <code>
                      logistics_ready ={' '}
                      {String(f6Bundle.researchSummary.logisticsReady)}
                    </code>{' '}
                    · Validator: {f6Bundle.researchSummary.validatorViolationsCount}{' '}
                    vi phạm ({f6Bundle.researchSummary.validationStatus})
                  </div>
                )}
              </div>
            </details>
          </>
        )}
      {!showAllRoad && (isResearchSelected || (!loadingList && !loadingDetail)) && (
        <BargeCostAllocationPanel
          key={currentPlanScopeKey || dataMode}
          bundle={activeDetailError ? null : f6Bundle}
          dataMode={dataMode}
          tripSummaries={tripSummaries}
        />
      )}
    </div>
  )
}
