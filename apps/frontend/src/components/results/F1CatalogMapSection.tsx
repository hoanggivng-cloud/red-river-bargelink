import { lazy, Suspense, useMemo, useState } from 'react'
import type { LocationRecord } from '../../types/catalog'
import { buildF1CatalogMapModel } from '../../utils/resultsViewHelpers'
import { AlertCircleIcon } from '../icons/AppIcons'
import { SectionCard } from '../ui/SectionCard'
import { StateNotice } from '../ui/StateNotice'
import { StatusBadge } from '../ui/StatusBadge'

const CorridorLeafletMap = lazy(() => import('./CorridorLeafletMap'))

export type F1CatalogMapState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; locations: LocationRecord[] }

type F1CatalogMapSectionProps = {
  state: F1CatalogMapState
  onRetry: () => void
}

const noop = () => {}

/**
 * Backend Mode map of the F1 location catalogue, shown while no saved plan is available.
 * It never falls back to Simulation markers and draws no route.
 */
export function F1CatalogMapSection({ state, onRetry }: F1CatalogMapSectionProps) {
  const [selectedNodeCode, setSelectedNodeCode] = useState<string | null>(null)
  const result = useMemo(
    () => (state.status === 'ready' ? buildF1CatalogMapModel(state.locations) : null),
    [state],
  )

  return (
    <SectionCard
      title="Bản đồ địa điểm danh mục F1"
      description="Địa điểm lấy trực tiếp từ danh mục Backend; chưa gắn với kế hoạch hay tuyến vận chuyển."
      headerRight={
        <StatusBadge tone="neutral">
          {result ? `${result.model.nodes.length} điểm WGS84 · Backend` : 'Backend'}
        </StatusBadge>
      }
    >
      {state.status === 'loading' && (
        <StateNotice kind="loading" title="Đang tải danh mục địa điểm F1…" description="Đang đọc tất cả các trang địa điểm từ Backend." />
      )}

      {state.status === 'error' && (
        <StateNotice
          kind="error"
          title="Không tải được danh mục địa điểm F1"
          description={`${state.message} Bản đồ không thay bằng dữ liệu mô phỏng.`}
          actionLabel="Thử lại"
          onAction={onRetry}
        />
      )}

      {result && result.model.nodes.length === 0 && (
        <StateNotice
          kind="empty"
          title="Chưa có địa điểm có tọa độ để vẽ"
          description="Danh mục F1 chưa có địa điểm với tọa độ WGS84 hợp lệ."
        />
      )}

      {result && result.model.nodes.length > 0 && (
        <div className="page-stack">
          {result.unverifiedCount > 0 && (
            <div className="f4-warning-box" role="note">
              <AlertCircleIcon size={18} />
              <div>
                <p className="f4-warning-box__title">
                  {result.unverifiedCount}/{result.model.nodes.length} địa điểm chưa xác minh vận hành
                </p>
                <p className="f4-warning-box__desc">
                  Đây là địa điểm nghiên cứu, tọa độ chưa khảo sát thực địa và chưa sẵn sàng cho kế hoạch vận hành.
                  {' '}{result.model.geometryNotice}
                </p>
              </div>
            </div>
          )}
          <Suspense
            fallback={<StateNotice kind="loading" title="Đang nạp bản đồ Leaflet…" description="Đang tải chunk bản đồ hành lang." />}
          >
            <CorridorLeafletMap
              mapModel={result.model}
              selectedAllocation={null}
              selectedNodeCode={selectedNodeCode}
              onSelectNode={setSelectedNodeCode}
              onSelectShipment={noop}
              variant="catalog"
            />
          </Suspense>
          {result.excluded.length > 0 && (
            <div className="page-stack">
              <p className="cell-secondary">Địa điểm không vẽ trên bản đồ ({result.excluded.length}):</p>
              <ul className="cell-secondary">
                {result.excluded.map((item) => (
                  <li key={item.code}>
                    {item.code} · {item.name}: {item.reason}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </SectionCard>
  )
}
