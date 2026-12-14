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
import { EntityIdPill } from '../ui/EntityIdPill'
import { KpiCard } from '../ui/KpiCard'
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
  const { dataService, dataMode, mockSimulation, capabilities } = useDataMode()
  // Plan creation runs only when the server reports it (POST /plans does not
  // exist yet); otherwise the primary action is an input check, never "run".
  const planCreateAvailable =
    dataMode === 'api' &&
    capabilities.kind === 'ready' &&
    capabilities.capabilities.planCreate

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

      if (planCreateAvailable && validation.formErrors.length === 0) {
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
      <details className="integration-diagnostics">
        <summary>Giới hạn lập kế hoạch vận hành</summary>
        <div className="integration-diagnostics__content">
          <p>Đọc kế hoạch đã lưu được hỗ trợ. Tạo và lưu kế hoạch vận hành chưa khả dụng nên nút ghi vẫn bị khóa.</p>
          <p>Optimizer nghiên cứu chạy riêng trên bộ BASE CONTROL synthetic; không thay thế các lô hàng F2 đang chọn và không nhận tuyến TV2 chưa xác minh.</p>
        </div>
      </details>

      <div className="two-col-grid">
        <SectionCard
          title="Cấu hình bài toán tối ưu tuần (F5)"
          description="Chọn lô hàng đủ điều kiện, nhập tham số và kiểm tra các dữ liệu còn thiếu trước khi lập kế hoạch."
          headerRight={
            dataMode === 'mock' ? (
              <StatusBadge
                tone={
                  effectiveMode === 'research_base_control' ? 'info' : 'warning'
                }
                dot
              >
                {effectiveMode === 'research_base_control'
                  ? 'NGHIÊN CỨU · synthetic'
                  : effectiveMode === 'fixture_preview'
                    ? 'Mẫu trạng thái · mô phỏng'
                    : 'Kiểm tra đầu vào · mô phỏng'}
              </StatusBadge>
            ) : (
              <StatusBadge tone="warning">Ghi kế hoạch chưa khả dụng</StatusBadge>
            )
          }
        >
          <form className="catalog-form" noValidate onSubmit={handleSubmit}>
            {dataMode === 'mock' && (
              <div className="f4-mode-box">
                <span className="f4-mode-box__label">
                  Chế độ xem trước:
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
                    Kiểm tra dữ liệu đầu vào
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
                    Mẫu trạng thái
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
                    ? 'Kiểm tra lô hàng đã chọn, ngưỡng rủi ro và các thông tin còn thiếu. Chưa tạo kế hoạch.'
                    : effectiveMode === 'fixture_preview'
                      ? 'Chỉ hiển thị trạng thái mô phỏng; không tính kết quả từ lô hàng bạn vừa chọn.'
                      : 'Hiển thị kết quả BASE CONTROL synthetic đã lưu để tham khảo; đây không phải lần chạy optimizer mới và không dùng lô hàng F2 đang chọn.'}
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
                      ? 'Đang đọc dữ liệu mô phỏng (synthetic).'
                    : 'Đang tải lô hàng và danh mục đã lưu.'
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
                              {/* Business code above; the system id stays copyable (AUD-18). */}
                              <EntityIdPill id={s.id} label="Mã hệ thống" />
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
                            {meta.supportedInV1 ? 'Đang hỗ trợ' : 'Chờ nhóm mô hình'}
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
                  Từ 0 đến 1, tối đa 4 chữ số thập phân; hệ thống không tự điền.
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
                  placeholder="Để trống nếu chưa xác định"
                />
                <span className="field-hint">
                  Bỏ trống nếu chưa xác định (không được hiểu là 0).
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
                  placeholder="Để trống nếu chưa xác định"
                />
              </label>

              <label className="form-field">
                <span>Seed mô phỏng rủi ro (tùy chọn)</span>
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
                  placeholder="Bỏ trống để hệ thống tự sinh"
                />
              </label>
            </div>

            <div className="f4-scope-note">
              <strong>Chuyến sà lan (R2–R4) và khóa phân bổ (R6)</strong>{' '}
              Danh mục chuyến sà lan và thao tác khóa phân bổ chưa khả dụng. Lịch chạy TV2 vẫn chưa được xác minh và không được dùng để lập kế hoạch vận hành.
            </div>
              </>
            )}

            {dataMode === 'mock' && effectiveMode === 'fixture_preview' && (
              <div className="f4-mock-selector">
                <label className="form-field">
                  <span>Kịch bản trạng thái mẫu</span>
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
                    Dùng bộ 16 lô nghiên cứu BASE CONTROL synthetic, tách biệt với các lô hàng F2 đang chọn và danh sách kế hoạch đã lưu.
                  </span>
                </div>
                <div className="f5-status-box">
                  <span className="f5-status-box__label">Tham số của bộ nghiên cứu (chỉ đọc)</span>
                  <div className="cell-secondary cell-mono">
                    β = 0,1 (10%) · Giới hạn phát thải ε = 3.024 kgCO₂e · Chuyến nghiên cứu: SYN_J1, SYN_J2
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
                  <span>Xem kết quả mẫu (không tính từ lô đã chọn)</span>
                ) : dataMode === 'mock' &&
                  effectiveMode === 'research_base_control' ? (
                  <span>Nạp kết quả nghiên cứu BASE CONTROL (16 lô)</span>
                ) : planCreateAvailable ? (
                  <span>Kiểm tra &amp; chạy lập kế hoạch tuần</span>
                ) : (
                  <span>Kiểm tra dữ liệu đầu vào</span>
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
                        Dữ liệu đầu vào hợp lệ · chưa thể chạy tối ưu vận hành
                      </p>
                      <p className="f4-warning-box__desc">
                        Lô hàng và tham số đã qua kiểm tra. Hệ thống chưa tạo
                        kế hoạch và không tự sinh kết quả thay thế. Kết quả tối
                        ưu MILP đã kiểm chứng hiện chỉ có ở mục{' '}
                        <a href="#/planning?tab=hybrid">Nghiên cứu Hybrid</a>.
                      </p>
                    </div>
                  </div>
                )}

                {preflightResult.contractWarnings.length > 0 && (
                  <div className="f4-stale-banner" role="note">
                    <InfoIcon size={16} />
                    <div>
                      <strong>Lưu ý về tham số:</strong>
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
                    Còn thiếu để chạy tối ưu vận hành:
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
                    ? 'Sẵn sàng đọc kế hoạch đã lưu'
                    : 'Chưa có kết quả kiểm tra hoặc mẫu F5'
                }
                description={
                  dataMode === 'api'
                    ? 'Chọn một kế hoạch đã lưu bên dưới để xem chi tiết. Kiểm tra cấu hình không ghi kế hoạch.'
                    : 'Chọn lô hàng và tham số bên trái rồi bấm "Kiểm tra dữ liệu đầu vào", hoặc chuyển sang "Mẫu trạng thái" để xem hình dạng kết quả mẫu.'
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
                        ? 'KẾ HOẠCH ĐÃ LƯU'
                      : f6Bundle.dataOrigin === 'research_base_control'
                        ? 'NGHIÊN CỨU · BASE CONTROL · synthetic'
                        : 'DỮ LIỆU MÔ PHỎNG · synthetic'}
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
                        <span>Quy mô bộ nghiên cứu</span>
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
                            {formatDateTimeVn(trip.arrivalAt)}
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
                        ? 'Các giá trị đầu vào và kết quả nghiên cứu đã khớp khi đối soát.'
                        : f6Bundle.researchSummary.mismatches.join(' ')}
                    </div>
                  </div>
                )}

                <div className="f5-status-split">
                  <div className="f5-status-box">
                          <span className="f5-status-box__label">Trạng thái kế hoạch</span>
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
                  <KpiCard
                    label="Chi phí vận tải"
                    value={
                      f6Bundle.totalCostVnd !== null
                        ? formatVndString(f6Bundle.totalCostVnd)
                        : 'Chưa có dữ liệu'
                    }
                    accent="teal"
                  />
                  <KpiCard
                    label="Tổng phát thải"
                    value={f6Bundle.totalCo2eKg !== null ? f6Bundle.totalCo2eKg : 'Chưa có dữ liệu'}
                    unit={f6Bundle.totalCo2eKg !== null ? 'kgCO₂e' : undefined}
                    accent="green"
                  />
                </div>

                <div className="f5-handoff-box">
                  <div className="f5-handoff-box__content">
                    <div className="f4-result-badges">
                      <strong>Đầu ra bàn giao sang màn hình F6:</strong>
                      <EntityIdPill id={f6Bundle.planId} label="Plan ID" />
                      <span>
                        {formatDateTimeVn(f6Bundle.windowStart)} →{' '}
                        {formatDateTimeVn(f6Bundle.windowEnd)} ·{' '}
                        {f6Bundle.allocations.length} phân bổ
                      </span>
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
                ? 'Kế hoạch đã lưu'
                : 'Kế hoạch mô phỏng'
            }
            description={
              dataMode === 'api'
                ? 'Danh sách chỉ đọc; tạo và lưu kế hoạch vận hành chưa khả dụng.'
                : 'Dữ liệu mô phỏng dùng để kiểm tra giao diện; không phải kết quả vận hành.'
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
                    ? 'Đang đọc kế hoạch mô phỏng.'
                    : 'Đang tải danh sách kế hoạch đã lưu.'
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
                    ? 'Hiện chưa có kế hoạch đã lưu.'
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
