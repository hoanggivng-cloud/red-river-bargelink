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
        title="TV2 source inventory dùng API thật"
        description="Chuyển Data Mode sang API để đọc inventory và các tuyến nghiên cứu từ NestJS."
      />
    )
  }
  if (loading) {
    return (
      <StateNotice
        kind="loading"
        title="Đang tải inventory TV2…"
        description="Đang đọc source inventory và route research từ NestJS."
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
        Các bản ghi dưới đây là inventory nguồn và route candidate nghiên cứu. Chúng không được ghi vào danh mục tuyến vận hành, không thay đổi cờ xác minh và không được gửi tới F4/F5.
      </div>

      <h3>Inventory nguồn TV2 ({inventory.length} bộ dữ liệu)</h3>
      <div className="table-wrap">
        <table className="data-table">
          <thead>
            <tr>
              <th>Nhóm / phiên bản</th>
              <th>Số dòng</th>
              <th>Verification / import readiness</th>
              <th>Nhánh nguồn / commit</th>
              <th>Artifact / SHA-256</th>
              <th>Trạng thái pipeline</th>
            </tr>
          </thead>
          <tbody>
            {inventory.map((item) => (
              <tr key={item.datasetKey}>
                <td>
                  <div className="cell-primary">{item.category}</div>
                  <div className="cell-secondary">{item.version}</div>
                  <div className="cell-secondary cell-mono">{item.datasetKey}</div>
                </td>
                <td>{item.recordCount}</td>
                <td>
                  <div>{item.verificationSummary}</div>
                  <div className="cell-secondary">{item.importReadiness}</div>
                </td>
                <td>
                  <div>{item.sourceBranch}</div>
                  <div className="cell-secondary cell-mono">{item.sourceBranchSha}</div>
                </td>
                <td>
                  <div className="cell-secondary">{item.artifactPath}</div>
                  <div className="cell-mono">{item.artifactSha256}</div>
                  <div className="cell-secondary">Manifest SHA-256: {item.manifestSha256}</div>
                </td>
                <td>
                  <StatusBadge tone={item.currentLiveStatus.includes('Imported') ? 'info' : 'neutral'}>
                    {item.currentLiveStatus}
                  </StatusBadge>
                  <div className="cell-secondary">Trong consolidated: {String(item.inConsolidatedBranch)}</div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h3>Route candidates nghiên cứu ({routes.length} bản ghi)</h3>
      <div className="table-wrap">
        <table className="data-table">
          <thead>
            <tr>
              <th>Route ID</th>
              <th>Dataset</th>
              <th>Khoảng cách ứng viên (km)</th>
              <th>Review / legal status</th>
              <th>Xác minh</th>
              <th>Logistics ready</th>
            </tr>
          </thead>
          <tbody>
            {routes.map((route) => {
              const distance = route.sourceRecord.candidate_distance_km ?? route.sourceRecord.contract_distance_km ?? '—'
              const review = route.sourceRecord.review_label ?? route.sourceRecord.review_label_road_final ?? route.sourceRecord.legal_feasibility ?? '—'
              return (
                <tr key={`${route.datasetKey}:${route.recordId}`}>
                  <td>
                    <div className="cell-primary">{route.recordId}</div>
                    <div className="cell-secondary">{route.sourceBranch}</div>
                  </td>
                  <td className="cell-mono">{route.datasetKey}</td>
                  <td className="cell-mono">{distance}</td>
                <td>{String(review)}</td>
                  <td><StatusBadge tone="warning">{route.verificationStatus}</StatusBadge></td>
                  <td><StatusBadge tone="neutral">{String(route.logisticsReady)}</StatusBadge></td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}
