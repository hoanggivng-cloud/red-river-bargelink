import { useState } from 'react'
import request from '../../data/mockEirTravelRequest.json'
import response from '../../data/mockEirTravelResponse.json'
import {
  filterEirTravelTimeExample,
  prepareEirTravelTimeExample,
  type EirMeasurementBoundary,
  type EirTravelTimeFilters,
} from '../../utils/eirTravelTimeExample'
import { formatDateTimeVn } from '../../utils/formatters'
import { SectionCard } from '../ui/SectionCard'
import { StateNotice } from '../ui/StateNotice'
import { StatusBadge } from '../ui/StatusBadge'

const example = prepareEirTravelTimeExample(request, response)
const numberFormat = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 4 })

function seasonLabel(season: string | null): string {
  if (season === 'DRY') return 'Mùa khô'
  if (season === 'FLOOD') return 'Mùa lũ'
  return season ?? 'Chưa có nhãn mùa'
}

function boundaryLabel(boundary: EirMeasurementBoundary): string {
  return boundary === 'BERTH_TO_BERTH' ? 'Bến–bến (berth-to-berth)' : 'Cổng–cổng (gate-to-gate)'
}

export function MockEirTravelTimePanel() {
  const [filters, setFilters] = useState<EirTravelTimeFilters>({ port: '', season: '', fromDate: '', toDate: '' })
  if (example.kind === 'invalid') {
    return <StateNotice kind="error" title="Không đọc được ví dụ F10 của TV3" description={example.message} />
  }

  const ports = [...new Set(example.groups.map(({ port }) => port))]
  const seasons = [...new Set(example.groups.flatMap(({ season }) => season ? [season] : []))]
  const { samples, groups, invalidRange } = filterEirTravelTimeExample(example, filters)
  const hasFilters = Boolean(filters.port || filters.season || filters.fromDate || filters.toDate)
  const unconfirmedExcluded = example.exclusions.filter((reason) => reason === 'NOT_CONFIRMED').length

  return (
    <div className="page-stack">
      <SectionCard title="Nguồn dữ liệu và bộ lọc" headerRight={<StatusBadge tone="warning">Ví dụ TV3 · Mock / Synthetic</StatusBadge>}>
        <div className="page-stack">
          <p className="cell-secondary">
            Đọc cặp EIR và kết quả tổng hợp đã cung cấp trong ví dụ TV3 ({example.version}).
            Phiếu trên màn hình Số hóa EIR thuộc luồng F3 riêng.
          </p>
          <div className="form-skeleton__row">
            <label className="form-field">
              <span>Điểm đến (node)</span>
              <select className="field-select" value={filters.port} onChange={(event) => setFilters({ ...filters, port: event.target.value })}>
                <option value="">Tất cả điểm đến trong ví dụ</option>
                {ports.map((port) => <option key={port} value={port}>{port}</option>)}
              </select>
            </label>
            <label className="form-field">
              <span>Mùa theo nhãn nguồn</span>
              <select className="field-select" value={filters.season} onChange={(event) => setFilters({ ...filters, season: event.target.value })}>
                <option value="">Tất cả mùa trong ví dụ</option>
                {seasons.map((season) => <option key={season} value={season}>{seasonLabel(season)}</option>)}
              </select>
            </label>
          </div>
          <div className="form-skeleton__row">
            <label className="form-field">
              <span>Ngày đến cảng sớm nhất</span>
              <input type="date" className="field-input" value={filters.fromDate} onChange={(event) => setFilters({ ...filters, fromDate: event.target.value })} />
            </label>
            <label className="form-field">
              <span>Ngày đến cảng muộn nhất</span>
              <input type="date" className="field-input" value={filters.toDate} onChange={(event) => setFilters({ ...filters, toDate: event.target.value })} />
            </label>
          </div>
          <p className="cell-secondary">Khoảng ngày theo giờ Việt Nam (Asia/Ho_Chi_Minh).</p>
        </div>
      </SectionCard>

      {invalidRange ? (
        <StateNotice kind="error" title="Khoảng ngày chưa hợp lệ" description="Ngày bắt đầu phải sớm hơn hoặc bằng ngày kết thúc." />
      ) : samples.length === 0 ? (
        <StateNotice
          kind="empty"
          title={example.samples.length > 0 ? 'Không có mẫu khớp bộ lọc' : 'Chưa có mẫu thời gian hợp lệ'}
          description={example.samples.length > 0 ? 'Hãy chọn cảng, mùa hoặc khoảng ngày khác.' : 'Nguồn chưa cung cấp cặp EIR hợp lệ để hiển thị.'}
        />
      ) : (
        <>
          <div className="kpi-skeleton-grid" aria-label="Chỉ tiêu thống kê EIR">
            <article className="kpi-tile">
              <span className="kpi-tile__label">Cặp EIR hợp lệ</span>
              <strong className="kpi-tile__value">{samples.length}</strong>
            </article>
            <article className="kpi-tile">
              <span className="kpi-tile__label">Mẫu thời gian</span>
              <strong className="kpi-tile__value">{samples.length}</strong>
            </article>
            {!hasFilters && (
              <>
                <article className="kpi-tile">
                  <span className="kpi-tile__label">Bản ghi EIR đầu vào</span>
                  <strong className="kpi-tile__value">{example.counts.received}</strong>
                  <span className="kpi-tile__hint">Đã xác nhận {example.counts.confirmed}</span>
                </article>
                <article className="kpi-tile">
                  <span className="kpi-tile__label">Bản ghi bị loại</span>
                  <strong className="kpi-tile__value">{example.counts.excluded}</strong>
                  {unconfirmedExcluded > 0 && <span className="kpi-tile__hint">Chưa xác nhận {unconfirmedExcluded}</span>}
                </article>
              </>
            )}
          </div>

          <SectionCard title="Phân bố thời gian vận chuyển">
            <StateNotice
              kind="empty"
              title="Chưa có dữ liệu để vẽ histogram"
              description="Ví dụ TV3 báo chưa đủ mẫu và chưa cung cấp các khoảng phân bố."
            />
          </SectionCard>

          <SectionCard title="Thống kê theo tuyến và mùa">
            <div className="table-wrap">
              <table className="data-table">
                <thead><tr><th scope="col">Tuyến (node)</th><th scope="col">Ranh giới đo</th><th scope="col">Mùa</th><th scope="col">Số mẫu</th><th scope="col">Trạng thái</th></tr></thead>
                <tbody>
                  {groups.map((group) => (
                    <tr key={JSON.stringify([group.originNode, group.port, group.mode, group.season])}>
                      <td>{group.originNode} → {group.port}</td>
                      <td>{boundaryLabel(group.boundary)} · {group.mode}</td>
                      <td>{seasonLabel(group.season)}</td>
                      <td>{group.sampleCount}</td>
                      <td>{group.sampleCount !== group.n ? 'Đang xem một phần nhóm' : group.insufficientData ? 'Chưa đủ mẫu' : 'Có nhóm trong nguồn'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </SectionCard>

          <SectionCard title="Chi tiết mẫu thời gian">
            <div className="table-wrap">
              <table className="data-table">
                <thead><tr><th scope="col">Tuyến (node)</th><th scope="col">Ranh giới đo</th><th scope="col">Mùa</th><th scope="col">Đến cảng (giờ Việt Nam)</th><th scope="col">Thời gian (giờ)</th></tr></thead>
                <tbody>
                  {samples.map((sample) => (
                    <tr key={sample.key}>
                      <td>{sample.originNode} → {sample.port}</td>
                      <td>{boundaryLabel(sample.boundary)} · {sample.mode}</td>
                      <td>{seasonLabel(sample.season)}</td>
                      <td className="cell-mono">{formatDateTimeVn(sample.arrivalUtc)}</td>
                      <td className="cell-mono">{numberFormat.format(sample.hours)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </SectionCard>
        </>
      )}
    </div>
  )
}
