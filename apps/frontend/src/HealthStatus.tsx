import type { Health, HealthState, ServiceStatus } from './api/client'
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

type HealthStatusProps = {
  state: HealthState
  onRefresh: () => void
}

const SERVICE_ITEMS: ReadonlyArray<{
  key: keyof Omit<Health, 'status'>
  label: string
}> = [
  {
    key: 'db',
    label: 'PostgreSQL / PostGIS',
  },
  {
    key: 'optimizer',
    label: 'Python Optimizer',
  },
  {
    key: 'ocr',
    label: 'Python OCR',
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
  const { dataMode } = useDataMode()
  const state = externalState
  const handleRefresh = externalRefresh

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
      title="Kết nối dịch vụ"
      description="Trạng thái Backend, cơ sở dữ liệu và các dịch vụ xử lý."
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
            <strong>Chế độ mô phỏng:</strong> Dữ liệu màn hình là synthetic; trạng thái kết nối bên dưới vẫn được kiểm tra trực tiếp.
          </div>
        )}
        {state.kind === 'loading' && (
          <StateNotice
            kind="loading"
            title="Đang kiểm tra kết nối tới NestJS Backend…"
            description="Đang xác nhận kết nối tới Backend, cơ sở dữ liệu, Optimizer và OCR."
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
