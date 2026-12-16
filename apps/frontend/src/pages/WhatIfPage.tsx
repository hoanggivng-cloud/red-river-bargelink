import { useEffect, useReducer, useState, useSyncExternalStore } from 'react'
import { formatApiError, isAbortError } from '../api/client'
import { PageHeader } from '../components/ui/PageHeader'
import { WhatIfResearchComparison } from '../components/research/WhatIfResearchComparison'
import { SectionCard } from '../components/ui/SectionCard'
import { StateNotice } from '../components/ui/StateNotice'
import { StatusBadge } from '../components/ui/StatusBadge'
import { navigateToHash } from '../config/navigation'
import { useDataMode } from '../context/useDataMode'
import { BASE_CONTROL_PLAN_ID, getBaseControlResearchBundle } from '../data/baseControlResearchAdapter'
import {
  DOMAIN_DATA_STATUS_LABELS,
  OBJECTIVE_MODE_META,
  PLAN_LIFECYCLE_META,
  type F6PlanResultBundle,
  type PlanSummaryRecord,
} from '../types/planning'
import { buildF7ComparisonBundle, formatCo2eKg, parseDecimalMetric } from '../utils/comparisonHelpers'
import { formatDateTimeVn, formatVndString } from '../utils/formatters'
import { readGreenPlan } from '../utils/greenDashboard'
import { fetchAllPaginated, formatPlanShortId } from '../utils/planningHelpers'
import {
  changeWhatIfDraft,
  EMPTY_WHAT_IF_DRAFT,
  formatWhatIfLevel,
  getWhatIfReferenceHash,
  isWhatIfReferenceStatus,
  loadWhatIfReference,
  resolveWhatIfReference,
  validateWhatIfDraft,
  WHAT_IF_SCENARIOS,
} from '../utils/whatIf'

type Target = ReturnType<typeof resolveWhatIfReference>
type Problem = ReturnType<typeof formatApiError>

const noData = 'Chưa có dữ liệu'
const percentFormat = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 })

function subscribeToHash(onChange: () => void) {
  window.addEventListener('hashchange', onChange)
  return () => window.removeEventListener('hashchange', onChange)
}

function readHash() {
  return typeof window === 'undefined' ? '' : window.location.hash
}

