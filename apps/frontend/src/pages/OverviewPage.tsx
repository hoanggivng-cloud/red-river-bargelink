import { useCallback, useEffect, useState } from 'react'
import { apiGet, formatApiError, isAbortError } from '../api/client'
import { AnchorIcon, ArrowRightIcon, TruckIcon } from '../components/icons/AppIcons'
import { ContainerMix, CutoffTimeline, LocationBars } from '../components/overview/OverviewCharts'
import { KpiCard } from '../components/ui/KpiCard'
import { PageHeader } from '../components/ui/PageHeader'
import { SectionCard } from '../components/ui/SectionCard'
import { StateNotice } from '../components/ui/StateNotice'
import { StatusBadge } from '../components/ui/StatusBadge'
import { getHashForPage } from '../config/navigation'
import { useDataMode } from '../context/useDataMode'
import { formatDateTimeVn } from '../utils/formatters'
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

function emptyWidget<T>(): WidgetState<T> {
  return { key: '', data: null, error: null, loading: true }
}

export function OverviewPage() {
  const { dataService, dataMode, mockVersion } = useDataMode()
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
      ? apiGet<EirApiResponse>('/eirs/research-read/documents', controller.signal).then((response) => summarizeEir(response.data, response.data.length))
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
  }, [dataMode, dataService, requestKey])

  const shipmentState = shipments.key === requestKey ? shipments : emptyWidget<DashboardShipmentData>()
  const planState = plans.key === requestKey ? plans : emptyWidget<DashboardPlansData>()
  const eirState = eir.key === requestKey ? eir : emptyWidget<DashboardEirData>()
  const latestRefresh = shipmentState.data?.refreshedAt

  return (
    <div className="page-stack overview-dashboard">
      <PageHeader
        title="Tổng quan điều phối vận tải"
        subtitle="Điều hành luồng container Bắc Ninh – ICD Quế Võ – Hải Phòng / Lạch Huyện."
        actions={(
          <div className="overview-refresh">
            {dataMode === 'mock' ? <StatusBadge tone="warning">Mô phỏng · synthetic</StatusBadge> : <StatusBadge tone="info">Nguồn dữ liệu trực tiếp</StatusBadge>}
            <span>{latestRefresh ? `Lô hàng cập nhật ${formatDateTimeVn(latestRefresh)} (UTC+7)` : 'Chưa có lần cập nhật thành công'}</span>
            <button className="btn btn--secondary btn--sm" type="button" onClick={refresh} disabled={shipmentState.loading && planState.loading && eirState.loading}>
              Làm mới dữ liệu
            </button>
          </div>
        )}
      />

      <section className="overview-kpis" aria-label="Chỉ số điều phối" aria-busy={shipmentState.loading || planState.loading}>
        <KpiCard label="Tổng lô hàng" value={shipmentState.loading ? '—' : shipmentState.error ? '—' : numberFormat.format(shipmentState.data?.total ?? 0)} unit="lô" accent="navy" hint={shipmentState.loading ? 'Đang tải danh sách' : shipmentState.error ? 'Không tải được dữ liệu' : dataMode === 'mock' ? 'Mô phỏng · synthetic' : 'Tổng trên toàn bộ danh sách'} />
        <KpiCard label="Tổng container" value={shipmentState.loading || shipmentState.error ? '—' : numberFormat.format(shipmentState.data?.containers ?? 0)} unit="container" accent="teal" hint={shipmentState.loading ? 'Đang tổng hợp toàn bộ trang' : 'Theo các lô hàng trong danh sách'} />
        <KpiCard label="Tổng TEU" value={shipmentState.loading || shipmentState.error ? '—' : numberFormat.format(shipmentState.data?.teu ?? 0)} unit="TEU" accent="cyan" hint={shipmentState.loading ? 'Đang tổng hợp toàn bộ trang' : 'Theo tổng TEU của các lô hàng'} />
        <KpiCard label="Kế hoạch đã lưu" value={planState.loading || planState.error ? '—' : numberFormat.format(planState.data?.total ?? 0)} unit="kế hoạch" accent="amber" hint={planState.loading ? 'Đang tải danh sách' : planState.error ? 'Danh sách kế hoạch chưa khả dụng' : dataMode === 'mock' ? 'Dữ liệu mô phỏng' : 'Tổng trên toàn bộ danh sách'} />
      </section>
      {dataMode === 'api' && shipmentState.data?.containsSynthetic && <p className="overview-source-disclaimer">Danh sách lô hàng từ Backend có bản ghi synthetic; các chỉ số và biểu đồ liên quan không đại diện toàn bộ dữ liệu vận hành.</p>}

      {(shipmentState.error || planState.error) && (
        <div className="overview-error-grid">
          {shipmentState.error && <StateNotice kind="error" title="Chưa tải được lô hàng" description={shipmentState.error} actionLabel="Thử lại" onAction={refresh} />}
          {planState.error && <StateNotice kind="error" title="Chưa tải được kế hoạch đã lưu" description={planState.error} actionLabel="Thử lại" onAction={refresh} />}
        </div>
      )}

      <div className="overview-chart-grid">
        <SectionCard title="Cơ cấu container" description="Tổng 20 ft và 40 ft từ các lô hàng đã tải." headerRight={shipmentState.data?.containsSynthetic ? <StatusBadge tone="warning">Có dữ liệu synthetic</StatusBadge> : undefined}>
          {shipmentState.loading ? <StateNotice kind="loading" title="Đang tổng hợp container…" description="Đang tải lần lượt các trang lô hàng." /> : shipmentState.error ? <p className="dashboard-empty-inline">Biểu đồ tạm thời chưa khả dụng.</p> : <ContainerMix data={shipmentState.data!} />}
        </SectionCard>
        <SectionCard title="Lô hàng theo điểm xuất phát" description="Số lô theo tên địa điểm trong các bản ghi hiện có." headerRight={shipmentState.data?.containsSynthetic ? <StatusBadge tone="warning">Có dữ liệu synthetic</StatusBadge> : undefined}>
          {shipmentState.loading ? <StateNotice kind="loading" title="Đang tổng hợp điểm xuất phát…" description="Đang tải danh sách lô hàng." /> : shipmentState.error ? <p className="dashboard-empty-inline">Biểu đồ tạm thời chưa khả dụng.</p> : <LocationBars records={shipmentState.data?.records ?? []} />}
        </SectionCard>
      </div>

      <div className="overview-operations-grid">
        <SectionCard title="Lịch sẵn sàng và cut-off" description="Năm mốc cut-off gần nhất trong dữ liệu lô hàng; thời gian hiển thị theo Asia/Ho_Chi_Minh." headerRight={shipmentState.data?.containsSynthetic ? <StatusBadge tone="warning">Có dữ liệu synthetic</StatusBadge> : undefined}>
          {shipmentState.loading ? <StateNotice kind="loading" title="Đang tải lịch lô hàng…" description="Mỗi dòng hiển thị mốc sẵn sàng và cut-off do Backend lưu." /> : shipmentState.error ? <p className="dashboard-empty-inline">Lịch lô hàng tạm thời chưa khả dụng.</p> : <CutoffTimeline records={shipmentState.data?.records ?? []} referenceTime={shipmentState.data?.refreshedAt ?? '1970-01-01T00:00:00.000Z'} />}
        </SectionCard>
        <SectionCard title="Cần chú ý" description="Các tình trạng có dữ liệu hỗ trợ; không suy diễn trạng thái trễ hoặc chưa phân bổ.">
          <div className="overview-attention-list">
            {planState.error ? <div className="overview-attention-item"><span>Kế hoạch</span><strong>Chưa khả dụng</strong><small>Không thể đọc danh sách kế hoạch hiện tại.</small></div> : planState.loading ? <div className="overview-attention-item"><span>Kế hoạch</span><strong>Đang tải</strong><small>Đang kiểm tra danh sách kế hoạch đã lưu.</small></div> : planState.data?.total === 0 ? <a className="overview-attention-item" href={getHashForPage('results')}><span>Kế hoạch</span><strong>Chưa có dữ liệu kế hoạch để đối chiếu</strong><small>Chưa có kế hoạch đã lưu trong phản hồi hiện tại. Mở kết quả để kiểm tra.</small></a> : <a className="overview-attention-item" href={getHashForPage('results')}><span>Kế hoạch</span><strong>{numberFormat.format(planState.data?.total ?? 0)} kế hoạch đã lưu</strong><small>Mở danh sách kết quả để xem chi tiết.</small></a>}
            {eirState.error ? <div className="overview-attention-item"><span>Hồ sơ EIR</span><strong>Chưa khả dụng</strong><small>Không thể đọc danh sách hồ sơ hiện tại.</small></div> : eirState.loading ? <div className="overview-attention-item"><span>Hồ sơ EIR</span><strong>Đang tải</strong><small>Đang đọc danh sách trong phạm vi nghiên cứu.</small></div> : eirState.data?.pending ? <a className="overview-attention-item" href={getHashForPage('eir')}><span>Hồ sơ EIR · synthetic</span><strong>{numberFormat.format(eirState.data.pending)} bản ghi chờ xác nhận</strong><small>Chỉ tính hồ sơ đang hiển thị; mở EIR để rà soát.</small></a> : <a className="overview-attention-item" href={getHashForPage('eir')}><span>Hồ sơ EIR · synthetic</span><strong>Không có bản ghi chờ xác nhận trong danh sách hiện tại</strong><small>Danh sách nghiên cứu có thể không bao phủ hồ sơ khác.</small></a>}
            <a className="overview-attention-item" href={getHashForPage('catalog')}><span>Địa điểm và tuyến nghiên cứu</span><strong>Chưa xác minh vận hành</strong><small>Địa điểm PENDING và tuyến nghiên cứu được giữ riêng khỏi dữ liệu vận hành.</small></a>
          </div>
        </SectionCard>
      </div>

      <div className="overview-bottom-grid">
        <SectionCard title="Tóm tắt EIR" description="Số liệu trong danh sách bản ghi đang hiển thị; không đại diện toàn bộ hồ sơ doanh nghiệp." headerRight={<StatusBadge tone="warning">Nghiên cứu · synthetic</StatusBadge>}>
          {eirState.loading ? <StateNotice kind="loading" title="Đang tải hồ sơ EIR…" description="Yêu cầu EIR độc lập với các chỉ số lô hàng." /> : eirState.error ? <><StateNotice kind="error" title="EIR chưa khả dụng" description={eirState.error} actionLabel="Thử lại" onAction={refresh} />{Boolean(eirState.diagnostics?.length) && <details className="dashboard-diagnostics"><summary>Chi tiết kết nối</summary><ul>{eirState.diagnostics?.map((detail) => <li key={detail}>{detail}</li>)}</ul></details>}</> : (
            <>
              <div className="eir-summary-metrics">
                <div><strong>{numberFormat.format(eirState.data?.visibleCount ?? 0)}</strong><span>Bản ghi đang hiển thị</span></div>
                <div><strong>{numberFormat.format(eirState.data?.pending ?? 0)}</strong><span>Chờ xác nhận</span></div>
                <div><strong>{numberFormat.format(eirState.data?.confirmed ?? 0)}</strong><span>Đã xác nhận</span></div>
                <div><strong>{numberFormat.format(eirState.data?.rejected ?? 0)}</strong><span>Đã từ chối</span></div>
              </div>
              {dataMode === 'api' && <p className="dashboard-source-note">Danh sách hiện chỉ gồm hồ sơ synthetic trong phạm vi nghiên cứu, không đại diện toàn bộ hồ sơ doanh nghiệp.</p>}
            </>
          )}
        </SectionCard>
        <SectionCard title="Tác vụ nhanh" description="Mở các màn hình điều phối thường dùng.">
          <div className="overview-quick-actions">
            {[
              { href: getHashForPage('shipments'), label: 'Quản lý lô hàng', icon: TruckIcon },
              { href: getHashForPage('eir'), label: 'Xem chứng từ EIR', icon: ArrowRightIcon },
              { href: getHashForPage('planning'), label: 'Lập kế hoạch', icon: AnchorIcon },
              { href: getHashForPage('results'), label: 'Xem kết quả', icon: ArrowRightIcon },
              // AUD-24: entry point to the verified offline research scenarios.
              { href: getHybridPlanningHash(), label: 'Nghiên cứu Hybrid (offline)', icon: AnchorIcon },
            ].map(({ href, label, icon: Icon }) => (
              <a href={href} key={href}><Icon size={16} /><span>{label}</span><ArrowRightIcon size={14} /></a>
            ))}
          </div>
        </SectionCard>
      </div>

      {dataMode === 'mock' && <p className="overview-source-disclaimer">Chế độ mô phỏng đang bật. Các chỉ số mô phỏng được gắn nhãn riêng và không phải số liệu vận hành.</p>}
    </div>
  )
}
