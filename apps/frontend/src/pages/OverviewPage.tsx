import { useCallback, useEffect, useState } from 'react'
import { apiGet, formatApiError, isAbortError } from '../api/client'
import { ContainerMix, CutoffTimeline, LocationBars } from '../components/overview/OverviewCharts'
import { PageHeader } from '../components/ui/PageHeader'
import { SectionCard } from '../components/ui/SectionCard'
import { StateNotice } from '../components/ui/StateNotice'
import { StatusBadge, type BadgeTone } from '../components/ui/StatusBadge'
import { getHashForPage, getResultsHash } from '../config/navigation'
import { hasSessionPermission } from '../context/authSession'
import { rolePageHash } from '../context/roleExperience'
import { useAuthSession } from '../context/useAuthSession'
import { sessionEirAccess } from '../context/eirSessionAccess'
import { listSessionEirs } from '../api/eirSession'
import { useDataMode } from '../context/useDataMode'
import { OBJECTIVE_MODE_META, PLAN_STATUS_LABELS, type PlanStatus } from '../types/planning'
import { formatDateTimeVn, formatVndString } from '../utils/formatters'
import {
  loadAllPages,
  describeEirReadError,
  shipmentSummary,
  summarizeEir,
  summarizeMockEirDocuments,
  type DashboardEirData,
  type DashboardPlansData,
  type DashboardShipmentData,
} from '../utils/overviewDashboard'
import { getHybridPlanningHash } from '../utils/hybridResearch'

type WidgetState<T> = {
  key: string
  data: T | null
  error: string | null
  diagnostics?: string[]
  loading: boolean
}

type EirApiResponse = {
  data: Array<{ status: string; dataLabel?: string }>
}

const numberFormat = new Intl.NumberFormat('vi-VN')
const kgFormat = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 })

const PLAN_STATUS_TONE: Record<PlanStatus, BadgeTone> = {
  queued: 'info',
  running: 'info',
  succeeded: 'success',
  feasible: 'success',
  infeasible: 'danger',
  timed_out: 'warning',
  failed: 'danger',
}

function formatKgCo2e(value: string | null) {
  if (value === null) return 'Chưa có'
  const parsed = Number(value)
  return Number.isFinite(parsed) ? `${kgFormat.format(parsed)} kgCO₂e` : value
}

function emptyWidget<T>(): WidgetState<T> {
  return { key: '', data: null, error: null, loading: true }
}

