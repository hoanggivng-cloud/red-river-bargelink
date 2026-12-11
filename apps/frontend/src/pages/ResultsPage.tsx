import { lazy, Suspense, useEffect, useMemo, useState } from 'react'
import { formatApiError, isAbortError } from '../api/client'
import {
  AlertCircleIcon,
  AnchorIcon,
  InfoIcon,
  NavIcon,
  RefreshIcon,
} from '../components/icons/AppIcons'
import { BargeCostAllocationPanel } from '../components/results/BargeCostAllocationPanel'
import { BargeGanttPanel } from '../components/results/BargeGanttPanel'
import { F1CatalogMapSection } from '../components/results/F1CatalogMapSection'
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
  type SolverStatus,
} from '../types/planning'
import type { ShipmentRecord } from '../types/shipments'
import { formatDateTimeVn, formatShortEntityId, formatVndString } from '../utils/formatters'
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

const SOLVER_STATUS_TONE: Record<SolverStatus, BadgeTone> = {
  OPTIMAL: 'success',
  FEASIBLE: 'warning',
  INFEASIBLE: 'danger',
  TIMEOUT: 'warning',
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
        : `${t.code}: tải ${t.usedTeu ?? '—'} TEU, sức chứa ${t.capacityTeu ?? '—'} TEU`,
    )
    .join(' · ')
}

