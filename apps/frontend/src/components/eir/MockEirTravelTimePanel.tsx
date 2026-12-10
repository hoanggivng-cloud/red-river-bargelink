import { useState } from 'react'
import request from '../../data/mockEirTravelRequest.json'
import response from '../../data/mockEirTravelResponse.json'
import type { EirTravelTimeRequest, EirTravelTimeResponse } from '../../types/eirTravelTime'
import {
  filterEirTravelTimeExample,
  prepareEirTravelTimeExample,
  type EirTravelTimeFilters,
} from '../../utils/eirTravelTimeExample'
import { formatDateTimeVn } from '../../utils/formatters'
import { SectionCard } from '../ui/SectionCard'
import { StateNotice } from '../ui/StateNotice'
import { StatusBadge } from '../ui/StatusBadge'

const example = prepareEirTravelTimeExample(request as EirTravelTimeRequest, response as EirTravelTimeResponse)
const numberFormat = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 4 })

function seasonLabel(season: string | null): string {
  if (season === 'DRY') return 'Mùa khô'
  if (season === 'FLOOD') return 'Mùa lũ'
  return season ?? 'Chưa có nhãn mùa'
}

export function MockEirTravelTimePanel() {
  const [filters, setFilters] = useState<EirTravelTimeFilters>({
    originNode: '', destNode: '', mode: '', season: '', dataStatus: '', fromDate: '', toDate: '',
  })
  if (example.kind === 'invalid') {
    return <StateNotice kind="error" title="Không đọc được ví dụ F10 của TV3" description={example.message} />
  }

  const originNodes = [...new Set(example.groups.map(({ origin_node }) => origin_node))]
  const destNodes = [...new Set(example.groups.map(({ dest_node }) => dest_node))]
  const modes = [...new Set(example.groups.map(({ mode }) => mode))]
  const seasons = [...new Set(example.groups.flatMap(({ season }) => season ? [season] : []))]
  const dataStatuses = [...new Set(example.groups.map(({ data_status }) => data_status))]
  const { samples, groups, invalidRange } = filterEirTravelTimeExample(example, filters)
  const hasFilters = Boolean(filters.originNode || filters.destNode || filters.mode || filters.season || filters.dataStatus || filters.fromDate || filters.toDate)
  const unconfirmedExcluded = example.exclusions.filter(({ reason }) => reason === 'NOT_CONFIRMED').length

  return (
    <div className="page-stack">
      <SectionCard title="Nguồn dữ liệu và bộ lọc" headerRight={<StatusBadge tone="warning">Ví dụ TV3 · Mock / Synthetic</StatusBadge>}>
        <div className="page-stack">
          <p className="cell-secondary">
            PROVISIONAL DEMO CONTRACT — NOT OPERATIONALLY APPROVED. Đọc nguyên cặp EIR và kết quả tổng hợp OCR 0.3-proposed ({example.version}).
            Gate-to-gate và berth-to-berth là hai metric riêng; ví dụ này không gọi dịch vụ, tính lại duration hoặc áp dụng ngưỡng vận hành.
          </p>
          <div className="form-skeleton__row">
            <label className="form-field">
              <span>Node xuất phát</span>
              <select className="field-select" value={filters.originNode} onChange={(event) => setFilters({ ...filters, originNode: event.target.value })}>
                <option value="">Tất cả node xuất phát</option>
                {originNodes.map((node) => <option key={node} value={node}>{node}</option>)}
              </select>
            </label>
            <label className="form-field">
              <span>Node đích</span>
              <select className="field-select" value={filters.destNode} onChange={(event) => setFilters({ ...filters, destNode: event.target.value })}>
                <option value="">Tất cả node đích</option>
                {destNodes.map((node) => <option key={node} value={node}>{node}</option>)}
              </select>
            </label>
          </div>
          <div className="form-skeleton__row">
            <label className="form-field">
              <span>Mode</span>
              <select className="field-select" value={filters.mode} onChange={(event) => setFilters({ ...filters, mode: event.target.value })}>
                <option value="">Tất cả mode</option>
                {modes.map((mode) => <option key={mode} value={mode}>{mode}</option>)}
              </select>
            </label>
            <label className="form-field">
              <span>Season theo nguồn</span>
              <select className="field-select" value={filters.season} onChange={(event) => setFilters({ ...filters, season: event.target.value })}>
                <option value="">Tất cả season</option>
                {seasons.map((season) => <option key={season} value={season}>{seasonLabel(season)}</option>)}
              </select>
            </label>
          </div>
          <div className="form-skeleton__row">
            <label className="form-field">
              <span>Data status</span>
              <select className="field-select" value={filters.dataStatus} onChange={(event) => setFilters({ ...filters, dataStatus: event.target.value })}>
                <option value="">Tất cả data status</option>
                {dataStatuses.map((status) => <option key={status} value={status}>{status}</option>)}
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
          <p className="cell-secondary">Lọc theo event time đến cảng trong Asia/Ho_Chi_Minh. Nguồn event timestamps được giữ ở UTC.</p>
        </div>
      </SectionCard>

      {invalidRange ? (
        <StateNotice kind="error" title="Khoảng ngày chưa hợp lệ" description="Ngày bắt đầu phải sớm hơn hoặc bằng ngày kết thúc." />
      ) : samples.length === 0 ? (
        <StateNotice
          kind="empty"
          title={example.samples.length > 0 ? 'Không có mẫu khớp bộ lọc' : 'Chưa có mẫu thời gian hợp lệ'}
          description={example.samples.length > 0 ? 'Hãy chọn node, mode, season, data status hoặc khoảng ngày khác.' : 'Nguồn chưa cung cấp cặp EIR hợp lệ để hiển thị.'}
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

          <SectionCard title="Thống kê theo node, mode và provenance">
            <div className="table-wrap">
              <table className="data-table">
                <thead><tr><th scope="col">Node xuất phát</th><th scope="col">Node đích</th><th scope="col">Mode</th><th scope="col">Season</th><th scope="col">Data status</th><th scope="col">Số mẫu</th><th scope="col">Trạng thái</th></tr></thead>
                <tbody>
                  {groups.map((group) => (
                    <tr key={JSON.stringify([group.origin_node, group.dest_node, group.mode, group.season, group.data_status])}>
                      <td>{group.origin_node}</td>
                      <td>{group.dest_node}</td>
                      <td>{group.mode}</td>
                      <td>{seasonLabel(group.season)}</td>
                      <td>{group.data_status}</td>
                      <td>{group.sampleCount}</td>
                      <td>{group.sampleCount !== group.n ? 'Đang xem một phần nhóm' : group.insufficient_data ? 'Chưa đủ mẫu' : 'Có nhóm trong nguồn'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </SectionCard>

          <SectionCard title="Chi tiết mẫu thời gian">
            <div className="table-wrap">
              <table className="data-table">
                <thead><tr><th scope="col">Container</th><th scope="col">Node xuất phát</th><th scope="col">Node đích</th><th scope="col">Mode</th><th scope="col">Season</th><th scope="col">Data status</th><th scope="col">Depart UTC</th><th scope="col">Arrive local</th><th scope="col">Travel time (h)</th></tr></thead>
                <tbody>
                  {samples.map((sample) => (
                    <tr key={sample.key}>
                      <td>{sample.container_number}</td>
                      <td>{sample.origin_node}</td>
                      <td>{sample.dest_node}</td>
                      <td>{sample.mode}</td>
                      <td>{seasonLabel(sample.season)}</td>
                      <td>{sample.data_status}</td>
                      <td className="cell-mono">{sample.depart_utc}</td>
                      <td className="cell-mono">{formatDateTimeVn(sample.arrive_utc)}</td>
                      <td className="cell-mono">{numberFormat.format(sample.travel_hours)}</td>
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