export function OverviewPage() {
  const { dataService, dataMode, mockVersion, capabilities } = useDataMode()
  const auth = useAuthSession()
  const sessionWorkflow = capabilities.kind === 'ready' && capabilities.capabilities.eirSessionWorkflow === true
  const canReadSession = sessionEirAccess(capabilities, auth).canRead
  const [reloadKey, setReloadKey] = useState(0)
  const requestKey = `${dataMode}-${mockVersion}-${reloadKey}`
  const [shipments, setShipments] = useState<WidgetState<DashboardShipmentData>>(emptyWidget)
  const [plans, setPlans] = useState<WidgetState<DashboardPlansData>>(emptyWidget)
  const [eir, setEir] = useState<WidgetState<DashboardEirData>>(emptyWidget)

  const refresh = useCallback(() => setReloadKey((value) => value + 1), [])

  useEffect(() => {
    const controller = new AbortController()
    void loadAllPages(
      (page, signal) => dataService.listShipments({ page, limit: 100 }, signal),
      controller.signal,
    ).then(({ records, total }) => {
      if (!controller.signal.aborted) setShipments({ key: requestKey, data: shipmentSummary(records, total), error: null, loading: false })
    }).catch((error: unknown) => {
      if (!controller.signal.aborted && !isAbortError(error)) setShipments({ key: requestKey, data: null, error: formatApiError(error).message, loading: false })
    })
    return () => controller.abort()
  }, [dataService, requestKey])

  useEffect(() => {
    const controller = new AbortController()
    void loadAllPages(
      (page, signal) => dataService.listPlans({ page, limit: 100 }, signal),
      controller.signal,
    ).then(({ records, total }) => {
      if (!controller.signal.aborted) setPlans({ key: requestKey, data: { records, total }, error: null, loading: false })
    }).catch((error: unknown) => {
      if (!controller.signal.aborted && !isAbortError(error)) setPlans({ key: requestKey, data: null, error: formatApiError(error).message, loading: false })
    })
    return () => controller.abort()
  }, [dataService, requestKey])

  useEffect(() => {
    const controller = new AbortController()
    const loadEir: Promise<DashboardEirData> = dataMode === 'api'
      ? sessionWorkflow
        ? canReadSession
          ? listSessionEirs(controller.signal).then(response => summarizeEir(response.data.map(d => d.document), response.data.length))
          : Promise.reject(new Error('Cần phiên Backend có quyền đọc EIR.'))
        : apiGet<EirApiResponse>('/eirs/research-read/documents', controller.signal).then((response) => summarizeEir(response.data, response.data.length))
      : dataService.listEirDocuments(controller.signal).then(summarizeMockEirDocuments)
    void loadEir.then((summarized) => {
      if (!controller.signal.aborted) {
        setEir({ key: requestKey, data: summarized, error: null, loading: false })
      }
    }).catch((error: unknown) => {
      if (!controller.signal.aborted && !isAbortError(error)) {
        const failure = describeEirReadError(error)
        setEir({
          key: requestKey,
          data: null,
          error: failure.message,
          diagnostics: failure.diagnostics,
          loading: false,
        })
      }
    })
    return () => controller.abort()
  }, [dataMode, dataService, requestKey, sessionWorkflow, canReadSession])

  const shipmentState = shipments.key === requestKey ? shipments : emptyWidget<DashboardShipmentData>()
  const planState = plans.key === requestKey ? plans : emptyWidget<DashboardPlansData>()
  const eirState = eir.key === requestKey ? eir : emptyWidget<DashboardEirData>()
  const latestRefresh = shipmentState.data?.refreshedAt

  const shipmentTotal = shipmentState.data?.total ?? 0
  const planTotal = planState.data?.total ?? 0
  const steps = [
    {
      n: 1,
      title: auth.session?.kind === 'authenticated' && !hasSessionPermission('shipment:write', auth) ? 'Theo dõi lô hàng' : 'Nhập lô hàng',
      what: 'Các lô container cần chở từ KCN ra cảng trong tuần.',
      status: shipmentState.loading ? 'Đang tải…' : shipmentState.error ? 'Chưa tải được lô hàng' : shipmentTotal === 0 ? 'Chưa có lô hàng nào' : `Đã có ${numberFormat.format(shipmentTotal)} lô · ${numberFormat.format(shipmentState.data?.containers ?? 0)} container · ${numberFormat.format(shipmentState.data?.teu ?? 0)} TEU`,
      href: getHashForPage('shipments'),
      cta: shipmentTotal === 0 && hasSessionPermission('shipment:write', auth) ? 'Thêm lô hàng' : 'Xem lô hàng',
    },
    {
      n: 2,
      title: 'Lập kế hoạch',
      what: 'Hệ thống chọn xe tải hay sà lan cho từng lô sao cho rẻ, kịp giờ và ít khí thải.',
      status: shipmentTotal === 0 ? 'Cần nhập lô hàng trước' : 'Sẵn sàng lập kế hoạch',
      href: rolePageHash('planning', auth.session),
      cta: 'Lập kế hoạch',
    },
    {
      n: 3,
      title: 'Xem kết quả',
      what: 'Xem lô nào đi xe, lô nào đi sà lan, chi phí và rủi ro lỡ tàu.',
      status: planState.loading ? 'Đang tải…' : planState.error ? 'Chưa tải được kế hoạch' : planTotal === 0 ? 'Chưa có kế hoạch nào' : `${numberFormat.format(planTotal)} kế hoạch đã lưu`,
      href: getHashForPage('results'),
      cta: 'Xem kết quả',
    },
  ]

  // Measured from the moment the shipment list was loaded (same reference as the cut-off timeline).
  const now = new Date(shipmentState.data?.refreshedAt ?? 0).getTime()
  const cutoffs = (shipmentState.data?.records ?? []).map((r) => new Date(r.cutoffAt).getTime() - now)
  const dueSoon = cutoffs.filter((left) => left >= 0 && left <= 48 * 3600 * 1000).length
  const overdue = cutoffs.filter((left) => left < 0).length
  const shipmentReady = !shipmentState.loading && !shipmentState.error
  const latestPlan = (planState.data?.records ?? []).reduce<DashboardPlansData['records'][number] | null>(
    (latest, plan) => (!latest || plan.createdAt > latest.createdAt ? plan : latest),
    null,
  )
  const stats = [
    { label: 'Lô hàng', tone: 'teal', value: shipmentReady ? numberFormat.format(shipmentTotal) : '—', hint: 'Tổng số lô đã nhập', alert: false },
    { label: 'Container', tone: 'cyan', value: shipmentReady ? numberFormat.format(shipmentState.data?.containers ?? 0) : '—', hint: shipmentReady ? `${numberFormat.format(shipmentState.data?.teu ?? 0)} TEU · ${shipmentState.data?.containers20ft ?? 0} cont 20 ft, ${shipmentState.data?.containers40ft ?? 0} cont 40 ft` : '', alert: false },
    { label: 'Kế hoạch đã lưu', tone: 'green', value: planState.loading || planState.error ? '—' : numberFormat.format(planTotal), hint: 'Phương án phân bổ xe tải / sà lan', alert: false },
    { label: 'Tới hạn chốt trong 48 giờ', tone: shipmentReady && dueSoon > 0 ? 'amber' : 'navy', value: shipmentReady ? numberFormat.format(dueSoon) : '—', hint: shipmentReady ? `${numberFormat.format(overdue)} lô đã qua hạn` : '', alert: shipmentReady && overdue > 0 },
  ]

  return (    <div className="page-stack overview-dashboard">
      <PageHeader
        title="Tổng quan"
        subtitle={auth.session?.kind === 'authenticated' && !hasSessionPermission('research:plan:create', auth) ? 'Theo dõi dữ liệu nghiên cứu và các kết quả đã lưu.' : 'Lập kế hoạch chở container tuần này trong 3 bước.'}
        actions={(
          <div className="overview-refresh">
            <span>{latestRefresh ? `Cập nhật lúc ${formatDateTimeVn(latestRefresh)}` : 'Chưa cập nhật'}</span>
            <button className="btn btn--secondary btn--sm" type="button" onClick={refresh} disabled={shipmentState.loading && planState.loading && eirState.loading}>
              Làm mới dữ liệu
            </button>
          </div>
        )}
      />

      <ol className="overview-steps" aria-label="Các bước lập kế hoạch">
        {steps.filter(step => step.n !== 2 || auth.session?.kind !== 'authenticated' || hasSessionPermission('research:plan:create', auth)).map((step, index) => (
          <li key={step.n} className="overview-step">
            <span className="overview-step__num" aria-hidden="true">{index + 1}</span>
            <h2 className="overview-step__title">{step.title}</h2>
            <p className="overview-step__what">{step.what}</p>
            <p className="overview-step__status">{step.status}</p>
            <a className="btn btn--primary" href={step.href}>{step.cta}</a>
          </li>
        ))}
      </ol>

      <dl className="overview-stats" aria-label="Tình hình lô hàng và điều phối">
        {stats.map((s) => (
          <div key={s.label} className={`overview-stat overview-stat--${s.tone}`}>
            <dt>{s.label}</dt>
            <dd className="overview-stat__value">{s.value}</dd>
            <dd className={s.alert ? 'overview-stat__hint overview-stat__hint--alert' : 'overview-stat__hint'}>{s.hint}</dd>
          </div>
        ))}
      </dl>
      {(shipmentState.error || planState.error) && (
        <div className="overview-error-grid">
          {shipmentState.error && <StateNotice kind="error" title="Chưa tải được lô hàng" description="Kiểm tra kết nối rồi bấm Thử lại." actionLabel="Thử lại" onAction={refresh} />}
          {planState.error && <StateNotice kind="error" title="Chưa tải được kế hoạch" description="Kiểm tra kết nối rồi bấm Thử lại." actionLabel="Thử lại" onAction={refresh} />}
        </div>
      )}

      <div className="overview-chart-grid">
        <SectionCard title="Lô hàng theo điểm xuất phát" description="Số lô theo từng KCN.">
          {shipmentState.loading ? <p className="dashboard-empty-inline">Đang tải…</p> : shipmentState.error ? <p className="dashboard-empty-inline">Chưa xem được lô hàng.</p> : <LocationBars records={shipmentState.data?.records ?? []} />}
        </SectionCard>
        <SectionCard title="Cơ cấu container" description="20 ft = 1 TEU, 40 ft = 2 TEU. Sức chở sà lan tính theo TEU.">
          {shipmentState.loading ? <p className="dashboard-empty-inline">Đang tải…</p> : shipmentState.error || !shipmentState.data ? <p className="dashboard-empty-inline">Chưa xem được lô hàng.</p> : <ContainerMix data={shipmentState.data} />}
        </SectionCard>
      </div>

      <div className="overview-operations-grid">
        <SectionCard title="Hạn chốt sắp tới" description="Các lô có giờ cut-off (giờ chốt nhận hàng tại cảng) gần nhất.">
          {shipmentState.loading ? <StateNotice kind="loading" title="Đang tải lịch lô hàng…" description="Vui lòng đợi trong giây lát." /> : shipmentState.error ? <p className="dashboard-empty-inline">Chưa xem được lịch lô hàng.</p> : <CutoffTimeline records={shipmentState.data?.records ?? []} referenceTime={shipmentState.data?.refreshedAt ?? '1970-01-01T00:00:00.000Z'} />}
        </SectionCard>
        <SectionCard title="Kế hoạch gần nhất" description="Phương án phân bổ xe tải / sà lan được tạo gần đây nhất.">
          {planState.loading ? <StateNotice kind="loading" title="Đang tải kế hoạch…" description="Vui lòng đợi trong giây lát." /> : planState.error ? <p className="dashboard-empty-inline">Chưa xem được kế hoạch.</p> : !latestPlan ? (
            <div className="overview-plan-empty">
              <p className="dashboard-empty-inline">Chưa có kế hoạch nào. Khi đã có lô hàng, hãy lập kế hoạch để xem lô nào đi xe tải, lô nào đi sà lan.</p>
              <a className="btn btn--secondary btn--sm" href={rolePageHash('planning', auth.session)}>{hasSessionPermission('research:plan:create', auth) ? 'Lập kế hoạch' : 'Xem kịch bản'}</a>
            </div>
          ) : (
            <div className="overview-plan">
              <div className="overview-plan__head">
                <StatusBadge tone={PLAN_STATUS_TONE[latestPlan.status]} dot>{PLAN_STATUS_LABELS[latestPlan.status]}</StatusBadge>
                <span>{OBJECTIVE_MODE_META[latestPlan.objectiveMode].shortLabel}</span>
              </div>
              <dl className="overview-plan__facts">
                <div><dt>Tổng chi phí</dt><dd>{latestPlan.totalCostVnd === null ? 'Chưa có' : formatVndString(latestPlan.totalCostVnd)}</dd></div>
                <div><dt>Phát thải</dt><dd>{formatKgCo2e(latestPlan.totalCo2eKg)}</dd></div>
                <div><dt>Khung thời gian</dt><dd>{formatDateTimeVn(latestPlan.windowStart)} → {formatDateTimeVn(latestPlan.windowEnd)}</dd></div>
                <div><dt>Mức rủi ro β</dt><dd>{latestPlan.riskBeta}</dd></div>
                <div><dt>Tạo lúc</dt><dd>{formatDateTimeVn(latestPlan.createdAt)}</dd></div>
              </dl>
              <a className="btn btn--secondary btn--sm" href={getResultsHash(latestPlan.id)}>Xem phân bổ chi tiết</a>
            </div>
          )}
        </SectionCard>
      </div>

      <SectionCard title="Việc cần làm">
        <div className="overview-attention-list overview-attention-list--row">
          {dataMode === 'api' && sessionWorkflow && !canReadSession ? <div className="overview-attention-item"><span>Phiếu EIR</span><strong>Không có quyền xem</strong><small>Tài khoản này không có quyền eir:read; số phiếu chờ xác nhận không được tải.</small></div> : eirState.loading ? <div className="overview-attention-item"><span>Phiếu EIR</span><strong>Đang tải…</strong></div> : eirState.error ? <div className="overview-attention-item"><span>Phiếu EIR</span><strong>Chưa tải được</strong><small>Bấm Làm mới dữ liệu để thử lại.</small></div> : <a className="overview-attention-item" href={getHashForPage('eir')}><span>Phiếu EIR</span><strong>{eirState.data?.pending ? `${numberFormat.format(eirState.data.pending)} phiếu chờ xác nhận` : 'Không có phiếu chờ xác nhận'}</strong><small>Phiếu giao nhận container, dùng để biết thời gian chở thực tế.</small></a>}
          <a className="overview-attention-item" href={getHashForPage('catalog')}><span>Danh mục</span><strong>Địa điểm, tuyến và biểu phí</strong><small>Sửa khi có KCN, tuyến hoặc giá cước mới.</small></a>
          {/* AUD-24: entry point to the verified offline research scenarios. */}
          <a className="overview-attention-item" href={getHybridPlanningHash()}><span>Nghiên cứu Hybrid (offline)</span><strong>Kịch bản nghiên cứu đã kiểm chứng</strong><small>Dữ liệu bán giả lập, không phải kế hoạch vận hành.</small></a>
        </div>
      </SectionCard>
    </div>
  )
}
