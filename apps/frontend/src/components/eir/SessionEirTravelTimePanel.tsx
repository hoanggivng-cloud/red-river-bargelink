import { useEffect, useState } from 'react'
import { formatApiError, isAbortError } from '../../api/client'
import { fetchSessionTravelTimes, type SessionTravelStatistics } from '../../api/eirSession'
import { hasSessionPermission } from '../../context/authSession'
import { useAuthSession } from '../../context/useAuthSession'
import { useDataMode } from '../../context/useDataMode'
import { SectionCard } from '../ui/SectionCard'
import { StateNotice } from '../ui/StateNotice'

const hours = (value: number | null) =>
  value === null ? '—' : value.toLocaleString('vi-VN', { maximumFractionDigits: 2 })
const season = (value: string | null) =>
  value === 'DRY' ? 'Mùa khô' : value === 'FLOOD' ? 'Mùa lũ' : 'Chưa gán mùa'

/**
 * F10 from the authenticated PostgreSQL session workflow: only documents a
 * second person confirmed, one per SHA-256. Kept separate from the local-demo
 * JSON store so the two provenances are never summed together.
 */
export function SessionEirTravelTimePanel() {
  const { dataMode, capabilities } = useDataMode()
  const auth = useAuthSession()
  const enabled =
    dataMode === 'api' &&
    capabilities?.kind === 'ready' &&
    capabilities.capabilities.eirSessionWorkflow === true &&
    hasSessionPermission('eir:read', auth)
  const [minSamples, setMinSamples] = useState(1)
  const [reload, setReload] = useState(0)
  const [state, setState] = useState<{ key: string; data: SessionTravelStatistics | null; error: string }>()
  const key = `${minSamples}:${reload}`
  useEffect(() => {
    if (!enabled) return
    const controller = new AbortController()
    fetchSessionTravelTimes(minSamples, controller.signal)
      .then((data) => setState({ key, data, error: '' }))
      .catch((error: unknown) => {
        if (!isAbortError(error)) setState({ key, data: null, error: formatApiError(error).message })
      })
    return () => controller.abort()
  }, [enabled, minSamples, key])
  if (!enabled) return null
  const current = state?.key === key ? state : undefined
  const data = current?.data
  return (
    <SectionCard title="Thống kê F10 · hồ sơ EIR đã xác nhận (PostgreSQL, phiên đăng nhập)">
      <p className="form-note">
        Nguồn: luồng EIR có phiên đăng nhập. Chỉ tính phiếu đã được người thứ hai xác nhận, mỗi nội dung SHA-256 một lần.
        Dữ liệu synthetic, không cộng với kho demo cục bộ bên dưới.
      </p>
      <div className="action-row">
        <label className="form-field">
          <span>Số mẫu tối thiểu</span>
          <input type="number" min={1} step={1} value={minSamples}
            onChange={(e) => { const n = Number(e.target.value); if (Number.isSafeInteger(n) && n >= 1) setMinSamples(n) }} />
        </label>
        <button type="button" className="btn btn--secondary" onClick={() => setReload((n) => n + 1)}>Tính lại</button>
      </div>
      {!current && <StateNotice kind="loading" title="Đang tính thống kê…" description="NestJS đọc phiếu đã xác nhận rồi gửi sang dịch vụ thống kê." />}
      {current?.error && <StateNotice kind="error" title="Không tính được thống kê F10" description={current.error} />}
      {data && (
        <>
          <ul aria-label="Đếm hồ sơ F10 phiên đăng nhập">
            <li>Phiếu đã xác nhận: {data.counts.confirmedDocuments}</li>
            <li>Nội dung khác nhau (SHA-256): {data.counts.distinctContent}</li>
            <li>Bản trùng nội dung bị loại: {data.counts.duplicateContentExcluded}</li>
            <li>Trang thiếu trường bị bỏ qua: {data.counts.incompletePagesSkipped}</li>
            <li>Bản ghi gửi đi thống kê: {data.counts.recordsSent}</li>
            {data.response && <li>Cặp ghép được: {data.response.counts.paired} · bị loại khi ghép: {data.response.counts.excluded}</li>}
          </ul>
          {!data.response && <StateNotice kind="empty" title="Chưa có phiếu đã xác nhận đủ trường" description="Không gọi dịch vụ thống kê và không hiển thị số liệu giả." />}
          {data.response && data.response.summary.length === 0 && <StateNotice kind="empty" title="Chưa ghép được cặp GATE_OUT/GATE_IN" description="Cần cặp phiếu cùng container ở hai điểm khác nhau." />}
          {data.response && data.response.summary.length > 0 && (
            <div className="table-wrap"><table className="data-table">
              <thead><tr><th>Tuyến</th><th>Phương thức</th><th>Mùa</th><th>n</th><th>Trung vị (h)</th><th>P95 (h)</th><th>Min–max (h)</th><th>Dữ liệu</th></tr></thead>
              <tbody>{data.response.summary.map((row, i) => (
                <tr key={i}>
                  <td>{row.origin_node} → {row.dest_node}</td><td>{row.mode}</td><td>{season(row.season)}</td><td>{row.n}</td>
                  <td>{hours(row.median_hours)}</td><td>{hours(row.p95_hours)}</td><td>{hours(row.min_hours)}–{hours(row.max_hours)}</td>
                  <td>{row.data_status}{row.insufficient_data ? ' · chưa đủ mẫu' : ''}</td>
                </tr>
              ))}</tbody>
            </table></div>
          )}
          {data.exclusions.length > 0 && (
            <details><summary>Phiếu bị loại vì trùng nội dung ({data.exclusions.length})</summary>
              <ul>{data.exclusions.map((x) => <li key={x.documentId}>{x.documentId} trùng {x.keptDocumentId}</li>)}</ul>
            </details>
          )}
        </>
      )}
    </SectionCard>
  )
}
