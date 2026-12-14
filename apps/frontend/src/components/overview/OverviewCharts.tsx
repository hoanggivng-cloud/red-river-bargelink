import type { ShipmentRecord } from '../../types/shipments'
import type { DashboardShipmentData } from '../../utils/overviewDashboard'
import { formatDateTimeVn } from '../../utils/formatters'
import { formatPercentVi } from '../../utils/numberFormat'

const numberFormat = new Intl.NumberFormat('vi-VN')

function displayLocationName(location: { code?: string | null; name?: string | null }, fallback: string) {
  if (location.code === 'F2_TEST_ORIGIN_V1') return 'Điểm xuất phát kiểm thử'
  if (location.code === 'F2_TEST_DESTINATION_V1') return 'Điểm đến kiểm thử'
  return location.name?.trim() || location.code?.trim() || fallback
}

export function LocationBars({ records }: { records: ShipmentRecord[] }) {
  const totals = new Map<string, { key: string; name: string; count: number }>()
  for (const shipment of records) {
    const location = shipment.originNode
    const key = location?.id ?? location?.code ?? 'unknown-origin'
    const name = location ? displayLocationName(location, 'Chưa rõ điểm xuất phát') : 'Chưa rõ điểm xuất phát'
    const item = totals.get(key) ?? { key, name, count: 0 }
    item.count += 1
    totals.set(key, item)
  }
  const rows = [...totals.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'vi'))
  const max = Math.max(1, ...rows.map((row) => row.count))

  if (!rows.length) {
    return <p className="dashboard-empty-inline">Chưa có lô hàng để tổng hợp điểm xuất phát.</p>
  }

  return (
    <div className="dashboard-origin-list">
      {rows.slice(0, 6).map((row) => (
        <div className="dashboard-origin-row" key={row.key}>
          <span className="dashboard-origin-row__name" title={row.name}>{row.name}</span>
          <span className="dashboard-origin-row__track" aria-hidden="true">
            <span style={{ width: `${(row.count / max) * 100}%` }} />
          </span>
          <strong className="dashboard-origin-row__count">{numberFormat.format(row.count)}</strong>
        </div>
      ))}
      {rows.length > 6 && <p className="dashboard-empty-inline">Còn {numberFormat.format(rows.length - 6)} điểm xuất phát khác trong danh sách.</p>}
    </div>
  )
}

export function CutoffTimeline({ records, referenceTime }: { records: ShipmentRecord[]; referenceTime: string }) {
  const allValidRows = records
    .map((row) => ({ row, cutoff: new Date(row.cutoffAt).getTime(), ready: new Date(row.readyAt).getTime() }))
    .filter(({ cutoff }) => Number.isFinite(cutoff))
    .sort((a, b) => a.cutoff - b.cutoff)
  const referenceTimestamp = new Date(referenceTime).getTime()
  const validRows = allValidRows.filter(({ cutoff }) => cutoff >= referenceTimestamp).slice(0, 5)
  const pastCutoffCount = allValidRows.filter(({ cutoff }) => cutoff < referenceTimestamp).length

  const invalidCount = records.length - records.filter((row) => Number.isFinite(new Date(row.cutoffAt).getTime())).length
  if (!records.length) return <p className="dashboard-empty-inline">Chưa có mốc sẵn sàng hoặc cut-off để hiển thị.</p>
  if (!allValidRows.length) return <p className="dashboard-empty-inline">Ngày cut-off của các lô hiện có chưa hợp lệ.</p>
  if (!validRows.length) return <p className="dashboard-empty-inline">Không có cut-off sắp tới trong dữ liệu hiện tại.{pastCutoffCount > 0 ? ` ${numberFormat.format(pastCutoffCount)} mốc đã qua; điều này không tự xác định lô hàng giao trễ.` : ''}</p>

  return (
    <div className="dashboard-timeline">
      {validRows.map(({ row, cutoff, ready }) => (
        <article className="dashboard-timeline__item" key={row.id}>
          <span className="dashboard-timeline__dot" aria-hidden="true" />
          <div className="dashboard-timeline__content">
            <strong>{row.referenceCode || row.id.slice(0, 8)}</strong>
            <span>{displayLocationName(row.originNode, 'Chưa rõ điểm xuất phát')} → {displayLocationName(row.destinationNode, 'Chưa rõ điểm đến')}</span>
            <div className="dashboard-timeline__times">
              <span>Sẵn sàng: {Number.isFinite(ready) ? formatDateTimeVn(new Date(ready).toISOString()) : 'Chưa có ngày hợp lệ'}</span>
              <span>Cut-off: {formatDateTimeVn(new Date(cutoff).toISOString())}</span>
            </div>
          </div>
        </article>
      ))}
      {invalidCount > 0 && <p className="dashboard-empty-inline">{numberFormat.format(invalidCount)} lô có cut-off thiếu hoặc không hợp lệ nên không đưa vào dòng thời gian.</p>}
      {pastCutoffCount > 0 && <p className="dashboard-empty-inline">{numberFormat.format(pastCutoffCount)} mốc cut-off đã qua không được dùng để suy ra trạng thái giao trễ.</p>}
    </div>
  )
}

export function ContainerMix({ data }: { data: DashboardShipmentData }) {
  const total = data.containers20ft + data.containers40ft
  if (!total) return <p className="dashboard-empty-inline">Chưa có số lượng container để phân tích cơ cấu.</p>
  const twentyWidth = (data.containers20ft / total) * 100
  const fortyWidth = (data.containers40ft / total) * 100
  return (
    <div className="dashboard-mix">
      <div className="dashboard-mix__bar" role="img" aria-label={`20 ft: ${data.containers20ft}; 40 ft: ${data.containers40ft}`}>
        <span className="dashboard-mix__segment dashboard-mix__segment--20" style={{ width: `${twentyWidth}%` }} />
        <span className="dashboard-mix__segment dashboard-mix__segment--40" style={{ width: `${fortyWidth}%` }} />
      </div>
      <div className="dashboard-mix__legend">
        <div><span className="dashboard-mix__swatch dashboard-mix__swatch--20" /><span>20 ft</span><strong>{numberFormat.format(data.containers20ft)}</strong><small>{formatPercentVi(twentyWidth, 1)}</small></div>
        <div><span className="dashboard-mix__swatch dashboard-mix__swatch--40" /><span>40 ft</span><strong>{numberFormat.format(data.containers40ft)}</strong><small>{formatPercentVi(fortyWidth, 1)}</small></div>
      </div>
      {total !== data.containers && <p className="dashboard-empty-inline">Tổng cơ cấu theo kích thước ({numberFormat.format(total)}) khác tổng container Backend trả về ({numberFormat.format(data.containers)}); các giá trị được giữ riêng.</p>}
    </div>
  )
}