export function ResultsPage() {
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
    shipmentId: string | null
    nodeCode: string | null
  }>({
    scopeKey: '',
    shipmentId: null,
    nodeCode: null,
  })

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

  const f6Bundle: F6PlanResultBundle | null = useMemo(() => {
    if (researchResult) return researchResult.bundle
    return activePlanDetail && loadedDetail
      ? buildF6PlanBundle(activePlanDetail, currentLookups?.shipments ?? [], loadedDetail.origin)
      : null
  }, [activePlanDetail, currentLookups?.shipments, loadedDetail, researchResult])

  const currentPlanScopeKey = f6Bundle
    ? `${f6Bundle.dataOrigin}:${f6Bundle.planId}:${mockVersion}`
    : ''
  const reportScope = f6Bundle && !loadingDetail && !activeDetailError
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

  const activeSelection =
    selectionState.scopeKey === currentPlanScopeKey
      ? selectionState
      : { scopeKey: currentPlanScopeKey, shipmentId: null, nodeCode: null }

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

  const mapModel = useMemo<F6MapModel>(
    () => f6Bundle
      ? buildF6MapModel(f6Bundle, currentLookups?.locations ?? [])
      : {
          nodes: [],
          schematicLegs: [],
          endpointsByAllocationId: new Map(),
          geometryAvailable: false,
          geometryNotice: '',
        },
    [f6Bundle, currentLookups?.locations],
  )

  const filteredAllocations = f6Bundle
    ? filterF6Allocations(f6Bundle.allocations, activeFilters)
    : []

  const selectedAllocation: F6AllocationViewRecord | null =
    f6Bundle && activeSelection.shipmentId
      ? (f6Bundle.allocations.find(
          (a) => a.shipmentId === activeSelection.shipmentId,
        ) ?? null)
      : null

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

  const handleSelectShipment = (shipmentId: string) => {
    setSelectionState({
      scopeKey: currentPlanScopeKey,
      shipmentId:
        activeSelection.shipmentId === shipmentId ? null : shipmentId,
      nodeCode: null,
    })
  }

  const handleSelectNode = (nodeCode: string | null) => {
    setSelectionState({
      scopeKey: currentPlanScopeKey,
      shipmentId: null,
      nodeCode,
    })
    if (nodeCode && nodeCode.startsWith('KCN')) {
      updateFilters({ originCode: nodeCode })
    } else if (!nodeCode) {
      updateFilters({ originCode: 'all' })
    }
  }

  const handleSelectTrip = (tripId: string | 'all' | 'none') => {
    updateFilters({ tripId })
    if (tripId === 'all' || tripId === 'none') {
      setSelectionState({
        scopeKey: currentPlanScopeKey,
        shipmentId: null,
        nodeCode: null,
      })
      return
    }
    const firstTripShipment = f6Bundle?.allocations.find(
      (a) => a.bargeTripId === tripId,
    )
    if (firstTripShipment) {
      setSelectionState({
        scopeKey: currentPlanScopeKey,
        shipmentId: firstTripShipment.shipmentId,
        nodeCode: null,
      })
    }
  }

  return (
    <div className="page-stack">
      <PageHeader
        featureCode="F6 · KẾT QUẢ"
        title="Kết quả phân bổ, bản đồ & lịch trình sà lan"
        subtitle="Theo dõi phương án xe tải thẳng / đa phương thức sà lan, tọa độ điểm hành lang và sức chứa chuyến."
        stageLabel={
          isResearchSelected
            ? 'F6 · Nghiên cứu TV1 BASE CONTROL'
            : dataMode === 'mock'
              ? 'F6 · Mock DTO'
              : 'F6 · Read API /plans'
        }
        stageTone={
          isResearchSelected
            ? 'info'
            : dataMode === 'mock'
              ? 'warning'
              : 'info'
        }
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
                <optgroup label="Bộ nghiên cứu TV1 đã duyệt (16 lô synthetic)">
                  <option value={`research:${BASE_CONTROL_PLAN_ID}`}>
                    BASE CONTROL · {formatPlanShortId(BASE_CONTROL_PLAN_ID)} ·
                    OPTIMAL
                  </option>
                </optgroup>
              )}
              <optgroup
                label={
                  dataMode === 'api'
                    ? `Backend Read API (${plans.length}/${loadingList ? '…' : plansMeta.totalAvailable})`
                    : `Fixture UI / MockDataService (${plans.length}/${loadingList ? '…' : plansMeta.totalAvailable})`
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
              disabled={!f6Bundle}
              onClick={() => {
                if (!f6Bundle) return
                const targetSource: ResultsSourceQuery = isResearchSelected
                  ? 'research'
                  : dataMode === 'api'
                    ? 'api'
                    : 'mock'
                navigateToHash(
                  getComparisonHash(
                    isResearchSelected ? BASE_CONTROL_PLAN_ID : f6Bundle.planId,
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
              ? 'Đang nạp kế hoạch và tọa độ từ MockDataService.'
              : 'Đang đọc danh sách, chi tiết và phân bổ kế hoạch từ NestJS.'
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
            title="Chưa có kế hoạch nào để hiển thị"
            description="Hãy chọn kế hoạch ở danh sách phía trên hoặc quay lại màn hình F5 để mở một kế hoạch."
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
              <div className="f4-result-badges">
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
                  {f6Bundle.dataOrigin === 'real_read_api'
                    ? 'NGUỒN TẢI: BACKEND READ API'
                    : f6Bundle.dataOrigin === 'research_base_control'
                      ? 'NGUỒN TẢI: NGHIÊN CỨU TV1 (BASE CONTROL)'
                      : 'NGUỒN TẢI: FIXTURE DTO (UI-ONLY)'}
                </StatusBadge>
                <StatusBadge
                  tone={
                    f6Bundle.domainDataStatus === 'real' ? 'success' : 'neutral'
                  }
                >
                  {DOMAIN_DATA_STATUS_LABELS[f6Bundle.domainDataStatus]}
                </StatusBadge>
                <StatusBadge tone={PLAN_STATUS_TONE[f6Bundle.planStatus]} dot>
                  {PLAN_LIFECYCLE_META[f6Bundle.planStatus].label}
                </StatusBadge>
                {f6Bundle.solverStatus ? (
                  <StatusBadge tone={SOLVER_STATUS_TONE[f6Bundle.solverStatus]}>
                    {SOLVER_STATUS_META[f6Bundle.solverStatus].label}
                  </StatusBadge>
                ) : (
                  <StatusBadge tone="neutral">Solver: null</StatusBadge>
                )}
              </div>

              <div className="cell-secondary cell-mono">
                Plan ID: {f6Bundle.planId}
              </div>
            </div>

            <div className="kpi-skeleton-grid">
              <article className="kpi-tile">
                <span className="kpi-tile__label">Lô hàng &amp; Phương thức</span>
                <strong className="kpi-tile__value">{kpis.shipmentCount} lô</strong>
                <span className="kpi-tile__hint">
                  {kpis.roadCount} Xe tải trực tiếp · {kpis.bargeCount} Đa phương thức
                  {kpis.bargeSharePercent !== null
                    ? ` (${kpis.bargeSharePercent}% sà lan)`
                    : ''}
                </span>
              </article>
              <article className="kpi-tile">
                <span className="kpi-tile__label">Container &amp; TEU</span>
                <strong className="kpi-tile__value cell-mono">
                  {kpis.containerCount ?? '—'} cont · {kpis.teuTotal ?? '—'} TEU
                </strong>
                <span className="kpi-tile__hint">
                  {kpis.containers20ft !== null && kpis.containers40ft !== null
                    ? `${kpis.containers20ft}×20ft · ${kpis.containers40ft}×40ft`
                    : 'Chưa đủ dữ liệu container cho toàn kế hoạch'}
                </span>
              </article>
              <article className="kpi-tile">
                <span className="kpi-tile__label">Tổng chi phí (VND)</span>
                <strong className="kpi-tile__value cell-mono">
                  {kpis.totalCostVnd !== null
                    ? formatVndString(kpis.totalCostVnd)
                    : 'Chưa có (null)'}
                </strong>
                <span className="kpi-tile__hint">
                  Chi phí toàn kế hoạch
                </span>
              </article>
              <article className="kpi-tile">
                <span className="kpi-tile__label">Tổng phát thải</span>
                <strong className="kpi-tile__value cell-mono">
                  {kpis.totalCo2eKg !== null
                    ? `${kpis.totalCo2eKg} kgCO₂e`
                    : 'Chưa có (null)'}
                </strong>
                <span className="kpi-tile__hint">
                  Chuyến sà lan: {formatTripCapSummaryList(tripSummaries)}
                </span>
              </article>
            </div>

            <SectionCard
              title="Bản đồ hành lang vận tải (Leaflet)"
              description="Điểm KCN Bắc Ninh, cổng & bến thủy ICD Quế Võ, cổng & bến sà lan TC-HICT theo tọa độ WGS84 nguồn."
              headerRight={
                selectedAllocation ? (
                  <button
                    type="button"
                    className="btn btn--secondary btn--sm"
                    onClick={() =>
                      setSelectionState({
                        scopeKey: currentPlanScopeKey,
                        shipmentId: null,
                        nodeCode: null,
                      })
                    }
                  >
                    Bỏ chọn lô {selectedAllocation.shipmentReferenceCode ?? ''}
                  </button>
                ) : (
                  <StatusBadge tone="neutral">
                    {mapModel.nodes.length} điểm WGS84
                  </StatusBadge>
                )
              }
            >
              <div className="f6-map-layout">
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
                      mapModel={mapModel}
                      selectedAllocation={selectedAllocation}
                      selectedNodeCode={activeSelection.nodeCode}
                      onSelectNode={handleSelectNode}
                      onSelectShipment={handleSelectShipment}
                    />
                  </Suspense>
                </div>

                <aside className="f6-journey-panel" aria-label="Chi tiết hành trình">
                  {selectedAllocation ? (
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
                        <p className="cell-secondary" role="status">
                          Chưa ánh xạ được đầy đủ điểm đi, cổng hoặc bến từ dữ liệu của nguồn đang chọn.
                        </p>
                      )}

                      <div className="f6-journey-steps">
                        {selectedAllocation.mode === 'truck' ? (
                          <div className="f6-journey-step">
                            <span className="f6-step-tag f6-step-tag--road">
                              Chặng xe tải trực tiếp
                            </span>
                            <strong>
                              {selectedAllocationEndpoints?.originCode ?? '—'} →{' '}
                              {selectedAllocationEndpoints?.truckDestCode ?? '—'}
                            </strong>
                            <span className="cell-secondary">
                              {selectedAllocation.originNode?.name ?? 'null'} →{' '}
                              {selectedAllocation.destinationNode?.name ?? 'null'}
                            </span>
                          </div>
                        ) : (
                          <>
                            <div className="f6-journey-step">
                              <span className="f6-step-tag f6-step-tag--road">
                                Chặng 1 · Xe tải đầu cuối
                              </span>
                              <strong>
                                {selectedAllocationEndpoints?.originCode ?? '—'} →{' '}
                                {selectedAllocationEndpoints?.icdGateCode ?? '—'}
                              </strong>
                            </div>
                            <div className="f6-journey-step">
                              <span
                                className="f6-step-tag f6-step-tag--barge"
                                title={
                                  selectedAllocation.bargeTripId
                                    ? `ID đầy đủ chuyến sà lan: ${selectedAllocation.bargeTripId}`
                                    : undefined
                                }
                              >
                                Chặng 2 · Sà lan (
                                {selectedAllocation.bargeTripId
                                  ? formatShortEntityId(
                                      selectedAllocation.bargeTripId,
                                    )
                                  : 'null'}
                                )
                              </span>
                              <strong>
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
                          </>
                        )}
                      </div>

                      <div className="f6-journey-metrics">
                        <div>
                          <span>Container / TEU</span>
                          <strong className="cell-mono">
                            {selectedAllocation.containers20ft ?? '—'}×20 ·{' '}
                            {selectedAllocation.containers40ft ?? '—'}×40 ({selectedAllocation.teuTotal ?? '—'} TEU)
                          </strong>
                        </div>
                        <div>
                          <span>Chi phí · CO₂e · Rủi ro lỡ tàu</span>
                          <strong className="cell-mono">
                            {selectedAllocation.costVnd !== null
                              ? formatVndString(selectedAllocation.costVnd)
                              : 'Chưa có (null)'}{' '}
                            ·{' '}
                            {selectedAllocation.co2eKg !== null
                              ? `${selectedAllocation.co2eKg} kgCO₂e`
                              : 'Chưa có (null)'}{' '}
                            · p = {selectedAllocation.missProbability ?? 'null'}
                          </strong>
                        </div>
                        <div>
                          <span>Cửa sổ lô (ready → cutoff)</span>
                          <strong className="cell-secondary">
                            {selectedAllocation.readyAt &&
                            selectedAllocation.cutoffAt
                              ? `${formatDateTimeVn(selectedAllocation.readyAt)} → ${formatDateTimeVn(selectedAllocation.cutoffAt)}`
                              : 'null'}
                          </strong>
                        </div>
                        <div>
                          <span>Route ID nguồn</span>
                          <strong className="cell-secondary">
                            {selectedAllocation.routeId ?? 'Chưa có (null)'}
                          </strong>
                        </div>
                      </div>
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
                      <div className="f6-journey-metrics">
                        <div>
                          <span>WGS84</span>
                          <strong className="cell-mono">
                            {selectedNode.latitude.toFixed(6)},{' '}
                            {selectedNode.longitude.toFixed(6)}
                          </strong>
                        </div>
                        <div>
                          <span>Xác minh</span>
                          <strong>{selectedNode.verificationStatus}</strong>
                        </div>
                        <div>
                          <span>Lô đi qua điểm này</span>
                          <strong>{selectedNode.linkedShipmentIds.length} lô</strong>
                        </div>
                      </div>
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
                  ) : (
                    <div className="f6-journey-empty">
                      <NavIcon pageId="results" size={20} />
                      <strong>Đối chiếu hành trình lô hàng</strong>
                      <p>
                        Chọn một dòng trong bảng phân bổ hoặc click marker trên
                        bản đồ để tô sáng KCN, ICD Quế Võ, TC-HICT và chuyến sà
                        lan tương ứng.
                      </p>
                    </div>
                  )}
                </aside>
              </div>
            </SectionCard>

            <SectionCard
              title="Lịch trình Gantt & Sức chứa chuyến sà lan"
              description="Theo dõi ETD/ETA thực tế (nếu có trong snapshot nguồn) và tỷ lệ lấp đầy TEU theo chuyến sà lan."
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
              <BargeGanttPanel
                ganttModel={ganttModel}
                tripSummaries={tripSummaries}
                selectedTripId={activeFilters.tripId}
                selectedShipmentId={activeSelection.shipmentId}
                onSelectTrip={handleSelectTrip}
                onSelectShipment={handleSelectShipment}
              />
            </SectionCard>

            <SectionCard
              title="Bảng kết quả phân bổ chi tiết"
              description={`Hiển thị ${filteredAllocations.length}/${f6Bundle.allocations.length} phân bổ. Nhấp vào một dòng để đồng bộ với bản đồ & Gantt.`}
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

              {filteredAllocations.length > 0 ? (
                <div className="table-wrap">
                  <table className="data-table">
                    <thead>
                      <tr>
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
                        const isSelected =
                          activeSelection.shipmentId === row.shipmentId
                        return (
                          <tr
                            key={row.allocationId}
                            className={
                              isSelected ? 'f6-row--selected' : 'f6-row--clickable'
                            }
                            onClick={() => handleSelectShipment(row.shipmentId)}
                          >
                            <td>
                              <div className="cell-primary">
                                {row.shipmentReferenceCode ??
                                  formatPlanShortId(row.shipmentId)}
                              </div>
                              <div className="cell-secondary cell-mono">
                                {row.shipmentId}
                              </div>
                            </td>
                            <td>
                              {row.originNode
                                ? `${row.originNode.code}`
                                : 'null'}
                            </td>
                            <td>
                              {row.mode === 'barge'
                                ? (row.intermediateNode?.code ?? 'ICD001')
                                : '—'}
                            </td>
                            <td>
                              {row.destinationNode
                                ? `${row.destinationNode.code}`
                                : 'null'}
                            </td>
                            <td>
                              <StatusBadge
                                tone={
                                  row.mode === 'barge' ? 'info' : 'neutral'
                                }
                              >
                                {row.mode === 'barge'
                                  ? 'Đa phương thức'
                                  : 'Xe tải trực tiếp'}
                              </StatusBadge>
                            </td>
                            <td className="cell-mono">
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
                            <td className="cell-mono">
                              {row.costVnd !== null
                                ? formatVndString(row.costVnd)
                                : 'Chưa có (null)'}
                            </td>
                            <td className="cell-mono">
                              {row.co2eKg !== null
                                ? `${row.co2eKg} kgCO₂e`
                                : 'Chưa có (null)'}
                            </td>
                            <td className="cell-mono">
                              {row.missProbability ?? 'null'}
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
                  <strong>Hình học tuyến:</strong> {mapModel.geometryNotice}
                </div>
                <div>
                  <strong>Cửa sổ kế hoạch:</strong>{' '}
                  {formatDateTimeVn(f6Bundle.windowStart)} →{' '}
                  {formatDateTimeVn(f6Bundle.windowEnd)} · β ={' '}
                  {f6Bundle.riskBeta} · ε = {f6Bundle.emissionLimitKg ?? 'null'}{' '}
                  · Solver: {f6Bundle.solverVersion ?? 'null'}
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
      {(isResearchSelected || (!loadingList && !loadingDetail)) && (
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
