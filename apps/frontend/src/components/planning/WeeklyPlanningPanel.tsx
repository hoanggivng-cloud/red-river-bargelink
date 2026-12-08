import { useEffect, useRef, useState, type FormEvent } from 'react'
import { formatApiError, isAbortError } from '../../api/client'
import {
  getResultsHash,
  type ResultsSourceQuery,
} from '../../config/navigation'
import { useDataMode } from '../../context/useDataMode'
import { getBaseControlResearchBundle } from '../../data/baseControlResearchAdapter'
import { MOCK_PLAN_SCENARIOS } from '../../data/mockPlanningFixtures'
import { DATA_LABEL_META, type LocationRecord, type RouteRecord, type TariffRecord } from '../../types/catalog'
import {
  DOMAIN_DATA_STATUS_LABELS,
  OBJECTIVE_MODE_META,
  OBJECTIVE_MODES,
  PLAN_LIFECYCLE_META,
  SOLVER_STATUS_META,
  type F5ExecutionMode,
  type F6PlanDataOrigin,
  type F6PlanResultBundle,
  type MockPlanScenarioKey,
  type ObjectiveMode,
  type PlanDetailRecord,
  type PlanStatus,
  type PlanSummaryRecord,
  type SolverStatus,
} from '../../types/planning'
import type { ShipmentRecord } from '../../types/shipments'
import { formatDateTimeVn, formatVndString } from '../../utils/formatters'
import {
  buildF6PlanBundle,
  evaluateShipmentF5Eligibility,
  fetchAllPaginated,
  formatPlanShortId,
  summarizeSelectedShipments,
  validateF5Configuration,
} from '../../utils/planningHelpers'
import { AlertCircleIcon, InfoIcon, RefreshIcon } from '../icons/AppIcons'
import { SectionCard } from '../ui/SectionCard'
import { StateNotice } from '../ui/StateNotice'
import { StatusBadge, type BadgeTone } from '../ui/StatusBadge'
import { PlanningAllocations } from './PlanningAllocations'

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