function WhatIfWorkspace({ target }: { target: Target }) {
  const { dataService } = useDataMode()
  const [draft, dispatch] = useReducer(changeWhatIfDraft, EMPTY_WHAT_IF_DRAFT)
  const [attempt, retry] = useState(0)
  const [detail, setDetail] = useState<{
    attempt: number
    plan: F6PlanResultBundle | null
    error: Problem | null
  } | null>(null)
  const planId = target.kind === 'read' ? target.planId : null
  const source = target.kind === 'read' ? target.source : null

  useEffect(() => {
    if (!planId || !source) return
    const controller = new AbortController()
    loadWhatIfReference(dataService, { planId, source }, controller.signal)
      .then((plan) => {
        if (!controller.signal.aborted) setDetail({ attempt, plan, error: null })
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted || isAbortError(error)) return
        setDetail({ attempt, plan: null, error: formatApiError(error) })
      })
    return () => controller.abort()
  }, [attempt, dataService, planId, source])

  const read = detail?.attempt === attempt ? detail : null
  const plan = target.kind === 'research' ? getBaseControlResearchBundle().bundle : read?.plan ?? null
  const comparison = plan ? buildF7ComparisonBundle({ f6Bundle: plan, baselineResponse: null }) : null
  const metrics = plan && comparison ? readGreenPlan(plan, comparison) : null
  const available = plan && isWhatIfReferenceStatus(plan.planStatus) && comparison?.optimal.availability === 'available' && metrics
  const research = plan?.researchSummary
  const validated = validateWhatIfDraft(draft)
  const scenario = WHAT_IF_SCENARIOS.find((item) => item.id === draft.scenarioId)
  const rows = available ? [
    ['Tổng chi phí kế hoạch', metrics.totalCostVnd === null ? noData : formatVndString(metrics.totalCostVnd)],
    ['Tổng phát thải', formatCo2eKg(metrics.co2eKg)],
    ['Tổng TEU', metrics.totalTeu ?? noData],
    ['TEU đa phương thức qua sà lan', metrics.split?.multimodalTeu ?? noData],
    ['Tỷ lệ TEU đa phương thức', metrics.split ? `${percentFormat.format(metrics.split.sharePercent)}%` : noData],
    ['Lô ROAD', comparison.optimal.roadShipmentCount ?? noData],
    ['Lô MULTIMODAL', comparison.optimal.multimodalShipmentCount ?? noData],
  ] : []

  return (
    <>
      <div className="f12-workspace-grid">
        <SectionCard title="Cấu hình kịch bản" description="Chọn một nhóm và một mức điều chỉnh tham khảo.">
          <div className="page-stack">
            <label className="form-field">
              <span>Nhóm kịch bản</span>
              <select className="field-select" value={draft.scenarioId} onChange={(event) => dispatch({ type: 'scenario', value: event.target.value })}>
                <option value="">Chọn nhóm kịch bản</option>
                {WHAT_IF_SCENARIOS.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
              </select>
            </label>
            <label className="form-field">
              <span>Mức điều chỉnh</span>
              <select className="field-select" value={draft.level} disabled={!scenario} onChange={(event) => dispatch({ type: 'level', value: event.target.value })}>
                <option value="">Chọn mức điều chỉnh</option>
                {scenario?.levels.map((level) => <option key={level} value={level}>{formatWhatIfLevel(level, scenario.unit)}</option>)}
              </select>
            </label>
            {scenario && <p className="cell-secondary">{scenario.scope}</p>}
            {validated.kind === 'invalid' && (
              <StateNotice kind="error" title="Cấu hình ngoài mức tham khảo" description="Chọn lại nhóm kịch bản và mức điều chỉnh trong danh sách." />
            )}
            {validated.kind === 'ready' && (
              <div className="f5-status-box" role="status">
                <strong>{validated.scenario.parameter} {formatWhatIfLevel(validated.level, validated.scenario.unit)}</strong>
                <span className="cell-secondary">{validated.scenario.unit === 'percent' ? 'Đơn vị phần trăm thay đổi' : 'Đơn vị hệ số nhân số chuyến'}. Giá trị gốc và sau điều chỉnh đang chờ API kịch bản cùng phạm vi.</span>
              </div>
            )}
            <div className="catalog-actions">
              <button type="button" className="btn btn--primary" disabled aria-describedby="what-if-run-status">Chạy kịch bản What-if</button>
              <button type="button" className="btn btn--secondary" disabled={!draft.scenarioId && !draft.level} onClick={() => dispatch({ type: 'reset' })}>Đặt lại cấu hình</button>
            </div>
            <p id="what-if-run-status" className="cell-secondary">Chức năng chạy kịch bản chưa khả dụng. Cấu hình này chỉ dùng để tham khảo và chưa được áp dụng lên kế hoạch.</p>
          </div>
        </SectionCard>

        <div className="page-stack">
          <SectionCard title="Phạm vi kế hoạch tham chiếu">
            {target.kind === 'unselected' && (
              <StateNotice kind="empty" title="Chưa chọn kế hoạch tham chiếu" description="Chọn một kết quả đã lưu trong bộ chọn phía trên." />
            )}
            {target.kind === 'blocked' && (
              <StateNotice kind="error" title="Đường dẫn kế hoạch không khớp nguồn" description="Chọn một kế hoạch thuộc chế độ dữ liệu hiện tại." />
            )}
            {target.kind === 'read' && !read && (
              <StateNotice kind="loading" title="Đang đọc kế hoạch tham chiếu…" description="Đang tải snapshot và các phân bổ đã lưu." />
            )}
            {read?.error && <StateNotice kind="error" title={read.error.title} description={read.error.message} actionLabel="Thử lại" onAction={() => retry((value) => value + 1)} />}
            {plan && comparison && (
              <div className="page-stack">
                <div className="f4-result-badges">
                  <StatusBadge tone={plan.dataOrigin === 'real_read_api' ? 'info' : 'warning'}>{comparison.optimal.sourceLabel}</StatusBadge>
                  <StatusBadge tone="neutral">{DOMAIN_DATA_STATUS_LABELS[plan.domainDataStatus]}</StatusBadge>
                </div>
                <div className="table-wrap">
                  <table className="data-table">
                    <tbody>
                      <tr><th scope="row">Plan ID</th><td className="cell-mono">{plan.planId}</td></tr>
                      <tr><th scope="row">Cửa sổ kế hoạch</th><td>{formatDateTimeVn(plan.windowStart)} → {formatDateTimeVn(plan.windowEnd)} (Asia/Ho_Chi_Minh)</td></tr>
                      <tr><th scope="row">Mục tiêu</th><td>{OBJECTIVE_MODE_META[plan.objectiveMode].shortLabel}</td></tr>
                      <tr><th scope="row">Ngưỡng rủi ro β</th><td>{parseDecimalMetric(plan.riskBeta) === null ? noData : plan.riskBeta}</td></tr>
                      <tr><th scope="row">Solver</th><td>{plan.solverStatus ?? noData} · {PLAN_LIFECYCLE_META[plan.planStatus].label}</td></tr>
                      <tr><th scope="row">Số lô và container</th><td>{comparison.shipmentCount ?? noData} lô · {comparison.containerCount ?? noData} container</td></tr>
                    </tbody>
                  </table>
                </div>
                {research && (
                  <div className="cell-secondary">
                    <p>{research.scenarioId} · {research.decisionId} · logistics_ready={String(research.logisticsReady)} · Validator {research.validatorViolationsCount} vi phạm.</p>
                    <p>Evidence {research.artifacts.map(({ fileName }) => fileName).join(', ')}.</p>
                  </div>
                )}
                {!available && <StateNotice
                  kind="empty"
                  title="Kế hoạch chưa đủ điều kiện tham chiếu"
                  description={comparison.optimal.availabilityReason ?? 'Chưa xác nhận được kết quả khả thi và phạm vi snapshot của kế hoạch.'}
                />}
              </div>
            )}
          </SectionCard>

          <SectionCard title="Đối chiếu trước và sau" headerRight={<StatusBadge tone="warning">Chưa có kết quả</StatusBadge>}>
            {rows.length > 0 ? (
              <div className="table-wrap">
                <table className="data-table">
                  <thead><tr><th scope="col">Chỉ tiêu</th><th scope="col">Kế hoạch tham chiếu</th><th scope="col">Kịch bản What-if</th></tr></thead>
                  <tbody>{rows.map(([label, value]) => <tr key={label}><th scope="row">{label}</th><td>{value}</td><td>Chưa có kết quả</td></tr>)}</tbody>
                </table>
              </div>
            ) : (
              <StateNotice kind="empty" title="Chưa có dữ liệu để đối chiếu" description="Chọn kế hoạch tham chiếu có kết quả khả thi để xem chỉ tiêu gốc." />
            )}
          </SectionCard>
        </div>
      </div>
    </>
  )
}

