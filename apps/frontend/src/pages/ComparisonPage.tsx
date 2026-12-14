import { useEffect, useState, useSyncExternalStore } from 'react'
import { ExperimentalCostComparison } from '../components/comparison/ExperimentalCostComparison'
import { formatApiError, isAbortError } from '../api/client'
import { ComparisonCharts, ModalSplitComparisonSection } from '../components/comparison/ComparisonCharts'
import { GreenLogisticsDashboard } from '../components/comparison/GreenLogisticsDashboard'
import { HybridModeComparisonView } from '../components/research/HybridModeComparisonView'
import {
  AlertCircleIcon,
  InfoIcon,
  RefreshIcon,
} from '../components/icons/AppIcons'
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
import type {
  F7AlternativeAvailability,
  F7AlternativeSummary,
  F7ComparisonBundle,
} from '../types/comparison'
import {
  DOMAIN_DATA_STATUS_LABELS,
  OBJECTIVE_MODE_META,
  PLAN_LIFECYCLE_META,
  SOLVER_STATUS_META,
  type PlanStatus,
  type PlanSummaryRecord,
  type SolverStatus,
} from '../types/planning'
import {
  buildF7ComparisonBundle,
  formatCo2eDifference,
  formatCo2eKg,
  formatCo2eTonnesFromKg,
  formatCostDifference,
  formatSharePercent,
} from '../utils/comparisonHelpers'
import { loadComparisonPlan, readComparisonSelection, resolveComparisonTarget } from '../utils/comparisonPlanRequest'
import {
  formatDateTimeVn,
  formatVndString,
} from '../utils/formatters'
import {
  buildF6PlanBundle,
  fetchAllPaginated,
  formatPlanShortId,
} from '../utils/planningHelpers'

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

const AVAILABILITY_BADGE_META: Record<
  F7AlternativeAvailability,
  { label: string; tone: BadgeTone }
> = {
  available: { label: 'Có kết quả', tone: 'success' },
  infeasible: { label: 'Không khả thi', tone: 'danger' },
  pending_result: { label: 'Chưa có kết quả MILP', tone: 'neutral' },
  missing_baseline: { label: 'Chưa có dữ liệu', tone: 'neutral' },
  api_not_implemented: { label: 'Chờ Backend F7 API', tone: 'warning' },
  unverified_scope: { label: 'Chưa xác minh phạm vi', tone: 'warning' },
  incompatible_scope: { label: 'Lệch phạm vi dữ liệu', tone: 'danger' },
}


function getFeasibilityLabel(alt: F7AlternativeSummary): string {
  if (alt.availability !== 'available' && alt.availability !== 'infeasible') {
    return AVAILABILITY_BADGE_META[alt.availability].label
  }
  if (alt.availability === 'infeasible' || alt.isFeasible === false) {
    return alt.solverStatus
      ? SOLVER_STATUS_META[alt.solverStatus].label
      : 'Không khả thi'
  }
  if (alt.solverStatus) return SOLVER_STATUS_META[alt.solverStatus].label
  if (alt.planStatus) return PLAN_LIFECYCLE_META[alt.planStatus].label
  return 'Khả thi'
}

function subscribeToHash(onChange: () => void) {
  window.addEventListener('hashchange', onChange)
  return () => window.removeEventListener('hashchange', onChange)
}

function readHash() {
  return typeof window === 'undefined' ? '' : window.location.hash
}

/** Hybrid research mode comparison: offline verified evidence only, no plan or API state. */
function HybridComparisonPage({ hash }: { hash: string }) {
  return (
    <div className="page-stack">
      <PageHeader
        title="So sánh mode · Nghiên cứu Hybrid"
        subtitle="So sánh Chi phí thấp nhất, Cân bằng và Xanh nhất của một kịch bản Hybrid đã chạy offline."
        stageLabel="Nghiên cứu offline"
        stageTone="info"
        actions={
          <button type="button" className="btn btn--secondary" onClick={() => navigateToHash('#/comparison')}>
            So sánh kế hoạch
          </button>
        }
      />
      <HybridModeComparisonView requestedScenarioId={getHashQueryParam(hash, 'scenario')} />
    </div>
  )
}

export function ComparisonPage() {
  const hash = useSyncExternalStore(subscribeToHash, readHash, readHash)
  const { dataMode } = useDataMode()
  if (getHashQueryParam(hash, 'view') === 'tlc') {
    return dataMode === 'api' && getHashQueryParam(hash, 'source') === 'api'
      ? <ExperimentalCostComparison planId={getHashQueryParam(hash, 'planId')} />
      : <SectionCard title="F7 TLC nghiên cứu"><p>Chuyển sang Backend để đọc kết quả thử nghiệm đã lưu. Không thay bằng dữ liệu mô phỏng.</p></SectionCard>
  }
  return getHashQueryParam(hash, 'view') === 'hybrid' ? <HybridComparisonPage hash={hash} /> : <PlanComparisonPage />
}

