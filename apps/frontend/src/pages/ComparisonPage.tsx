import { useEffect, useState, useSyncExternalStore } from 'react'
import { ExperimentalCostComparison } from '../components/comparison/ExperimentalCostComparison'
import { SavedAllRoadComparison } from '../components/comparison/SavedAllRoadComparison'
import { formatApiError, isAbortError } from '../api/client'
import { UnifiedComparison } from '../components/comparison/UnifiedComparison'
import { comparisonBundleView } from '../components/comparison/comparisonPresentation'
import { GreenLogisticsDashboard } from '../components/comparison/GreenLogisticsDashboard'
import { HybridModeComparisonView } from '../components/research/HybridModeComparisonView'
import {
  AlertCircleIcon,
  InfoIcon,
  RefreshIcon,
} from '../components/icons/AppIcons'
import { PageHeader } from '../components/ui/PageHeader'
import { SectionCard } from '../components/ui/SectionCard'
import { StateNotice } from '../components/ui/StateNotice'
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
  F7ComparisonBundle,
} from '../types/comparison'
import {
  OBJECTIVE_MODE_META,
  PLAN_LIFECYCLE_META,
  type PlanSummaryRecord,
} from '../types/planning'
import {
  buildF7ComparisonBundle,
} from '../utils/comparisonHelpers'
import { loadComparisonPlan, readComparisonSelection, resolveComparisonTarget, savedResearchCostKind } from '../utils/comparisonPlanRequest'
import {
  formatDateTimeVn,
} from '../utils/formatters'
import {
  buildF6PlanBundle,
  fetchAllPaginated,
  formatPlanShortId,
} from '../utils/planningHelpers'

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
    <div className="page-stack f7-page-theme">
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

  const tabPlanId = hashState.explicitEmpty ? 'none' : hashState.planId
  const tabSource = hashState.source ?? undefined

  if (tab === 'comparison' && dataMode === 'api' && !foreignSourceBlocked && activeLoadedPlan && savedResearchCostKind(activeLoadedPlan.detail) === 'tlc') {
    return <ExperimentalCostComparison planId={effectiveServicePlanId} />
  }

  return (
    <div className="page-stack f7-page-theme">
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
            {activeLoadedPlan?.apiBaselineNotice && savedResearchCostKind(activeLoadedPlan.detail) !== 'legacy' && (
              <div className="f4-warning-box" role="status">
                <InfoIcon size={18} />
                <div>
                  <p className="f4-warning-box__title">
                    {savedResearchCostKind(activeLoadedPlan.detail) === 'legacy'
                      ? 'Kế hoạch Hybrid gốc chưa lưu đối chứng'
                      : activeLoadedPlan.apiBaselineNotImplemented
                      ? 'Chờ Backend triển khai API đối chứng F7'
                      : 'Không tải được dữ liệu đối chứng'}
                  </p>
                  <p className="f4-warning-box__desc">
                    {activeLoadedPlan.apiBaselineNotice}
                  </p>
                </div>
              </div>
            )}

            {dataMode === 'api' && activeLoadedPlan && savedResearchCostKind(activeLoadedPlan.detail) === 'legacy' ?
              <SavedAllRoadComparison key={f7Bundle.planId} plan={activeLoadedPlan.detail} fallback={<UnifiedComparison view={comparisonBundleView(f7Bundle)} />} /> :
            <UnifiedComparison key={f7Bundle.planId} view={comparisonBundleView(f7Bundle)}>
              <p>Thời gian: {formatDateTimeVn(f7Bundle.windowStart)} → {formatDateTimeVn(f7Bundle.windowEnd)} (Asia/Ho_Chi_Minh)</p>
              <p>β: {f7Bundle.riskBeta} · Giới hạn phát thải: {f7Bundle.emissionLimitKg ?? 'Không giới hạn'} · Solver: {f7Bundle.solverVersion ?? 'Chưa có'}</p>
              {[...f7Bundle.assumptions, ...f7Bundle.missingDependencies].map((item, i) => <p key={i}>{item}</p>)}
              <details><summary>Phạm vi, chỉ tiêu và truy vết gốc</summary><pre>{JSON.stringify({ alternatives: [f7Bundle.optimal, f7Bundle.allTruck, f7Bundle.heuristic], inputSnapshot: activeLoadedPlan?.detail.inputSnapshot, outputSnapshot: activeLoadedPlan?.detail.outputSnapshot, research: f6Bundle?.researchSummary }, null, 2)}</pre></details>
            </UnifiedComparison>}
          </>
        )}
    </div>
  )
}
