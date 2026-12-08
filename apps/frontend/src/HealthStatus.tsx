import type { Health, HealthState, ServiceStatus } from './api/client'
import { getApiBaseUrl } from './api/client'
import {
  CheckCircleIcon,
  CpuIcon,
  DatabaseIcon,
  RefreshIcon,
  ScanIcon,
} from './components/icons/AppIcons'
import { SectionCard } from './components/ui/SectionCard'
import { StateNotice } from './components/ui/StateNotice'
import { StatusBadge } from './components/ui/StatusBadge'
import { useDataMode } from './context/useDataMode'
import { useHealthStatus } from './hooks/useHealthStatus'

type HealthStatusProps = {
  state?: HealthState
  onRefresh?: () => void
}

const SERVICE_ITEMS: ReadonlyArray<{
  key: keyof Omit<Health, 'status'>
  label: string
  role: string
  endpointNote: string
}> = [
  {
    key: 'db',
    label: 'PostgreSQL / PostGIS',
    role: 'Lưu trữ danh mục, lô hàng, kế hoạch & tọa độ không gian',
    endpointNote: 'SELECT 1 via Prisma / NestJS',
  },
  {
    key: 'optimizer',
    label: 'Python Optimizer',
    role: 'Adapter nội bộ giải MILP, hòa vốn F4, mô phỏng rủi ro & CO₂e',
    endpointNote: 'HTTP nội bộ qua NestJS',
  },
  {
    key: 'ocr',
    label: 'Python OCR',
    role: 'Trích xuất phiếu EIR, kiểm tra ISO 6346 & thống kê F10',
    endpointNote: 'HTTP nội bộ qua NestJS',
  },
]

function ServiceIcon({ serviceKey }: { serviceKey: keyof Omit<Health, 'status'> }) {
  if (serviceKey === 'db') return <DatabaseIcon size={18} />
  if (serviceKey === 'optimizer') return <CpuIcon size={18} />
  return <ScanIcon size={18} />
}

function statusBadgeFor(status: ServiceStatus) {
  return status === 'up' ? (
    <StatusBadge tone="success" dot>
      UP
    </StatusBadge>
  ) : (
    <StatusBadge tone="danger" dot>
      DOWN
    </StatusBadge>
  )
}

export default function HealthStatus({
  state: externalState,
  onRefresh: externalRefresh,
}: HealthStatusProps) {
  const internal = useHealthStatus()
  const { dataMode } = useDataMode()
  const state = externalState ?? internal.state
  const handleRefresh = externalRefresh ?? internal.refresh

  const overallBadge = (() => {
    if (state.kind === 'loading') {
      return <StatusBadge tone="info">Đang kiểm tra</StatusBadge>
    }
    if (state.kind === 'error') {
      return (
        <StatusBadge tone="danger" dot>
          Chưa kết nối Backend
        </StatusBadge>
      )
    }
    return state.health.status === 'ok' ? (
      <StatusBadge tone="success" dot>
        Sẵn sàng (OK)
      </StatusBadge>
    ) : (
      <StatusBadge tone="warning" dot>
        Suy giảm (Degraded)
      </StatusBadge>
    )
  })()

  return (
    <SectionCard
      title="Trạng thái kết nối dịch vụ (Health API)"
      description={`Frontend chỉ gọi duy nhất NestJS REST API (${getApiBaseUrl()}/health).`}
      headerRight={
        <div className="health-header-actions">
          {overallBadge}
          <button
            type="button"
            className="btn btn--secondary btn--sm"
            onClick={handleRefresh}
            disabled={state.kind === 'loading'}
          >
            <RefreshIcon
              size={14}
              className={state.kind === 'loading' ? 'spin' : undefined}
            />
            <span>Kiểm tra lại</span>
          </button>
        </div>
      }
    >
      <div aria-live="polite" className="health-panel">
        {dataMode === 'mock' && (
          <div className="form-note" style={{ marginBottom: '12px' }}>
            <strong>Lưu ý khi bật Mock Mode:</strong> Thẻ Health API bên dưới
            vẫn kiểm tra trực tiếp <code>GET /api/v1/health</code> của NestJS
            Backend thật, không giả lập Backend online.
          </div>
        )}
        {state.kind === 'loading' && (
          <StateNotice
            kind="loading"
            title="Đang kiểm tra kết nối tới NestJS Backend…"
            description="Đang gửi yêu cầu GET /api/v1/health để xác nhận trạng thái PostgreSQL, Optimizer và OCR."
          />
        )}

        {state.kind === 'error' && (
          <StateNotice
            kind="error"
            title="Không kết nối được tới NestJS Backend"
            description={`Chi tiết: ${state.message}. Giao diện vẫn hoạt động ở chế độ cấu trúc ngoại tuyến; bạn có thể điều hướng qua toàn bộ 8 màn hình hoặc thử kết nối lại sau khi khởi động Backend.`}
            actionLabel="Thử lại"
            onAction={handleRefresh}
            meta={<span>Lần kiểm tra cuối: {state.checkedAt} (Asia/Ho_Chi_Minh)</span>}
          />
        )}

        {state.kind === 'ready' && (
          <div className="health-ready">
            <div className="health-summary-bar">
              <div className="health-summary-bar__text">
                <CheckCircleIcon size={18} />
                <span>
                  {state.health.status === 'ok'
                    ? 'Tất cả dịch vụ nền tảng đều đang hoạt động.'
                    : 'NestJS Backend đang chạy nhưng một số dịch vụ phụ thuộc ở trạng thái down.'}
                </span>
              </div>
              <span className="health-timestamp">
                Cập nhật lúc {state.checkedAt} (UTC+7)
              </span>
            </div>

            <div className="service-grid">
              {SERVICE_ITEMS.map((item) => {
                const status = state.health[item.key]
                return (
                  <article
                    key={item.key}
                    className={`service-tile service-tile--${status}`}
                  >
                    <div className="service-tile__top">
                      <span className="service-tile__icon" aria-hidden="true">
                        <ServiceIcon serviceKey={item.key} />
                      </span>
                      {statusBadgeFor(status)}
                    </div>
                    <h3 className="service-tile__name">{item.label}</h3>
                    <p className="service-tile__role">{item.role}</p>
                    <p className="service-tile__note">{item.endpointNote}</p>
                  </article>
                )
              })}
            </div>
          </div>
        )}
      </div>
    </SectionCard>
  )
}
