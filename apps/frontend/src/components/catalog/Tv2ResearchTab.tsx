import { useEffect, useState } from 'react'
import { formatApiError, isAbortError } from '../../api/client'
import {
  listTv2ResearchRoutes,
  listTv2SourceInventory,
} from '../../api/tv2-research'
import { useDataMode } from '../../context/useDataMode'
import type {
  Tv2ResearchRouteRecord,
  Tv2SourceInventoryRecord,
} from '../../types/tv2-research'
import { StateNotice } from '../ui/StateNotice'
import { StatusBadge } from '../ui/StatusBadge'
import { formatDecimalVi } from '../../utils/numberFormat'

export function Tv2ResearchTab() {
  const { dataMode } = useDataMode()
  const [inventory, setInventory] = useState<Tv2SourceInventoryRecord[]>([])
  const [routes, setRoutes] = useState<Tv2ResearchRouteRecord[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (dataMode !== 'api') return
    const controller = new AbortController()
    Promise.all([
      listTv2SourceInventory(controller.signal),
      listTv2ResearchRoutes(controller.signal),
    ])
      .then(([sources, candidates]) => {
        if (controller.signal.aborted) return
        setInventory(sources)
        setRoutes(candidates)
        setError(null)
      })
      .catch((cause: unknown) => {
        if (isAbortError(cause) || controller.signal.aborted) return
        setError(formatApiError(cause).message)
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })
    return () => controller.abort()
  }, [dataMode])

  if (dataMode !== 'api') {
    return (
      <StateNotice
        kind="empty"
        title="Dữ liệu nghiên cứu TV2 chỉ có ở chế độ Backend"
        description="Chuyển nguồn dữ liệu sang Backend (góc trên bên phải) để xem danh mục bộ dữ liệu và các tuyến ứng viên nghiên cứu."
      />
    )
  }
  if (loading) {
    return (
      <StateNotice
        kind="loading"
        title="Đang tải dữ liệu nghiên cứu TV2…"
        description="Đang đọc danh mục bộ dữ liệu và tuyến ứng viên nghiên cứu từ máy chủ."
      />
    )
  }
  if (error) {
    return (
      <StateNotice
        kind="error"
        title="Không tải được dữ liệu TV2"
        description={error}
        actionLabel="Thử lại"
        onAction={() => window.location.reload()}
      />
    )
  }

  return <Tv2ResearchInventoryView inventory={inventory} routes={routes} />
}

export function Tv2ResearchInventoryView({
  inventory,
  routes,
}: {
  inventory: Tv2SourceInventoryRecord[]
  routes: Tv2ResearchRouteRecord[]
}) {
  return (
    <div className="catalog-tab tv2-research-tab">
      <div className="catalog-scope-note" role="note">
        Các bản ghi dưới đây là danh mục bộ dữ liệu nguồn và tuyến ứng viên nghiên cứu. Chúng không được ghi vào danh mục tuyến vận hành, không thay đổi cờ xác minh và không được gửi tới F4/F5.
      </div>

      <h3>Inventory nguồn TV2 ({inventory.length} bộ dữ liệu)</h3>
      <p className="cell-secondary">
        Nhánh nguồn, commit và mã băm của từng bộ dữ liệu hiển thị khi rê chuột lên tên bộ dữ liệu hoặc tệp.
      </p>
      <div className="table-wrap">
        <table className="data-table">
          <thead>
            <tr>
              <th>Nhóm / phiên bản</th>
              <th>Số dòng</th>
              <th>Xác minh / sẵn sàng nhập</th>
              <th>Tệp bằng chứng</th>
              <th>Trạng thái xử lý</th>
            </tr>
          </thead>
          <tbody>
            {inventory.map((item) => (
              <tr key={item.datasetKey}>
                <td title={`Nhánh nguồn: ${item.sourceBranch}\nCommit: ${item.sourceBranchSha}`}>
                  <div className="cell-primary">{item.category}</div>
                  <div className="cell-secondary">{item.version}</div>
                  <div className="cell-secondary cell-mono">{item.datasetKey}</div>
                </td>
                <td>{item.recordCount}</td>
                <td>
                  <div>{item.verificationSummary}</div>
                  <div className="cell-secondary">{item.importReadiness}</div>
                </td>
                <td
                  className="tv2-artifact-cell"
                  title={`SHA-256 tệp: ${item.artifactSha256}\nSHA-256 manifest: ${item.manifestSha256}`}
                >
                  <div className="cell-secondary">{item.artifactPath}</div>
                  <div className="cell-secondary cell-mono">
                    Commit {item.sourceBranchSha.slice(0, 7)} · SHA-256 {item.artifactSha256.slice(0, 12)}…
                  </div>
                </td>
                <td>
                  <StatusBadge tone={item.currentLiveStatus.includes('Imported') ? 'info' : 'neutral'}>
                    {item.currentLiveStatus}
                  </StatusBadge>
                  <div className="cell-secondary">
                    Đã gộp vào nhánh tổng hợp: {item.inConsolidatedBranch ? 'có' : 'chưa'}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h3>Route candidates nghiên cứu ({routes.length} bản ghi)</h3>
      <p className="cell-secondary">
        Tuyến ứng viên PENDING: chưa được duyệt để dùng vận hành. Khoảng cách làm tròn 0,1 km; số gốc hiển thị khi rê chuột.
      </p>
      <div className="table-wrap">
        <table className="data-table">
          <thead>
            <tr>
              <th>Mã tuyến</th>
              <th>Bộ dữ liệu</th>
              <th>Khoảng cách ứng viên (km)</th>
              <th>Đánh giá / pháp lý</th>
              <th>Xác minh</th>
              <th>Sẵn sàng vận hành</th>
            </tr>
          </thead>
          <tbody>
            {routes.map((route) => {
              const rawDistance = route.sourceRecord.candidate_distance_km ?? route.sourceRecord.contract_distance_km
              const distance = formatDecimalVi(rawDistance, { maxFractionDigits: 1, minFractionDigits: 1 }) ?? '—'
              const review = route.sourceRecord.review_label ?? route.sourceRecord.review_label_road_final ?? route.sourceRecord.legal_feasibility ?? '—'
              return (
                <tr key={`${route.datasetKey}:${route.recordId}`}>
                  <td title={`Nhánh nguồn: ${route.sourceBranch}`}>
                    <div className="cell-primary">{route.recordId}</div>
                  </td>
                  <td className="cell-mono">{route.datasetKey}</td>
                  <td className="cell-mono" title={rawDistance == null ? undefined : String(rawDistance)}>
                    {distance}
                  </td>
                  <td>{String(review)}</td>
                  <td><StatusBadge tone="warning">{route.verificationStatus}</StatusBadge></td>
                  <td>
                    <StatusBadge tone="neutral">
                      {route.logisticsReady ? 'Có' : 'Chưa'}
                    </StatusBadge>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}