export function WeeklyPlanningPanel() {
  const { dataService, dataMode, mockSimulation } = useDataMode()

  const [executionMode, setExecutionMode] =
    useState<F5ExecutionMode>('input_check')
  const [mockScenario, setMockScenario] =
    useState<MockPlanScenarioKey>('succeeded_shape')

  const [shipments, setShipments] = useState<ShipmentRecord[]>([])
  const [shipmentsPaginationInfo, setShipmentsPaginationInfo] = useState<{
    totalAvailable: number
    truncated: boolean
  }>({ totalAvailable: 0, truncated: false })
  const [locations, setLocations] = useState<LocationRecord[]>([])
  const [routes, setRoutes] = useState<RouteRecord[]>([])
  const [tariffs, setTariffs] = useState<TariffRecord[]>([])
  const [storedPlans, setStoredPlans] = useState<PlanSummaryRecord[]>([])
  const [plansPaginationInfo, setPlansPaginationInfo] = useState<{
    totalAvailable: number
    truncated: boolean
  }>({ totalAvailable: 0, truncated: false })

  const [depsError, setDepsError] = useState<{
    title: string
    message: string
  } | null>(null)
  const [plansLoadError, setPlansLoadError] = useState<{
    title: string
    message: string
  } | null>(null)
  const [loadedPlansKey, setLoadedPlansKey] = useState('')
  const [loadedKey, setLoadedKey] = useState('')
  const [reloadTick, setReloadTick] = useState(0)

  const [shipmentSearch, setShipmentSearch] = useState('')
  const [selectedShipmentIds, setSelectedShipmentIds] = useState<string[]>([])
  const [objectiveMode, setObjectiveMode] = useState<ObjectiveMode>('cheapest')
  // Intentionally empty by default: never invent beta, K, epsilon, or randomSeed defaults.
  const [riskBetaText, setRiskBetaText] = useState('')
  const [emissionLimitText, setEmissionLimitText] = useState('')
  const [maxCharteredText, setMaxCharteredText] = useState('')
  const [randomSeedText, setRandomSeedText] = useState('')

  const [submitting, setSubmitting] = useState(false)
  const [loadingPlanDetail, setLoadingPlanDetail] = useState(false)
  const [submitError, setSubmitError] = useState<{
    title: string
    message: string
  } | null>(null)
  const [preflightResult, setPreflightResult] = useState<{
    readyToDispatchIfApiExisted: boolean
    formErrors: string[]
    contractWarnings: string[]
    missingGroupDependencies: string[]
  } | null>(null)
  const [activePlanDetail, setActivePlanDetail] =
    useState<PlanDetailRecord | null>(null)
  const [activePlanOrigin, setActivePlanOrigin] =
    useState<F6PlanDataOrigin | null>(null)
  const [loadedResearchBundle, setLoadedResearchBundle] =
    useState<F6PlanResultBundle | null>(null)
  const [staleNotice, setStaleNotice] = useState<string | null>(null)

  const actionSeqRef = useRef(0)
  const actionControllerRef = useRef<AbortController | null>(null)

  const depsKey = `${dataMode}-${mockSimulation}-${reloadTick}`
  const loadingDeps = loadedKey !== depsKey
  const loadingPlans = loadedPlansKey !== depsKey

  useEffect(() => {
    const controller = new AbortController()

    Promise.all([
      fetchAllPaginated(
        (page, sig) => dataService.listShipments({ page, limit: 100 }, sig),
        controller.signal,
      ),
      dataService.listAllLocations(controller.signal),
      dataService.listAllRoutes(controller.signal),
      fetchAllPaginated(
        (page, sig) => dataService.listTariffs({ page, limit: 100 }, sig),
        controller.signal,
      ),
    ])
      .then(([shpPage, locList, rteList, trfPage]) => {
        if (controller.signal.aborted) return
        setShipments(shpPage.items)
        setShipmentsPaginationInfo({
          totalAvailable: shpPage.totalAvailable,
          truncated: shpPage.truncated,
        })
        setLocations(locList)
        setRoutes(rteList)
        setTariffs(trfPage.items)
        setDepsError(null)
        setLoadedKey(depsKey)
      })
      .catch((error: unknown) => {
        if (isAbortError(error) || controller.signal.aborted) return
        const formatted = formatApiError(error)
        setDepsError({ title: formatted.title, message: formatted.message })
        setLoadedKey(depsKey)
      })

    fetchAllPaginated(
      (page, sig) => dataService.listPlans({ page, limit: 50 }, sig),
      controller.signal,
    )
      .then((res) => {
        if (controller.signal.aborted) return
        setStoredPlans(res.items)
        setPlansPaginationInfo({
          totalAvailable: res.totalAvailable,
          truncated: res.truncated,
        })
        setPlansLoadError(null)
        setLoadedPlansKey(depsKey)
      })
      .catch((error: unknown) => {
        if (isAbortError(error) || controller.signal.aborted) return
        const formatted = formatApiError(error)
        setStoredPlans([])
        setPlansPaginationInfo({ totalAvailable: 0, truncated: false })
        setPlansLoadError({ title: formatted.title, message: formatted.message })
        setLoadedPlansKey(depsKey)
      })

    return () => {
      controller.abort()
      actionControllerRef.current?.abort()
    }
  }, [dataService, depsKey])

  const effectiveMode: F5ExecutionMode =
    dataMode === 'mock' ? executionMode : 'input_check'

  const filteredShipments = shipments.filter((s) => {
    const q = shipmentSearch.trim().toLowerCase()
    if (!q) return true
    const text =
      `${s.id} ${s.referenceCode ?? ''} ${s.originNode.code} ${s.originNode.name} ${s.destinationNode.code} ${s.destinationNode.name}`.toLowerCase()
    return text.includes(q)
  })

  const selectedShipments = shipments.filter((s) =>
    selectedShipmentIds.includes(s.id),
  )
  const aggregate = summarizeSelectedShipments(selectedShipments)

  const clearConfigOutcome = () => {
    actionControllerRef.current?.abort()
    actionSeqRef.current += 1
    setSubmitting(false)
    setLoadingPlanDetail(false)

    const hadOutcome = Boolean(
      preflightResult ||
        submitError ||
        activePlanDetail ||
        loadedResearchBundle,
    )
    if (!hadOutcome) return
    setPreflightResult(null)
    setSubmitError(null)
    setActivePlanDetail(null)
    setActivePlanOrigin(null)
    setLoadedResearchBundle(null)
    setStaleNotice(
      'Cấu hình, chế độ xem hoặc danh sách chọn vừa thay đổi — kết quả trước đó đã được gỡ để tránh đối chiếu nhầm.',
    )
  }

  const toggleShipment = (id: string) => {
    clearConfigOutcome()
    setSelectedShipmentIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    )
  }

  const selectAllEligible = () => {
    clearConfigOutcome()
    const eligibleIds = filteredShipments
      .filter((s) => evaluateShipmentF5Eligibility(s).eligible)
      .map((s) => s.id)
    setSelectedShipmentIds(eligibleIds)
  }

  const clearSelection = () => {
    clearConfigOutcome()
    setSelectedShipmentIds([])
  }

  const inspectStoredPlan = async (planId: string) => {
    actionControllerRef.current?.abort()
    const controller = new AbortController()
    actionControllerRef.current = controller
    const seq = actionSeqRef.current + 1
    actionSeqRef.current = seq

    setLoadingPlanDetail(true)
    setSubmitting(false)
    setPreflightResult(null)
    setLoadedResearchBundle(null)
    setSubmitError(null)
    setStaleNotice(null)

    try {
      const detail = await dataService.getPlanDetail(planId, controller.signal)
      if (controller.signal.aborted || actionSeqRef.current !== seq) return
      setActivePlanDetail(detail)
      setActivePlanOrigin(
        dataMode === 'api' ? 'real_read_api' : 'mock_ui_shape_only',
      )
    } catch (error: unknown) {
      if (isAbortError(error) || controller.signal.aborted || actionSeqRef.current !== seq) {
        return
      }
      const formatted = formatApiError(error)
      setActivePlanDetail(null)
      setActivePlanOrigin(null)
      setSubmitError({ title: formatted.title, message: formatted.message })
    } finally {
      if (actionSeqRef.current === seq) {
        setLoadingPlanDetail(false)
      }
    }
  }

  const runPlanningAction = async () => {
    actionControllerRef.current?.abort()
    const controller = new AbortController()
    actionControllerRef.current = controller
    const seq = actionSeqRef.current + 1
    actionSeqRef.current = seq

    setStaleNotice(null)
    setSubmitError(null)
    setLoadingPlanDetail(false)

    if (effectiveMode === 'research_base_control') {
      const res = getBaseControlResearchBundle()
      setPreflightResult(null)
      setActivePlanDetail(res.planDetail)
      setActivePlanOrigin('research_base_control')
      setLoadedResearchBundle(res.bundle)
      return
    }

    setLoadedResearchBundle(null)

    const validation = validateF5Configuration({
      selectedShipments,
      objectiveMode,
      riskBetaText,
      emissionLimitText,
      maxCharteredText,
      randomSeedText,
    })

    if (effectiveMode === 'input_check') {
      setActivePlanDetail(null)
      setActivePlanOrigin(null)
      setPreflightResult({
        readyToDispatchIfApiExisted: validation.formErrors.length === 0,
        formErrors: validation.formErrors,
        contractWarnings: validation.contractWarnings,
        missingGroupDependencies: validation.missingGroupDependencies,
      })

      if (dataMode === 'api' && validation.formErrors.length === 0) {
        setSubmitting(true)
        try {
          await dataService.createWeeklyPlan(
            {
              shipmentIds: selectedShipmentIds,
              bargeTripIds: [],
              objectiveMode,
              riskBeta: validation.normalizedRiskBeta ?? '',
              emissionLimitKg: validation.normalizedEmissionLimitKg,
              maxCharteredTrips: validation.normalizedMaxCharteredTrips,
              randomSeed: validation.normalizedRandomSeed,
              basedOnPlanId: null,
            },
            controller.signal,
          )
        } catch (error: unknown) {
          if (
            isAbortError(error) ||
            controller.signal.aborted ||
            actionSeqRef.current !== seq
          ) {
            return
          }
          const formatted = formatApiError(error)
          setSubmitError({ title: formatted.title, message: formatted.message })
        } finally {
          if (actionSeqRef.current === seq) {
            setSubmitting(false)
          }
        }
      }
      return
    }

    // Mock UI contract-shape preview mode (does NOT compute MILP from selected shipments).
    setSubmitting(true)
    setPreflightResult(null)
    try {
      const detail = await dataService.loadMockPlanScenario(
        mockScenario,
        controller.signal,
      )
      if (controller.signal.aborted || actionSeqRef.current !== seq) return
      setActivePlanDetail(detail)
      setActivePlanOrigin('mock_ui_shape_only')
    } catch (error: unknown) {
      if (
        isAbortError(error) ||
        controller.signal.aborted ||
        actionSeqRef.current !== seq
      ) {
        return
      }
      const formatted = formatApiError(error)
      setActivePlanDetail(null)
      setActivePlanOrigin(null)
      setSubmitError({ title: formatted.title, message: formatted.message })
    } finally {
      if (actionSeqRef.current === seq) {
        setSubmitting(false)
      }
    }
  }

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault()
    void runPlanningAction()
  }

  const f6Bundle: F6PlanResultBundle | null =
    activePlanOrigin === 'research_base_control'
      ? loadedResearchBundle
      : activePlanDetail && activePlanOrigin
        ? buildF6PlanBundle(activePlanDetail, shipments, activePlanOrigin)
        : null

  return (
    <div className="page-stack">
      <div className="f4-contract-notice" role="note">
        <InfoIcon size={18} />
        <div>
          <strong>Trạng thái hợp đồng F5 (TV1 / TV5 / TV2):</strong> Read API{' '}
          <code>GET /api/v1/plans</code>, <code>/plans/:id</code> và{' '}
          <code>/plans/:id/allocations</code> đã có trên Backend. Ở bản source mới
          của nhóm (<code>red-river-bargelink-main (2).zip</code>), TV1/TV5 đã
          bổ sung MILP Core, adapter nội bộ <code>/internal/v1/f5/solve</code> và
          Planning Worker (khác với <code>milp.py</code> stub trong snapshot hiện
          tại); tuy nhiên <code>PlansController</code> vẫn chỉ mở Read API{' '}
          <code>GET</code> và chưa triển khai public <code>POST /api/v1/plans</code>
          . Frontend giữ cơ chế chặn ghi cho tới khi TV5 mở public API, không gọi
          trực tiếp endpoint nội bộ của Optimizer và không tự viết MILP bằng
          TypeScript.
        </div>
      </div>

      <div className="two-col-grid">
        <SectionCard
          title="Cấu hình bài toán tối ưu tuần (F5)"
          description="Chọn tập lô hàng F2 đủ điều kiện, thiết lập tham số theo contract và kiểm tra dữ liệu đầu vào."
          headerRight={
            dataMode === 'mock' ? (
              <StatusBadge
                tone={
                  effectiveMode === 'research_base_control' ? 'info' : 'warning'
                }
                dot
              >
                {effectiveMode === 'research_base_control'
                  ? 'NGHIÊN CỨU TV1 · BASE CONTROL'
                  : effectiveMode === 'fixture_preview'
                    ? 'MOCK · Mẫu hình dạng DTO'
                    : 'MOCK · Kiểm tra đầu vào'}
              </StatusBadge>
            ) : (
              <StatusBadge tone="warning">Chờ POST /api/v1/plans</StatusBadge>
            )
          }
        >
          <form className="catalog-form" noValidate onSubmit={handleSubmit}>
            {dataMode === 'mock' && (
              <div className="f4-mode-box">
                <span className="f4-mode-box__label">
                  Chế độ thực hiện F5 trong Mock Mode:
                </span>
                <div
                  className="segmented"
                  role="tablist"
                  aria-label="Chế độ kiểm thử F5"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={effectiveMode === 'input_check'}
                    className={
                      effectiveMode === 'input_check'
                        ? 'segmented__btn segmented__btn--active'
                        : 'segmented__btn'
                    }
                    onClick={() => {
                      clearConfigOutcome()
                      setExecutionMode('input_check')
                    }}
                  >
                    Kiểm tra đầu vào (Preflight)
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={effectiveMode === 'fixture_preview'}
                    className={
                      effectiveMode === 'fixture_preview'
                        ? 'segmented__btn segmented__btn--active'
                        : 'segmented__btn'
                    }
                    onClick={() => {
                      clearConfigOutcome()
                      setExecutionMode('fixture_preview')
                    }}
                  >
                    Mẫu hình dạng DTO
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={effectiveMode === 'research_base_control'}
                    className={
                      effectiveMode === 'research_base_control'
                        ? 'segmented__btn segmented__btn--active'
                        : 'segmented__btn'
                    }
                    onClick={() => {
                      clearConfigOutcome()
                      setExecutionMode('research_base_control')
                    }}
                  >
                    Nghiên cứu TV1 (BASE CONTROL)
                  </button>
                </div>
                <p className="field-hint">
                  {effectiveMode === 'input_check'
                    ? 'Kiểm tra lô hàng F2, β, mục tiêu và liệt kê các phụ thuộc còn thiếu trước khi gọi POST /api/v1/plans.'
                    : effectiveMode === 'fixture_preview'
                      ? 'Hiển thị mẫu hình dạng phản hồi từ contract (queued, running, infeasible, timed_out, failed, succeeded) — KHÔNG tính từ lô hàng bạn vừa chọn.'
                      : 'Đọc bộ đầu vào (f5_input.json) và kết quả MILP đã lưu từ TV1 (base-control-http-v1.json / base-control-milp-v1.json) trên dữ liệu synthetic; không phải chạy Optimizer live từ Frontend và không gắn lên 6 lô F2 Mock.'}
                </p>
              </div>
            )}

            {effectiveMode !== 'research_base_control' && (
              <>
                <div className="f5-shipment-picker">
              <div className="f5-shipment-picker__head">
                <div>
                  <strong>1. Chọn lô hàng xuất khẩu (F2)</strong>
                  <div className="cell-secondary">
                    Đã tải {shipments.length}/{shipmentsPaginationInfo.totalAvailable}{' '}
                    lô hàng{shipmentsPaginationInfo.truncated ? ' (còn trang tiếp)' : ''} ·{' '}
                    F1 hiện có: {locations.length} địa điểm · {routes.length} tuyến ·{' '}
                    {tariffs.length} biểu phí (đều chờ TV2 xác minh nguồn thật)
                  </div>
                </div>
                <div className="catalog-actions">
                  <button
                    type="button"
                    className="btn btn--secondary btn--sm"
                    disabled={loadingDeps || shipments.length === 0}
                    onClick={selectAllEligible}
                  >
                    Chọn lô hợp lệ
                  </button>
                  <button
                    type="button"
                    className="btn btn--secondary btn--sm"
                    disabled={selectedShipmentIds.length === 0}
                    onClick={clearSelection}
                  >
                    Bỏ chọn
                  </button>
                </div>
              </div>

              {loadingDeps && (
                <StateNotice
                  kind="loading"
                  title="Đang tải danh sách lô hàng & danh mục…"
                  description={
                    dataMode === 'mock'
                      ? 'Đang đọc dữ liệu từ MockDataService (synthetic).'
                      : 'Đang gọi GET /api/v1/shipments và danh mục F1 từ NestJS.'
                  }
                />
              )}

              {!loadingDeps && depsError && (
                <StateNotice
                  kind="error"
                  title={depsError.title}
                  description={depsError.message}
                  actionLabel="Thử lại"
                  onAction={() => setReloadTick((t) => t + 1)}
                />
              )}

              {!loadingDeps && !depsError && shipments.length === 0 && (
                <StateNotice
                  kind="empty"
                  title="Chưa có lô hàng nào để lập kế hoạch"
                  description="Hãy thêm lô hàng ở màn hình Lô hàng (F2) hoặc chuyển Mock Simulation khỏi trạng thái empty."
                />
              )}

              {!loadingDeps && !depsError && shipments.length > 0 && (
                <>
                  <input
                    type="search"
                    className="field-input"
                    value={shipmentSearch}
                    onChange={(e) => setShipmentSearch(e.target.value)}
                    placeholder="Lọc nhanh theo mã lô, KCN hoặc cảng…"
                    aria-label="Lọc lô hàng lập kế hoạch"
                  />

                  <div className="f5-shipment-list">
                    {filteredShipments.map((s) => {
                      const elig = evaluateShipmentF5Eligibility(s)
                      const checked = selectedShipmentIds.includes(s.id)
                      const labelMeta = DATA_LABEL_META[s.dataLabel]
                      return (
                        <label
                          key={s.id}
                          className={
                            checked
                              ? 'f5-shipment-item f5-shipment-item--selected'
                              : 'f5-shipment-item'
                          }
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            disabled={submitting}
                            onChange={() => toggleShipment(s.id)}
                          />
                          <div className="f5-shipment-item__body">
                            <div className="f5-shipment-item__top">
                              <strong>
                                {s.referenceCode ??
                                  `Lô ${formatPlanShortId(s.id)}`}{' '}
                                · {s.originNode.name} → {s.destinationNode.name}
                              </strong>
                              <span className="cell-mono">
                                {s.containers20ft}×20ft · {s.containers40ft}
                                ×40ft ({s.teuTotal} TEU)
                              </span>
                            </div>
                            <div className="cell-secondary">
                              ID lô: <span className="cell-mono">{s.id}</span>
                            </div>
                            <div className="f5-shipment-item__meta">
                              <span>
                                Sẵn sàng: {formatDateTimeVn(s.readyAt)} →
                                Cut-off: {formatDateTimeVn(s.cutoffAt)}
                              </span>
                              <StatusBadge tone={labelMeta.tone}>
                                {s.dataLabel}
                              </StatusBadge>
                              <StatusBadge
                                tone={elig.eligible ? 'success' : 'warning'}
                              >
                                {elig.eligible
                                  ? 'Đủ ĐK cơ cấu F5'
                                  : 'Bị chặn F5 v1 (trộn cỡ)'}
                              </StatusBadge>
                            </div>
                            {!elig.eligible && (
                              <div className="f4-tariff-item__note">
                                {elig.reasons.join(' ')}
                              </div>
                            )}
                          </div>
                        </label>
                      )
                    })}
                  </div>
                </>
              )}
            </div>

            <div className="f5-summary-grid">
              <div className="teu-preview-bar">
                <div>
                  <span>Lô đã chọn / đủ ĐK</span>
                  <strong>
                    {aggregate.selectedCount} lô ({aggregate.eligibleCount} hợp
                    lệ)
                  </strong>
                </div>
                <div>
                  <span>Tổng 20 ft · 40 ft · TEU</span>
                  <strong>
                    {aggregate.total20ft} · {aggregate.total40ft} ·{' '}
                    {aggregate.totalTeu} TEU
                  </strong>
                </div>
              </div>
              <div className="f4-scope-note">
                <strong>Cửa sổ thời gian lập kế hoạch (tính từ lô chọn):</strong>{' '}
                {aggregate.windowStartUtc && aggregate.windowEndUtc
                  ? `${formatDateTimeVn(aggregate.windowStartUtc)} → ${formatDateTimeVn(aggregate.windowEndUtc)} (UTC: ${aggregate.windowStartUtc} .. ${aggregate.windowEndUtc})`
                  : 'Chưa xác định (chọn ít nhất 1 lô hàng)'}
              </div>
            </div>

            <div className="form-field">
              <span>2. Mục tiêu tối ưu (Objective Mode)</span>
              <div className="f5-objective-grid" role="radiogroup">
                {OBJECTIVE_MODES.map((mode) => {
                  const meta = OBJECTIVE_MODE_META[mode]
                  return (
                    <label
                      key={mode}
                      className={
                        objectiveMode === mode
                          ? 'f5-objective-card f5-objective-card--active'
                          : 'f5-objective-card'
                      }
                    >
                      <input
                        type="radio"
                        name="objectiveMode"
                        value={mode}
                        checked={objectiveMode === mode}
                        disabled={submitting}
                        onChange={() => {
                          clearConfigOutcome()
                          setObjectiveMode(mode)
                        }}
                      />
                      <div>
                        <div className="f5-objective-card__head">
                          <strong>{meta.label}</strong>
                          <StatusBadge
                            tone={meta.supportedInV1 ? 'success' : 'warning'}
                          >
                            {meta.supportedInV1 ? 'Hỗ trợ v1' : 'Chờ TV1'}
                          </StatusBadge>
                        </div>
                        <p className="field-hint">{meta.note}</p>
                      </div>
                    </label>
                  )
                })}
              </div>
            </div>

            <div className="form-grid-2">
              <label className="form-field">
                <span>
                  3. Ngưỡng rủi ro lỡ tàu β ([0, 1]) <abbr title="Bắt buộc">*</abbr>
                </span>
                <input
                  type="text"
                  className="field-input cell-mono"
                  value={riskBetaText}
                  disabled={submitting}
                  onChange={(e) => {
                    clearConfigOutcome()
                    setRiskBetaText(e.target.value)
                  }}
                  placeholder="Nhập thủ công, ví dụ 0.1000"
                />
                <span className="field-hint">
                  Decimal(5,4); không tự đặt giá trị mặc định.
                </span>
              </label>

              <label className="form-field">
                <span>Giới hạn phát thải ε (kgCO₂e, R7)</span>
                <input
                  type="text"
                  className="field-input cell-mono"
                  value={emissionLimitText}
                  disabled={submitting}
                  onChange={(e) => {
                    clearConfigOutcome()
                    setEmissionLimitText(e.target.value)
                  }}
                  placeholder="Để trống = null (chờ chốt D6)"
                />
                <span className="field-hint">
                  Decimal(18,3); bỏ trống giữ null, không biến thành 0.
                </span>
              </label>
            </div>

            <div className="form-grid-2">
              <label className="form-field">
                <span>Số chuyến thuê nguyên tối đa K (R5)</span>
                <input
                  type="text"
                  inputMode="numeric"
                  className="field-input cell-mono"
                  value={maxCharteredText}
                  disabled={submitting}
                  onChange={(e) => {
                    clearConfigOutcome()
                    setMaxCharteredText(e.target.value)
                  }}
                  placeholder="Để trống = null (chờ chốt D6)"
                />
              </label>

              <label className="form-field">
                <span>Random seed Monte Carlo (D13)</span>
                <input
                  type="text"
                  inputMode="numeric"
                  className="field-input cell-mono"
                  value={randomSeedText}
                  disabled={submitting}
                  onChange={(e) => {
                    clearConfigOutcome()
                    setRandomSeedText(e.target.value)
                  }}
                  placeholder="0..2147483647 (bỏ trống Backend tự sinh)"
                />
              </label>
            </div>

            <div className="f4-scope-note">
              <strong>Chuyến sà lan (R2–R4) và khóa phân bổ (R6)</strong>{' '}
              Backend hiện chưa có API danh mục chuyến sà lan{' '}
              <code>ChuyenSaLan</code> (<code>bargeTripIds</code>). Khóa phân bổ và tối ưu lại trong API Mode đang chờ API F8. TV2 giữ{' '}
              <code>actual_schedule = MISSING</code> và{' '}
              <code>logistics_ready = false</code>.
            </div>
              </>
            )}

            {dataMode === 'mock' && effectiveMode === 'fixture_preview' && (
              <div className="f4-mock-selector">
                <label className="form-field">
                  <span>Kịch bản trạng thái / đầu ra F5 (UI-only shape)</span>
                  <select
                    className="field-select"
                    value={mockScenario}
                    disabled={submitting}
                    onChange={(e) => {
                      clearConfigOutcome()
                      setMockScenario(e.target.value as MockPlanScenarioKey)
                    }}
                  >
                    {MOCK_PLAN_SCENARIOS.map((sc) => (
                      <option key={sc.key} value={sc.key}>
                        {sc.label}
                      </option>
                    ))}
                  </select>
                  <span className="field-hint">
                    {
                      MOCK_PLAN_SCENARIOS.find((sc) => sc.key === mockScenario)
                        ?.description
                    }
                  </span>
                </label>
              </div>
            )}

            {dataMode === 'mock' && effectiveMode === 'research_base_control' && (
              <div className="f4-result-stack">
                <div className="f4-stale-banner" role="note">
                  <InfoIcon size={16} />
                  <span>
                    Chế độ này đọc bộ 16 lô nghiên cứu{' '}
                    <strong>TV1_BASE_CONTROL_APPROVED_20261124</strong> từ{' '}
                    <code>f5_input.json</code> — tách biệt hoàn toàn với cấu
                    hình 6 lô F2 Mock và danh sách kế hoạch Backend.
                  </span>
                </div>
                <div className="f5-status-box">
                  <span className="f5-status-box__label">
                    Tham số cố định trong <code>f5_input.json</code> (chỉ đọc)
                  </span>
                  <div className="cell-secondary cell-mono">
                    beta_bps = 1000 (β = 0.1000) · emission_cap_kgco2e = 3024 ·
                    max_chartered_trips = 0 · seed = 20261124 · trips: SYN_J1,
                    SYN_J2 (48 TEU)
                  </div>
                </div>
              </div>
            )}

            <div className="form-skeleton__actions">
              <button
                type="submit"
                className="btn btn--primary"
                disabled={submitting}
              >
                {submitting ? (
                  <>
                    <RefreshIcon size={15} className="spin" />
                    <span>Đang xử lý…</span>
                  </>
                ) : dataMode === 'mock' &&
                  effectiveMode === 'fixture_preview' ? (
                  <span>Xem mẫu hình dạng kết quả F6</span>
                ) : dataMode === 'mock' &&
                  effectiveMode === 'research_base_control' ? (
                  <span>Nạp kết quả nghiên cứu BASE CONTROL (16 lô)</span>
                ) : (
                  <span>Kiểm tra &amp; chạy lập kế hoạch tuần</span>
                )}
              </button>
            </div>
          </form>
        </SectionCard>

        <div className="page-stack">
          <SectionCard
            title="Trạng thái chạy & chuẩn bị đầu ra cho F6"
            description="Hiển thị kết quả kiểm tra cấu hình, trạng thái bất đồng bộ và cấu trúc dữ liệu sẵn sàng truyền sang F6."
            headerRight={
              activePlanDetail ? (
                <StatusBadge
                  tone={PLAN_STATUS_TONE[activePlanDetail.status]}
                  dot
                >
                  {PLAN_LIFECYCLE_META[activePlanDetail.status].label}
                </StatusBadge>
              ) : (
                <StatusBadge tone="neutral">Chưa chạy</StatusBadge>
              )
            }
          >
            {staleNotice && !submitting && !loadingPlanDetail && (
              <div className="f4-stale-banner" role="status">
                <InfoIcon size={16} />
                <span>{staleNotice}</span>
              </div>
            )}

            {(submitting || loadingPlanDetail) && (
              <StateNotice
                kind="loading"
                title={
                  loadingPlanDetail
                    ? 'Đang tải chi tiết kế hoạch…'
                    : 'Đang xử lý yêu cầu lập kế hoạch…'
                }
                description={
                  dataMode === 'mock'
                    ? 'Đang đọc dữ liệu mô phỏng trên trình duyệt.'
                    : 'Đang kiểm tra hoặc đọc dữ liệu từ NestJS Backend.'
                }
              />
            )}

            {!submitting && !loadingPlanDetail && submitError && (
              <StateNotice
                kind="error"
                title={submitError.title}
                description={submitError.message}
              />
            )}

            {!submitting && !loadingPlanDetail && preflightResult && (
              <div className="f4-result-stack">
                {preflightResult.formErrors.length > 0 ? (
                  <div className="eir-errors-box" role="alert">
                    <strong>
                      Cấu hình chưa hợp lệ ({preflightResult.formErrors.length}{' '}
                      lỗi):
                    </strong>
                    <ul>
                      {preflightResult.formErrors.map((err) => (
                        <li key={err}>{err}</li>
                      ))}
                    </ul>
                  </div>
                ) : (
                  <div className="f4-warning-box" role="status">
                    <AlertCircleIcon size={18} />
                    <div>
                      <p className="f4-warning-box__title">
                        Tham số form hợp lệ — nhưng chưa thể tối ưu thật
                      </p>
                      <p className="f4-warning-box__desc">
                        Cấu hình lô hàng và tham số đã đủ kiểm tra phía UI,
                        nhưng còn thiếu các thành phần sau từ nhóm nên không thể
                        tạo kết quả MILP:
                      </p>
                    </div>
                  </div>
                )}

                {preflightResult.contractWarnings.length > 0 && (
                  <div className="f4-stale-banner" role="note">
                    <InfoIcon size={16} />
                    <div>
                      <strong>Lưu ý tham số theo contract:</strong>
                      <ul className="eir-inline-list">
                        {preflightResult.contractWarnings.map((w) => (
                          <li key={w}>{w}</li>
                        ))}
                      </ul>
                    </div>
                  </div>
                )}

                <div className="f4-missing-box" role="status">
                  <strong>
                    Dữ liệu và API còn thiếu trong repository hiện tại:
                  </strong>
                  <ul>
                    {preflightResult.missingGroupDependencies.map((dep) => (
                      <li key={dep}>{dep}</li>
                    ))}
                  </ul>
                </div>
              </div>
            )}

            {!submitting &&
              !loadingPlanDetail &&
              !submitError &&
              !preflightResult &&
              !f6Bundle && (
              <StateNotice
                kind="empty"
                title={
                  dataMode === 'api'
                    ? 'API Mode: Sẵn sàng kiểm tra cấu hình hoặc đọc kế hoạch đã lưu'
                    : 'Chưa có kết quả kiểm tra hoặc mẫu F5'
                }
                description={
                  dataMode === 'api'
                    ? 'Chọn lô hàng, nhập ngưỡng β rồi bấm kiểm tra cấu hình, hoặc chọn một bản ghi kế hoạch ở danh sách Read API bên dưới.'
                    : 'Chọn lô hàng & tham số bên trái rồi bấm "Kiểm tra & chạy lập kế hoạch tuần", hoặc chuyển sang tab xem mẫu hình dạng kết quả F6.'
                }
              />
            )}

            {!submitting && !loadingPlanDetail && f6Bundle && activePlanDetail && (
              <div className="f4-result-stack">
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
                      ? 'NGUỒN TẢI: BACKEND READ API (GET /api/v1/plans)'
                      : f6Bundle.dataOrigin === 'research_base_control'
                        ? 'NGUỒN TẢI: KẾT QUẢ MILP ĐÃ LƯU TỪ TV1 (BASE CONTROL)'
                        : 'NGUỒN TẢI: FIXTURE HÌNH DẠNG DTO (UI-ONLY)'}
                  </StatusBadge>
                  <StatusBadge
                    tone={
                      f6Bundle.domainDataStatus === 'real' ? 'success' : 'neutral'
                    }
                  >
                    {DOMAIN_DATA_STATUS_LABELS[f6Bundle.domainDataStatus]}
                  </StatusBadge>
                  <StatusBadge tone="info">
                    Mục tiêu: {OBJECTIVE_MODE_META[f6Bundle.objectiveMode].shortLabel}{' '}
                    · β = {f6Bundle.riskBeta}
                  </StatusBadge>
                </div>

                {f6Bundle.researchSummary && (
                  <div className="f4-result-stack">
                    <div className="teu-preview-bar">
                      <div>
                        <span>Quy mô đầu vào (f5_input.json)</span>
                        <strong>
                          {f6Bundle.researchSummary.shipmentCount} lô ·{' '}
                          {f6Bundle.researchSummary.containerCount} container ·{' '}
                          {f6Bundle.researchSummary.teuTotal} TEU
                        </strong>
                      </div>
                      <div>
                        <span>Phân bổ &amp; Validator độc lập</span>
                        <strong>
                          {f6Bundle.researchSummary.roadCount} ROAD ·{' '}
                          {f6Bundle.researchSummary.multimodalCount} MULTIMODAL ·{' '}
                          {f6Bundle.researchSummary.validatorViolationsCount} vi
                          phạm ({f6Bundle.researchSummary.validationStatus})
                        </strong>
                      </div>
                    </div>

                    <div className="f5-status-split">
                      {f6Bundle.researchSummary.tripUsages.map((trip) => (
                        <div key={trip.tripId} className="f5-status-box">
                          <span className="f5-status-box__label">
                            Chuyến <code>{trip.tripId}</code> ({trip.icd} →{' '}
                            {trip.terminal})
                          </span>
                          <div className="f5-status-box__value">
                            <strong>
                              {trip.usedTeu}/{trip.capacityTeu} TEU
                            </strong>
                            <span className="cell-secondary">
                              ({trip.shipmentCount} lô ghép chuyến)
                            </span>
                          </div>
                          <span className="field-hint">
                            ETD {formatDateTimeVn(trip.departureAt)} → ETA{' '}
                            {formatDateTimeVn(trip.arrivalAt)} (từ f5_input.json)
                          </span>
                        </div>
                      ))}
                    </div>

                    <div className="f4-scope-note">
                      <strong>Đối soát provenance BASE CONTROL:</strong>{' '}
                      Scenario <code>{f6Bundle.researchSummary.scenarioId}</code>{' '}
                      · Decision <code>{f6Bundle.researchSummary.decisionId}</code>{' '}
                      · <code>logistics_ready = {String(f6Bundle.researchSummary.logisticsReady)}</code>{' '}
                      ·{' '}
                      {f6Bundle.researchSummary.mismatches.length === 0
                        ? 'Khớp 100% giữa f5_input.json, HTTP evidence và MILP verification.'
                        : f6Bundle.researchSummary.mismatches.join(' ')}
                    </div>
                  </div>
                )}

                <div className="f5-status-split">
                  <div className="f5-status-box">
                    <span className="f5-status-box__label">
                      Vòng đời kế hoạch (<code>KeHoach.status</code>)
                    </span>
                    <div className="f5-status-box__value">
                      <StatusBadge
                        tone={PLAN_STATUS_TONE[f6Bundle.planStatus]}
                        dot
                      >
                        {PLAN_LIFECYCLE_META[f6Bundle.planStatus].label}
                      </StatusBadge>
                      <code className="code-pill">{f6Bundle.planStatus}</code>
                    </div>
                    <span className="field-hint">
                      {PLAN_LIFECYCLE_META[f6Bundle.planStatus].description}
                    </span>
                  </div>

                  <div className="f5-status-box">
                    <span className="f5-status-box__label">
                      Kết quả Solver (<code>solve_status</code>)
                    </span>
                    <div className="f5-status-box__value">
                      {f6Bundle.solverStatus ? (
                        <>
                          <StatusBadge
                            tone={SOLVER_STATUS_TONE[f6Bundle.solverStatus]}
                            dot
                          >
                            {SOLVER_STATUS_META[f6Bundle.solverStatus].label}
                          </StatusBadge>
                          {f6Bundle.terminationReason && (
                            <code className="code-pill">
                              {f6Bundle.terminationReason}
                            </code>
                          )}
                        </>
                      ) : (
                        <StatusBadge tone="neutral">
                          Chưa có từ Solver (null)
                        </StatusBadge>
                      )}
                    </div>
                    <span className="field-hint">
                      {f6Bundle.solverStatus
                        ? SOLVER_STATUS_META[f6Bundle.solverStatus].description
                        : 'Bản ghi đang ở hàng đợi, đang chạy hoặc chưa có snapshot phản hồi từ Optimizer.'}
                    </span>
                  </div>
                </div>

                {f6Bundle.diagnosticSummary && (
                  <div className="f4-stale-banner" role="note">
                    <InfoIcon size={16} />
                    <span>{f6Bundle.diagnosticSummary}</span>
                  </div>
                )}

                <div className="f4-cost-compare">
                  <article className="kpi-tile">
                    <span className="kpi-tile__label">Tổng chi phí (VND)</span>
                    <strong className="kpi-tile__value cell-mono">
                      {f6Bundle.totalCostVnd !== null
                        ? formatVndString(f6Bundle.totalCostVnd)
                        : 'Chưa có dữ liệu (null)'}
                    </strong>
                    <span className="kpi-tile__hint">
                      KeHoach.totalCostVnd
                    </span>
                  </article>
                  <article className="kpi-tile">
                    <span className="kpi-tile__label">
                      Tổng phát thải (kgCO₂e)
                    </span>
                    <strong className="kpi-tile__value cell-mono">
                      {f6Bundle.totalCo2eKg !== null
                        ? `${f6Bundle.totalCo2eKg} kgCO₂e`
                        : 'Chưa có dữ liệu (null)'}
                    </strong>
                    <span className="kpi-tile__hint">
                      KeHoach.totalCo2eKg
                    </span>
                  </article>
                </div>

                <div className="f5-handoff-box">
                  <div className="f5-handoff-box__content">
                    <div>
                      <strong>Đầu ra bàn giao sang màn hình F6:</strong> Plan ID{' '}
                      <code className="code-pill">{f6Bundle.planId}</code> · Cửa
                      sổ: {formatDateTimeVn(f6Bundle.windowStart)} →{' '}
                      {formatDateTimeVn(f6Bundle.windowEnd)} ·{' '}
                      {f6Bundle.allocations.length} phân bổ.
                    </div>
                    <div className="cell-secondary">
                      Route ID &amp; điểm trung gian giữ nguyên{' '}
                      <code>null</code> khi Read DTO chưa trả về.
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn btn--primary btn--sm"
                    onClick={() => {
                      const sourceQuery: ResultsSourceQuery =
                        f6Bundle.dataOrigin === 'research_base_control'
                          ? 'research'
                          : f6Bundle.dataOrigin === 'real_read_api'
                            ? 'api'
                            : 'mock'
                      window.location.hash = getResultsHash(
                        f6Bundle.planId,
                        sourceQuery,
                      )
                    }}
                  >
                    Xem kết quả phân bổ
                  </button>
                </div>

                <PlanningAllocations
                  key={`${f6Bundle.dataOrigin}:${f6Bundle.planId}`}
                  bundle={f6Bundle}
                />
              </div>
            )}
          </SectionCard>

          <SectionCard
            title={
              dataMode === 'api'
                ? 'Danh sách kế hoạch đã lưu (Read API GET /api/v1/plans)'
                : 'Danh sách kế hoạch mẫu trong Mock Mode (MockDataService)'
            }
            description={
              dataMode === 'api'
                ? 'Đọc trực tiếp từ GET /api/v1/plans trên Backend (tách biệt hoàn toàn với API tạo kế hoạch POST /api/v1/plans).'
                : 'Dữ liệu giả lập theo shape DTO để kiểm tra luồng xem chi tiết và chuyển tiếp sang màn hình F6 (chưa gọi Backend thật).'
            }
            headerRight={
              <button
                type="button"
                className="btn btn--secondary btn--sm"
                disabled={loadingDeps}
                onClick={() => setReloadTick((t) => t + 1)}
              >
                <RefreshIcon size={14} className={loadingDeps ? 'spin' : undefined} />
                <span>Tải lại</span>
              </button>
            }
          >
            {loadingPlans && (
              <StateNotice
                kind="loading"
                title="Đang tải danh sách kế hoạch…"
                description={
                  dataMode === 'mock'
                    ? 'Đang đọc kế hoạch mẫu từ MockDataService.'
                    : 'Đang gọi GET /api/v1/plans trên NestJS Backend.'
                }
              />
            )}

            {!loadingPlans && plansLoadError && (
              <StateNotice
                kind="error"
                title={plansLoadError.title}
                description={plansLoadError.message}
                actionLabel="Thử lại"
                onAction={() => setReloadTick((t) => t + 1)}
              />
            )}

            {!loadingPlans && !plansLoadError && storedPlans.length === 0 && (
              <StateNotice
                kind="empty"
                title="Chưa có kế hoạch nào được lưu"
                description={
                  dataMode === 'api'
                    ? 'GET /api/v1/plans trả 0 bản ghi trong PostgreSQL hiện tại.'
                    : 'Không có kế hoạch mẫu trong trạng thái mô phỏng này.'
                }
              />
            )}

            {!loadingPlans && !plansLoadError && storedPlans.length > 0 && (
              <div className="page-stack">
                <div className="cell-secondary">
                  Hiển thị {storedPlans.length}/
                  {plansPaginationInfo.totalAvailable} kế hoạch
                  {plansPaginationInfo.truncated ? ' (còn trang tiếp)' : ''}.
                </div>
                <div className="eir-queue-list">
                  {storedPlans.map((plan) => (
                    <button
                      key={plan.id}
                      type="button"
                      className={
                        activePlanDetail?.id === plan.id &&
                        activePlanOrigin !== 'research_base_control'
                          ? 'eir-queue-item eir-queue-item--active'
                          : 'eir-queue-item'
                      }
                      onClick={() => void inspectStoredPlan(plan.id)}
                    >
                      <div>
                        <div className="eir-queue-item__title">
                          Kế hoạch {formatPlanShortId(plan.id)} ·{' '}
                          {OBJECTIVE_MODE_META[plan.objectiveMode].shortLabel} (β
                          = {plan.riskBeta})
                        </div>
                        <div className="cell-secondary">
                          ID đầy đủ: <span className="cell-mono">{plan.id}</span>{' '}
                          · Tạo lúc {formatDateTimeVn(plan.createdAt)} ·{' '}
                          {plan.totalCostVnd !== null
                            ? formatVndString(plan.totalCostVnd)
                            : 'Chưa có tổng chi phí'}
                        </div>
                      </div>
                      <StatusBadge tone={PLAN_STATUS_TONE[plan.status]}>
                        {PLAN_LIFECYCLE_META[plan.status].label}
                      </StatusBadge>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </SectionCard>
        </div>
      </div>
    </div>
  )
}