export function WhatIfPage() {
  const { dataMode, dataService, mockSimulation, mockVersion } = useDataMode()
  const hash = useSyncExternalStore(subscribeToHash, readHash, readHash)
  const target = resolveWhatIfReference(hash, dataMode, BASE_CONTROL_PLAN_ID)
  const [attempt, retry] = useState(0)
  const key = JSON.stringify([dataMode, mockSimulation, mockVersion, attempt])
  const [listing, setListing] = useState<{ key: string; plans: PlanSummaryRecord[]; error: Problem | null } | null>(null)
  const currentList = listing?.key === key ? listing : null
  const plans = currentList?.plans ?? []

  useEffect(() => {
    const controller = new AbortController()
    fetchAllPaginated((page, signal) => dataService.listPlans({ page, limit: 50 }, signal), controller.signal)
      .then(({ items }) => {
        if (!controller.signal.aborted) {
          setListing({ key, plans: items.filter((plan) => isWhatIfReferenceStatus(plan.status)), error: null })
        }
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted || isAbortError(error)) return
        setListing({ key, plans: [], error: formatApiError(error) })
      })
    return () => controller.abort()
  }, [dataService, key])

  const selected = target.kind === 'read' || target.kind === 'research'
    ? getWhatIfReferenceHash(target)
    : '#/what-if'

  return (
    <div className="page-stack">
      <PageHeader
        title="So sánh kịch bản nghiên cứu"
        subtitle="Đối chiếu hai kịch bản nghiên cứu đã chạy sẵn. Cấu hình thay đổi tham số bên dưới chỉ để tham khảo, chưa chạy được."
        stageLabel="Chưa có kết quả phân tích"
        stageTone="warning"
      />

      <WhatIfResearchComparison />

      <SectionCard title="Chọn kế hoạch tham chiếu">
        <div className="page-stack">
          <label className="form-field">
            <span>Kế hoạch tham chiếu</span>
            <select className="field-select" value={selected} onChange={(event) => navigateToHash(event.target.value)}>
              <option value="#/what-if">Chọn kế hoạch</option>
              {dataMode === 'mock' && (
                <option value={getWhatIfReferenceHash({ planId: BASE_CONTROL_PLAN_ID, source: 'research' })}>BASE CONTROL · Nghiên cứu TV1 (synthetic)</option>
              )}
              <optgroup label={dataMode === 'api' ? 'Kế hoạch đã lưu' : 'Kế hoạch mô phỏng · synthetic'}>
                {plans.map((item) => (
                  <option key={item.id} value={getWhatIfReferenceHash({ source: dataMode, planId: item.id })}>
                    Kế hoạch {formatPlanShortId(item.id)} · {PLAN_LIFECYCLE_META[item.status].label}
                  </option>
                ))}
                {target.kind === 'read' && !plans.some((item) => item.id === target.planId) && (
                  <option value={selected}>Kế hoạch {formatPlanShortId(target.planId)} · theo đường dẫn</option>
                )}
              </optgroup>
            </select>
          </label>
          {!currentList && <p role="status" className="cell-secondary">Đang tải danh sách kế hoạch…</p>}
          {currentList?.error && <StateNotice kind="error" title={currentList.error.title} description={currentList.error.message} actionLabel="Tải lại danh sách" onAction={() => retry((value) => value + 1)} />}
          {currentList && !currentList.error && plans.length === 0 && (
            <StateNotice kind="empty" title="Chưa có kế hoạch tham chiếu" description="Chọn một kế hoạch đã lưu có kết quả khả thi; cấu hình What-if vẫn chỉ để tham khảo cho đến khi có chức năng phân tích." />
          )}
        </div>
      </SectionCard>

      <WhatIfWorkspace key={JSON.stringify([selected, target.kind, dataMode, mockSimulation, mockVersion])} target={target} />
    </div>
  )
}