function PlanComparisonPage() {
  const { dataService, dataMode, mockSimulation, mockVersion } = useDataMode()
  const hash = useSyncExternalStore(subscribeToHash, readHash, readHash)
  const tab = getHashQueryParam(hash, 'tab') === 'green' ? 'green' : 'comparison'
  const hashState = readComparisonSelection(hash)
  const [reloadTick, setReloadTick] = useState(0)
  const listDepsKey = JSON.stringify([dataMode, mockSimulation, mockVersion, reloadTick])
  const [list, setList] = useState<{
    key: string
    plans: PlanSummaryRecord[]
    error: ReturnType<typeof formatApiError> | null
  } | null>(null)
  const currentList = list?.key === listDepsKey ? list : null
  const plans = currentList?.plans ?? []
  const target = resolveComparisonTarget(hashState, dataMode, BASE_CONTROL_PLAN_ID, plans[0]?.id)
  const isResearchSelected = target.research
  const foreignSourceBlocked = target.blocked
  const effectiveServicePlanId = target.planId
  const loadingList = !isResearchSelected && !currentList

  useEffect(() => {
    if (isResearchSelected) return
    const controller = new AbortController()
    fetchAllPaginated(
      (page, signal) => dataService.listPlans({ page, limit: 50 }, signal),
      controller.signal,
    )
      .then(({ items }) => {
        if (controller.signal.aborted) return
        setList({ key: listDepsKey, plans: items, error: null })
      })
      .catch((error: unknown) => {
        if (isAbortError(error) || controller.signal.aborted) return
        setList({ key: listDepsKey, plans: [], error: formatApiError(error) })
      })
    return () => controller.abort()
  }, [dataService, isResearchSelected, listDepsKey])

  // Give every selection its own identity, including a revisit to the same UUID.
  const requestKey = JSON.stringify([effectiveServicePlanId, hashState.planId, hashState.source, hashState.explicitEmpty, listDepsKey])
  const [detailState, setDetailState] = useState<{
    requestKey: string
    data: Awaited<ReturnType<typeof loadComparisonPlan>> | null
    error: ReturnType<typeof formatApiError> | null
  } | null>(null)

  useEffect(() => {
    if (!effectiveServicePlanId) return
    const controller = new AbortController()
    loadComparisonPlan(dataService, effectiveServicePlanId, controller.signal)
      .then((data) => {
        if (controller.signal.aborted) return
        setDetailState({ requestKey, data, error: null })
      })
      .catch((error: unknown) => {
        if (isAbortError(error) || controller.signal.aborted) return
        setDetailState({ requestKey, data: null, error: formatApiError(error) })
      })
    return () => controller.abort()
  }, [dataService, effectiveServicePlanId, requestKey])

  const currentDetail = effectiveServicePlanId && detailState?.requestKey === requestKey ? detailState : null
  const loadingDetail = Boolean(effectiveServicePlanId) && currentDetail === null
  const activeListError = isResearchSelected ? null : currentList?.error
  const activeDetailError = currentDetail?.error
  const activeLoadedPlan = currentDetail?.data
  const f6Bundle = isResearchSelected
    ? getBaseControlResearchBundle().bundle
    : activeLoadedPlan ? buildF6PlanBundle(activeLoadedPlan.detail, [], dataMode === 'api' ? 'real_read_api' : 'mock_ui_shape_only') : null
  const f7Bundle: F7ComparisonBundle | null = f6Bundle ? buildF7ComparisonBundle({
    f6Bundle,
    baselineResponse: activeLoadedPlan?.baselineResponse ?? null,
    apiBaselineNotImplemented: activeLoadedPlan?.apiBaselineNotImplemented,
  }) : null

  const selectValue = isResearchSelected
    ? `research:${BASE_CONTROL_PLAN_ID}`
    : hashState.explicitEmpty
      ? ''
      : effectiveServicePlanId
        ? `${dataMode === 'api' ? 'api' : 'mock'}:${effectiveServicePlanId}`
        : ''

  const handlePlanChange = (val: string) => {
    if (!val) {
      navigateToHash(getComparisonHash('none', undefined, tab))
      return
    }
    const [src, ...rest] = val.split(':')
    const pid = rest.join(':')
    if (src === 'research') {
      navigateToHash(getComparisonHash(pid, 'research', tab))
    } else if (src === 'api') {
      navigateToHash(getComparisonHash(pid, 'api', tab))
    } else {
      navigateToHash(getComparisonHash(pid, 'mock', tab))
    }
  }

  const currentSourceForNav: ResultsSourceQuery = isResearchSelected
    ? 'research'
    : dataMode === 'api'
      ? 'api'
      : 'mock'

  const alternatives: F7AlternativeSummary[] = f7Bundle
    ? [f7Bundle.optimal, f7Bundle.allTruck, f7Bundle.heuristic]
    : []
  const tabPlanId = hashState.explicitEmpty ? 'none' : hashState.planId
  const tabSource = hashState.source ?? undefined

  if (dataMode === 'api' && !foreignSourceBlocked && activeLoadedPlan?.detail.inputSnapshot.costAlignment != null) {
    return <ExperimentalCostComparison planId={effectiveServicePlanId} />
  }

  return (
    <div className="page-stack">
      <PageHeader
        title={tab === 'green' ? 'Hiệu quả logistics xanh' : 'So sánh phương án'}
        subtitle={tab === 'green'
          ? 'Xem phát thải, cường độ theo TEU và tương quan chi phí – CO₂e của kế hoạch đang chọn.'
          : 'Đối chiếu các phương án trên cùng tập lô hàng khi dữ liệu so sánh khả dụng.'}
        stageLabel={
          f7Bundle
            ? f7Bundle.dataOrigin === 'research_base_control'
              ? 'Nghiên cứu · synthetic'
              : f7Bundle.dataOrigin === 'real_read_api'
                ? 'Kế hoạch đã lưu'
                : 'Dữ liệu mô phỏng'
            : dataMode === 'api'
              ? 'Dữ liệu Backend'
              : 'Dữ liệu mô phỏng'
        }
        stageTone={
          f7Bundle?.dataOrigin === 'research_base_control'
            ? 'info'
            : dataMode === 'api'
              ? 'success'
              : 'warning'
        }
        actions={
          <div className="f6-header-controls">
            <select
              className="f6-plan-select"
              aria-label={tab === 'green' ? 'Chọn kế hoạch cho dashboard F11' : 'Chọn kế hoạch F7 để so sánh'}
              value={selectValue}
              onChange={(e) => handlePlanChange(e.target.value)}
            >
              <option value="">-- Chưa chọn kế hoạch --</option>
              {dataMode === 'mock' && (
                <optgroup label="Bộ nghiên cứu · synthetic">
                  <option value={`research:${BASE_CONTROL_PLAN_ID}`}>
                    BASE CONTROL · 16 lô · chỉ đọc
                  </option>
                </optgroup>
              )}
              <optgroup
                label={
                  dataMode === 'api'
                    ? 'Kế hoạch đã lưu'
                    : 'Dữ liệu mô phỏng · synthetic'
                }
              >
                {hashState.planId &&
                  !isResearchSelected &&
                  !foreignSourceBlocked &&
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
              disabled={!f7Bundle}
              onClick={() => {
                if (!f7Bundle) return
                navigateToHash(
                  getResultsHash(f7Bundle.planId, currentSourceForNav),
                )
              }}
            >
              Xem kết quả F6
            </button>
            <button
              type="button"
              className="btn btn--secondary"
              onClick={() => {
                navigateToHash('#/planning?tab=f5')
              }}
            >
              Quay lại F5
            </button>
            <button
              type="button"
              className="btn btn--secondary"
              onClick={() => navigateToHash('#/comparison?view=hybrid')}
            >
              Nghiên cứu Hybrid
            </button>
          </div>
        }
      />

      <div>
        <nav className="segmented" aria-label="Chế độ xem So sánh & Xanh">
          <a href={getComparisonHash(tabPlanId, tabSource)} aria-current={tab === 'comparison' ? 'page' : undefined} className={`segmented__btn${tab === 'comparison' ? ' segmented__btn--active' : ''}`}>
            So sánh phương án
          </a>
          <a href={getComparisonHash(tabPlanId, tabSource, 'green')} aria-current={tab === 'green' ? 'page' : undefined} className={`segmented__btn${tab === 'green' ? ' segmented__btn--active' : ''}`}>
            Logistics xanh
          </a>
        </nav>
      </div>

      {tab === 'green' && dataMode === 'api' && (
        <p className="cell-secondary" role="status">API tổng hợp theo tuần và bộ nghiệm F11 đang chờ bàn giao.</p>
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
                Nguồn trong đường dẫn là <code>{hashState.source}</code>. Hãy chọn
                kế hoạch phù hợp hoặc chuyển chế độ dữ liệu.
              </p>
            </div>
            {plans[0]?.id && (
              <div>
                <button
                  type="button"
                  className="btn btn--secondary btn--sm"
                  onClick={() => {
                    navigateToHash(getComparisonHash(plans[0].id, dataMode, tab))
                  }}
                >
                  Mở kế hoạch đầu tiên của chế độ hiện tại
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {(loadingList || loadingDetail) && (
        <StateNotice
          kind="loading"
          title="Đang nạp dữ liệu so sánh F7 / F11…"
          description={
            dataMode === 'api'
              ? 'Đang tải kế hoạch đã chọn; dữ liệu không được thay bằng kết quả mô phỏng.'
              : 'Đang tải kế hoạch và dữ liệu đối chứng mô phỏng.'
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

      {!loadingList &&
        !activeListError &&
        !loadingDetail &&
        !activeDetailError &&
        !foreignSourceBlocked &&
        !f7Bundle && (
          <StateNotice
            kind="empty"
            title={
              plans.length === 0 && dataMode === 'api'
                ? 'Chưa có kế hoạch nào từ Backend'
                : plans.length === 0
                  ? 'Không có kế hoạch khả dụng để so sánh'
                  : 'Chưa chọn kế hoạch so sánh'
            }
            description={
              plans.length === 0
                ? 'Hãy chạy hoặc tạo kế hoạch F5 trước, hoặc chuyển sang bộ nghiên cứu BASE CONTROL ở chế độ Mock để xem mẫu MILP.'
                : 'Chọn một kế hoạch trong danh sách phía trên hoặc đi từ màn hình Kết quả F6 để đối chiếu ba phương án.'
            }
          />
        )}

      {tab === 'green' && !loadingDetail && !activeDetailError && f6Bundle && f7Bundle && (
        <GreenLogisticsDashboard key={`${f6Bundle.dataOrigin}:${f6Bundle.planId}:${mockVersion}`} plan={f6Bundle} comparison={f7Bundle} />
      )}

      {tab === 'comparison' && !loadingDetail &&
        !activeDetailError &&
        f7Bundle && (
          <>
            {activeLoadedPlan?.apiBaselineNotice && (
              <div className="f4-warning-box" role="status">
                <InfoIcon size={18} />
                <div>
                  <p className="f4-warning-box__title">
                    {activeLoadedPlan.apiBaselineNotImplemented
                      ? 'Chờ Backend triển khai API đối chứng F7'
                      : 'Không tải được dữ liệu đối chứng'}
                  </p>
                  <p className="f4-warning-box__desc">
                    {activeLoadedPlan.apiBaselineNotice}
                  </p>
                </div>
              </div>
            )}

            {/* A. Thông tin phạm vi kế hoạch đang so sánh */}
            <SectionCard
              title="A. Phạm vi kế hoạch &amp; Nguồn dữ liệu đối chiếu"
              description="Chênh lệch chỉ hiển thị với phương án đã đối chiếu phạm vi và định nghĩa chỉ tiêu."
              headerRight={
                <div className="f4-result-badges">
                  <StatusBadge
                    tone={
                      f7Bundle.dataOrigin === 'real_read_api'
                        ? 'success'
                        : f7Bundle.dataOrigin === 'research_base_control'
                          ? 'info'
                          : 'warning'
                    }
                    dot
                  >
                    {f7Bundle.dataOrigin === 'real_read_api'
                      ? 'Nguồn: Kế hoạch đã lưu'
                      : f7Bundle.dataOrigin === 'research_base_control'
                        ? 'Nguồn: Nghiên cứu TV1 (BASE CONTROL)'
                        : 'Nguồn: Dữ liệu mô phỏng'}
                  </StatusBadge>
                  <StatusBadge
                    tone={f7Bundle.domainDataStatus === 'real' ? 'success' : 'neutral'}
                  >
                    {DOMAIN_DATA_STATUS_LABELS[f7Bundle.domainDataStatus]}
                  </StatusBadge>
                </div>
              }
            >
              <div className="f7-meta-grid">
                <div className="f7-meta-item">
                  <span>Mã kế hoạch</span>
                  <div>
                    {f7Bundle.scenarioId ? (
                      <strong title={f7Bundle.planId}>{f7Bundle.scenarioId}</strong>
                    ) : (
                      <EntityIdPill id={f7Bundle.planId} />
                    )}
                  </div>
                </div>
                <div className="f7-meta-item">
                  <span>Khoảng thời gian (Asia/Ho_Chi_Minh)</span>
                  <strong>
                    {formatDateTimeVn(f7Bundle.windowStart)} →{' '}
                    {formatDateTimeVn(f7Bundle.windowEnd)}
                  </strong>
                </div>
                <div className="f7-meta-item">
                  <span>Mục tiêu &amp; Rủi ro β</span>
                  <strong>
                    {OBJECTIVE_MODE_META[f7Bundle.objectiveMode].label} · β ={' '}
                    <span className="cell-num">{f7Bundle.riskBeta}</span>
                  </strong>
                </div>
                <div className="f7-meta-item">
                  <span>Trạng thái &amp; Phiên bản Solver</span>
                  <div className="f7-inline-badges">
                    <StatusBadge tone={PLAN_STATUS_TONE[f7Bundle.planStatus]} dot>
                      {PLAN_LIFECYCLE_META[f7Bundle.planStatus].label}
                    </StatusBadge>
                    {f7Bundle.solverStatus && (
                      <StatusBadge tone={SOLVER_STATUS_TONE[f7Bundle.solverStatus]}>
                        {SOLVER_STATUS_META[f7Bundle.solverStatus].label}
                      </StatusBadge>
                    )}
                    <span className="cell-secondary cell-mono">
                      {f7Bundle.solverVersion ?? 'Chưa ghi nhận solver'}
                    </span>
                  </div>
                </div>
                <div className="f7-meta-item">
                  <span>Quy mô tập lô hàng</span>
                  <strong className="cell-num">
                    {f7Bundle.shipmentCount === null ? 'Chưa có số lô' : `${f7Bundle.shipmentCount} lô`} ·{' '}
                    {f7Bundle.containerCount !== null
                      ? `${f7Bundle.containerCount} cont`
                      : 'Thiếu cont'}{' '}
                    ·{' '}
                    {f7Bundle.teuTotal !== null
                      ? `${f7Bundle.teuTotal} TEU`
                      : 'Thiếu TEU'}
                  </strong>
                </div>
                <div className="f7-meta-item">
                  <span>Giới hạn phát thải ε</span>
                  <strong className="cell-num">
                    {f7Bundle.emissionLimitKg !== null
                      ? `${f7Bundle.emissionLimitKg} kgCO₂e`
                      : 'Không giới hạn'}
                  </strong>
                </div>
              </div>
            </SectionCard>

            {/* B. Ba thẻ phương án so sánh */}
            <section aria-label="Ba phương án so sánh F7">
              <div className="f7-alternatives-grid">
                {alternatives.map((alt) => {
                  const availBadge = AVAILABILITY_BADGE_META[alt.availability]
                  const showVsTruck =
                    alt.key === 'optimal' && f7Bundle.costVsAllTruck.comparable
                  const showVsHeuristic =
                    alt.key === 'optimal' && f7Bundle.costVsHeuristic.comparable

                  return (
                    <article
                      key={alt.key}
                      className={`f7-alt-card f7-alt-card--${alt.key}`}
                      style={{ '--f7-accent': alt.accentColor } as React.CSSProperties}
                    >
                      <header className="f7-alt-card__head">
                        <div>
                          <span className="f7-alt-card__tag">{alt.badgeText}</span>
                          <h3 className="f7-alt-card__title">{alt.label}</h3>
                        </div>
                        <StatusBadge tone={availBadge.tone} dot>
                          {availBadge.label}
                        </StatusBadge>
                      </header>

                      {alt.availabilityReason && (
                        <div className="f7-alt-card__notice">
                          {alt.availabilityReason}
                        </div>
                      )}

                      <div className="f7-alt-card__hero">
                        <div className="f7-hero-metric">
                          <span>Chi phí vận tải</span>
                          <strong className="cell-num">
                            {alt.availability === 'available' &&
                            alt.totalCostVnd !== null
                              ? formatVndString(alt.totalCostVnd)
                              : alt.availability === 'infeasible'
                                ? 'Không khả thi'
                                : 'Chưa có kết quả'}
                          </strong>
                          {(showVsTruck || showVsHeuristic) && (
                            <small className="f7-delta-line">
                              {showVsTruck && f7Bundle.costVsAllTruck.deltaVnd !== null && (
                                <span>
                                  So với All-Truck:{' '}
                                  {formatCostDifference(f7Bundle.costVsAllTruck)}
                                </span>
                              )}
                              {showVsHeuristic &&
                                f7Bundle.costVsHeuristic.deltaVnd !== null && (
                                  <span>
                                    So với Heuristic:{' '}
                                    {formatCostDifference(f7Bundle.costVsHeuristic)}
                                  </span>
                                )}
                            </small>
                          )}
                        </div>

                        <div className="f7-hero-metric">
                          <span>Tổng phát thải CO₂e</span>
                          <strong className="cell-num">
                            {alt.availability === 'available' &&
                            alt.totalCo2eKg !== null
                              ? formatCo2eKg(alt.totalCo2eKg)
                              : alt.availability === 'infeasible'
                                ? 'Không khả thi'
                                : 'Chưa có kết quả'}
                          </strong>
                          {alt.availability === 'available' &&
                            alt.totalCo2eKg !== null && (
                              <small className="cell-secondary">
                                {formatCo2eTonnesFromKg(alt.totalCo2eKg)}
                                {alt.co2eKgPerTeu !== null
                                  ? ` · ${alt.co2eKgPerTeu} kgCO₂e/TEU`
                                  : ''}
                              </small>
                            )}
                        </div>
                      </div>

                      <dl className="f7-alt-card__dl">
                        <div>
                          <dt>Tổng số lô</dt>
                          <dd className="cell-num">
                            {alt.shipmentCount !== null
                              ? `${alt.shipmentCount} lô`
                              : 'Chưa có'}
                          </dd>
                        </div>
                        <div>
                          <dt>Đường bộ / Đa phương thức (lô)</dt>
                          <dd className="cell-num">
                            {alt.roadShipmentCount !== null &&
                            alt.multimodalShipmentCount !== null
                              ? `${alt.roadShipmentCount} ROAD · ${alt.multimodalShipmentCount} ĐPT`
                              : 'Chưa có'}
                          </dd>
                        </div>
                        <div>
                          <dt>Tổng TEU / TEU đường thủy</dt>
                          <dd className="cell-num">
                            {alt.teuTotal !== null && alt.multimodalTeu !== null
                              ? `${alt.teuTotal} TEU (${alt.multimodalTeu} TEU thủy)`
                              : 'Chưa có'}
                          </dd>
                        </div>
                        <div>
                          <dt>Tỷ lệ TEU đường thủy</dt>
                          <dd className="cell-num">
                            {alt.waterwayTeuSharePercent !== null
                              ? formatSharePercent(alt.waterwayTeuSharePercent)
                              : 'Chưa có'}
                          </dd>
                        </div>
                        <div>
                          <dt>Thời gian vận chuyển</dt>
                          <dd>
                            {alt.aggregateTransitHours !== null
                              ? `${alt.aggregateTransitHours} giờ`
                              : 'Chưa được cung cấp'}
                          </dd>
                        </div>
                        <div>
                          <dt>Chỉ tiêu rủi ro lỡ tàu</dt>
                          <dd>
                            {alt.aggregateMissRisk !== null
                              ? alt.aggregateMissRisk
                              : 'Chưa được cung cấp'}
                          </dd>
                        </div>
                        <div>
                          <dt>Tính khả thi</dt>
                          <dd>{getFeasibilityLabel(alt)}</dd>
                        </div>
                        <div>
                          <dt>Nguồn dữ liệu</dt>
                          <dd>{alt.sourceLabel}</dd>
                        </div>
                      </dl>
                    </article>
                  )
                })}
              </div>
            </section>

            {/* C. Các biểu đồ so sánh F7 */}
            <SectionCard
              title="C. Biểu đồ so sánh phương án (F7)"
              description="Đối chiếu chi phí vận tải và phát thải CO₂e giữa các phương án trên cùng tập lô hàng."
            >
              <ComparisonCharts bundle={f7Bundle} showModalSplit={false} />
            </SectionCard>

            {/* Cơ cấu vận tải (section độc lập) */}
            <ModalSplitComparisonSection bundle={f7Bundle} />

            {/* D. Bảng đối chiếu chỉ tiêu chi tiết */}
            <SectionCard
              title="D. Bảng đối chiếu chỉ tiêu chi tiết"
              description="Đối chiếu từng nhóm chỉ tiêu giữa Tối ưu (MILP), Toàn bộ xe tải và Luật kinh nghiệm; giữ nguyên trạng thái thiếu dữ liệu."
            >
              <div className="table-wrap">
                <table className="data-table f7-compare-table">
                  <thead>
                    <tr>
                      <th>Nhóm / Chỉ tiêu</th>
                      <th>Tối ưu (MILP)</th>
                      <th>Toàn bộ xe tải</th>
                      <th>Luật kinh nghiệm</th>
                      <th>Tối ưu vs All-Truck</th>
                      <th>Tối ưu vs Heuristic</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr className="f7-table-group">
                      <td colSpan={6}>1. Chi phí vận tải</td>
                    </tr>
                    <tr>
                      <td>Chi phí vận tải (VND)</td>
                      <td className="cell-num">
                        {f7Bundle.optimal.availability === 'available' &&
                        f7Bundle.optimal.totalCostVnd !== null
                          ? formatVndString(f7Bundle.optimal.totalCostVnd)
                          : 'Chưa có / Không khả thi'}
                      </td>
                      <td className="cell-num">
                        {f7Bundle.allTruck.availability === 'available' &&
                        f7Bundle.allTruck.totalCostVnd !== null
                          ? formatVndString(f7Bundle.allTruck.totalCostVnd)
                          : 'Chưa có dữ liệu'}
                      </td>
                      <td className="cell-num">
                        {f7Bundle.heuristic.availability === 'available' &&
                        f7Bundle.heuristic.totalCostVnd !== null
                          ? formatVndString(f7Bundle.heuristic.totalCostVnd)
                          : 'Chưa có dữ liệu'}
                      </td>
                      <td className="cell-num">
                        {formatCostDifference(f7Bundle.costVsAllTruck)}
                      </td>
                      <td className="cell-num">
                        {formatCostDifference(f7Bundle.costVsHeuristic)}
                      </td>
                    </tr>

                    <tr className="f7-table-group">
                      <td colSpan={6}>2. Phát thải CO₂e</td>
                    </tr>
                    <tr>
                      <td>Tổng phát thải (kgCO₂e)</td>
                      <td className="cell-num">
                        {f7Bundle.optimal.availability === 'available'
                          ? formatCo2eKg(f7Bundle.optimal.totalCo2eKg)
                          : 'Chưa có / Không khả thi'}
                      </td>
                      <td className="cell-num">
                        {f7Bundle.allTruck.availability === 'available'
                          ? formatCo2eKg(f7Bundle.allTruck.totalCo2eKg)
                          : 'Chưa có dữ liệu'}
                      </td>
                      <td className="cell-num">
                        {f7Bundle.heuristic.availability === 'available'
                          ? formatCo2eKg(f7Bundle.heuristic.totalCo2eKg)
                          : 'Chưa có dữ liệu'}
                      </td>
                      <td className="cell-num">
                        {formatCo2eDifference(f7Bundle.co2eVsAllTruck)}
                      </td>
                      <td className="cell-num">
                        {formatCo2eDifference(f7Bundle.co2eVsHeuristic)}
                      </td>
                    </tr>
                    <tr>
                      <td>Cường độ phát thải (kgCO₂e / TEU)</td>
                      <td className="cell-num">
                        {f7Bundle.optimal.co2eKgPerTeu !== null
                          ? `${f7Bundle.optimal.co2eKgPerTeu} kgCO₂e/TEU`
                          : 'Chưa có dữ liệu'}
                      </td>
                      <td className="cell-num">
                        {f7Bundle.allTruck.co2eKgPerTeu !== null
                          ? `${f7Bundle.allTruck.co2eKgPerTeu} kgCO₂e/TEU`
                          : 'Chưa có dữ liệu'}
                      </td>
                      <td className="cell-num">
                        {f7Bundle.heuristic.co2eKgPerTeu !== null
                          ? `${f7Bundle.heuristic.co2eKgPerTeu} kgCO₂e/TEU`
                          : 'Chưa có dữ liệu'}
                      </td>
                      <td>—</td>
                      <td>—</td>
                    </tr>

                    <tr className="f7-table-group">
                      <td colSpan={6}>3. Phân bổ lô hàng (theo số lô)</td>
                    </tr>
                    <tr>
                      <td>ROAD / Đa phương thức (% lô ĐPT)</td>
                      <td className="cell-num">
                        {f7Bundle.optimal.roadShipmentCount !== null &&
                        f7Bundle.optimal.multimodalShipmentCount !== null
                          ? `${f7Bundle.optimal.roadShipmentCount} ROAD / ${f7Bundle.optimal.multimodalShipmentCount} ĐPT (${formatSharePercent(f7Bundle.optimal.multimodalShipmentSharePercent)})`
                          : 'Chưa có dữ liệu'}
                      </td>
                      <td className="cell-num">
                        {f7Bundle.allTruck.roadShipmentCount !== null &&
                        f7Bundle.allTruck.multimodalShipmentCount !== null
                          ? `${f7Bundle.allTruck.roadShipmentCount} ROAD / ${f7Bundle.allTruck.multimodalShipmentCount} ĐPT (${formatSharePercent(f7Bundle.allTruck.multimodalShipmentSharePercent)})`
                          : 'Chưa có dữ liệu'}
                      </td>
                      <td className="cell-num">
                        {f7Bundle.heuristic.roadShipmentCount !== null &&
                        f7Bundle.heuristic.multimodalShipmentCount !== null
                          ? `${f7Bundle.heuristic.roadShipmentCount} ROAD / ${f7Bundle.heuristic.multimodalShipmentCount} ĐPT (${formatSharePercent(f7Bundle.heuristic.multimodalShipmentSharePercent)})`
                          : 'Chưa có dữ liệu'}
                      </td>
                      <td>—</td>
                      <td>—</td>
                    </tr>

                    <tr className="f7-table-group">
                      <td colSpan={6}>4. Container &amp; TEU</td>
                    </tr>
                    <tr>
                      <td>Tổng container (ROAD / ĐPT)</td>
                      <td className="cell-num">
                        {f7Bundle.optimal.containerCount !== null &&
                        f7Bundle.optimal.roadContainerCount !== null &&
                        f7Bundle.optimal.multimodalContainerCount !== null
                          ? `${f7Bundle.optimal.containerCount} cont (${f7Bundle.optimal.roadContainerCount} / ${f7Bundle.optimal.multimodalContainerCount})`
                          : 'Chưa có dữ liệu'}
                      </td>
                      <td className="cell-num">
                        {f7Bundle.allTruck.containerCount !== null &&
                        f7Bundle.allTruck.roadContainerCount !== null &&
                        f7Bundle.allTruck.multimodalContainerCount !== null
                          ? `${f7Bundle.allTruck.containerCount} cont (${f7Bundle.allTruck.roadContainerCount} / ${f7Bundle.allTruck.multimodalContainerCount})`
                          : 'Chưa có dữ liệu'}
                      </td>
                      <td className="cell-num">
                        {f7Bundle.heuristic.containerCount !== null &&
                        f7Bundle.heuristic.roadContainerCount !== null &&
                        f7Bundle.heuristic.multimodalContainerCount !== null
                          ? `${f7Bundle.heuristic.containerCount} cont (${f7Bundle.heuristic.roadContainerCount} / ${f7Bundle.heuristic.multimodalContainerCount})`
                          : 'Chưa có dữ liệu'}
                      </td>
                      <td>—</td>
                      <td>—</td>
                    </tr>
                    <tr>
                      <td>Tổng TEU · TEU đường thủy (% TEU thủy)</td>
                      <td className="cell-num">
                        {f7Bundle.optimal.teuTotal !== null &&
                        f7Bundle.optimal.multimodalTeu !== null
                          ? `${f7Bundle.optimal.teuTotal} TEU · ${f7Bundle.optimal.multimodalTeu} TEU (${formatSharePercent(f7Bundle.optimal.waterwayTeuSharePercent)})`
                          : 'Chưa có dữ liệu'}
                      </td>
                      <td className="cell-num">
                        {f7Bundle.allTruck.teuTotal !== null &&
                        f7Bundle.allTruck.multimodalTeu !== null
                          ? `${f7Bundle.allTruck.teuTotal} TEU · ${f7Bundle.allTruck.multimodalTeu} TEU (${formatSharePercent(f7Bundle.allTruck.waterwayTeuSharePercent)})`
                          : 'Chưa có dữ liệu'}
                      </td>
                      <td className="cell-num">
                        {f7Bundle.heuristic.teuTotal !== null &&
                        f7Bundle.heuristic.multimodalTeu !== null
                          ? `${f7Bundle.heuristic.teuTotal} TEU · ${f7Bundle.heuristic.multimodalTeu} TEU (${formatSharePercent(f7Bundle.heuristic.waterwayTeuSharePercent)})`
                          : 'Chưa có dữ liệu'}
                      </td>
                      <td>—</td>
                      <td>—</td>
                    </tr>

                    <tr className="f7-table-group">
                      <td colSpan={6}>5. Thời gian &amp; 6. Rủi ro</td>
                    </tr>
                    <tr>
                      <td>Thời gian vận chuyển tổng hợp</td>
                      <td>
                        {f7Bundle.optimal.aggregateTransitHours !== null
                          ? `${f7Bundle.optimal.aggregateTransitHours} giờ`
                          : 'Chưa được cung cấp'}
                      </td>
                      <td>
                        {f7Bundle.allTruck.aggregateTransitHours !== null
                          ? `${f7Bundle.allTruck.aggregateTransitHours} giờ`
                          : 'Chưa được cung cấp'}
                      </td>
                      <td>
                        {f7Bundle.heuristic.aggregateTransitHours !== null
                          ? `${f7Bundle.heuristic.aggregateTransitHours} giờ`
                          : 'Chưa được cung cấp'}
                      </td>
                      <td>—</td>
                      <td>—</td>
                    </tr>
                    <tr>
                      <td>Chỉ tiêu rủi ro lỡ tàu toàn kế hoạch</td>
                      <td>
                        {f7Bundle.optimal.aggregateMissRisk ??
                          'Chưa được cung cấp'}
                      </td>
                      <td>
                        {f7Bundle.allTruck.aggregateMissRisk ??
                          'Chưa được cung cấp'}
                      </td>
                      <td>
                        {f7Bundle.heuristic.aggregateMissRisk ??
                          'Chưa được cung cấp'}
                      </td>
                      <td>—</td>
                      <td>—</td>
                    </tr>

                    <tr className="f7-table-group">
                      <td colSpan={6}>7. Tính khả thi &amp; 8. Nguồn / Giả định</td>
                    </tr>
                    <tr>
                      <td>Trạng thái khả thi &amp; Validator R1–R7</td>
                      <td>
                        {getFeasibilityLabel(f7Bundle.optimal)}
                        {f7Bundle.optimal.validatorViolationsCount !== null
                          ? ` (${f7Bundle.optimal.validatorViolationsCount} vi phạm)`
                          : ''}
                      </td>
                      <td>{getFeasibilityLabel(f7Bundle.allTruck)}</td>
                      <td>{getFeasibilityLabel(f7Bundle.heuristic)}</td>
                      <td>—</td>
                      <td>—</td>
                    </tr>
                    <tr>
                      <td>Nguồn &amp; giả định phương án</td>
                      <td>{f7Bundle.optimal.sourceLabel}</td>
                      <td>{f7Bundle.allTruck.sourceLabel}</td>
                      <td>{f7Bundle.heuristic.sourceLabel}</td>
                      <td>{f7Bundle.allTruck.availability === 'available'
                        ? 'Đã đối chiếu phạm vi' : getFeasibilityLabel(f7Bundle.allTruck)}</td>
                      <td>{f7Bundle.heuristic.availability === 'available'
                        ? 'Đã đối chiếu phạm vi' : getFeasibilityLabel(f7Bundle.heuristic)}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </SectionCard>

            {/* E. Phần CO₂e cơ bản của F11 & Trạng thái/Giả định */}
            <SectionCard
              title="E. Trực quan hóa CO₂e cơ bản (F11) &amp; Đường đánh đổi Chi phí – Phát thải"
              description="Tổng hợp chỉ số CO₂e hiện có từ kết quả F7; không dựng đường Pareto giả khi chỉ có nghiệm mục tiêu rẻ nhất."
              headerRight={
                <StatusBadge tone="warning">F11 cơ bản · Chờ đa nghiệm TV1</StatusBadge>
              }
            >
              <div className="kpi-grid">
                <KpiCard
                  label="CO₂e phương án tối ưu"
                  value={
                    f7Bundle.optimal.availability === 'available'
                      ? formatCo2eKg(f7Bundle.f11Summary.optimalCo2eKg)
                      : 'Chưa có / Vô nghiệm'
                  }
                  accent="green"
                  hint={
                    f7Bundle.optimal.availability === 'available'
                      ? formatCo2eTonnesFromKg(f7Bundle.f11Summary.optimalCo2eKg)
                      : 'Không tính khi thiếu nghiệm'
                  }
                />
                <KpiCard
                  label="Chênh lệch CO₂e vs All-Truck"
                  value={formatCo2eDifference(f7Bundle.f11Summary.co2eVsAllTruck)}
                  accent="teal"
                  hint={
                    !f7Bundle.f11Summary.co2eVsAllTruck.comparable && f7Bundle.f11Summary.co2eVsAllTruck.note
                      ? f7Bundle.f11Summary.co2eVsAllTruck.note
                      : undefined
                  }
                />
                <KpiCard
                  label="Chênh lệch CO₂e vs Heuristic"
                  value={formatCo2eDifference(f7Bundle.f11Summary.co2eVsHeuristic)}
                  accent="cyan"
                  hint={
                    !f7Bundle.f11Summary.co2eVsHeuristic.comparable && f7Bundle.f11Summary.co2eVsHeuristic.note
                      ? f7Bundle.f11Summary.co2eVsHeuristic.note
                      : undefined
                  }
                />
                <KpiCard
                  label="Tỷ lệ TEU đi đường thủy"
                  value={
                    f7Bundle.f11Summary.waterwayTeuSharePercent !== null
                      ? formatSharePercent(f7Bundle.f11Summary.waterwayTeuSharePercent)
                      : 'Chưa có'
                  }
                  accent="navy"
                  hint={
                    f7Bundle.f11Summary.waterwayTeu !== null &&
                    f7Bundle.f11Summary.totalTeu !== null
                      ? `${f7Bundle.f11Summary.waterwayTeu}/${f7Bundle.f11Summary.totalTeu} TEU qua ICD–sà lan`
                      : 'Thiếu metadata TEU từng lô'
                  }
                />
              </div>

              <div className="f7-pareto-wait-box">
                <StateNotice
                  kind="empty"
                  title="Đường đánh đổi Chi phí – CO₂e (F11): đang chờ bộ nghiệm đa mục tiêu"
                  description={f7Bundle.f11Summary.paretoMessage}
                />
              </div>
            </SectionCard>

            <details className="f6-details-accordion">
              <summary>
                <InfoIcon size={15} />
                <span>
                  Nguồn dữ liệu, giả định và các hạng mục còn chờ TV1 / TV2 / TV5
                </span>
              </summary>
              <div className="f6-details-accordion__body">
                {f7Bundle.missingDependencies.length > 0 && (
                  <>
                    <strong>Hạng mục đang chờ bàn giao:</strong>
                    <ul className="eir-inline-list">
                      {f7Bundle.missingDependencies.map((item) => (
                        <li key={item}>{item}</li>
                      ))}
                    </ul>
                  </>
                )}
                <strong>Nguyên tắc &amp; giả định hiển thị:</strong>
                <ul className="eir-inline-list">
                  {f7Bundle.assumptions.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </div>
            </details>
          </>
        )}
    </div>
  )
}
