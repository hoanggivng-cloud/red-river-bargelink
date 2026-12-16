import { useMemo, useState } from 'react'
import type { ImportedScenario } from '../../api/researchPlanning'
import { formatDateTimeVn } from '../../utils/formatters'
import {
  backendCheckLabel,
  filterScenarioShipments,
  formatContainerComposition,
  kcnDisplayName,
  lotLabel,
  reasonLabel,
  selectionTotals,
  tripLabel,
  type DisplayTrip,
} from './f4Presentation'

export function F4ShipmentSelection({ scenario, ids, onChange, disabled = false }: {
  scenario: ImportedScenario; ids: string[]; onChange: (ids: string[]) => void; disabled?: boolean
}) {
  const selectedIdSet = useMemo(() => new Set(ids), [ids])
  const lots = useMemo(
    () => scenario.shipments.filter(s => selectedIdSet.has(s.id)),
    [scenario.shipments, selectedIdSet],
  )
  const totals = useMemo(() => selectionTotals(lots), [lots])
  const origins = useMemo(
    () => [...new Set(scenario.shipments.map(s => s.origin))].sort(),
    [scenario.shipments],
  )

  const [originFilter, setOriginFilter] = useState<string>('ALL')
  const [searchQuery, setSearchQuery] = useState('')

  const filteredShipments = useMemo(
    () => filterScenarioShipments(scenario.shipments, originFilter, searchQuery),
    [scenario.shipments, originFilter, searchQuery],
  )

  const targetSameKcn =
    originFilter !== 'ALL'
      ? originFilter
      : (lots[0]?.origin ?? origins[0] ?? '')

  const handleSelectFiltered = () => {
    const next = new Set(ids)
    for (const s of filteredShipments) next.add(s.id)
    onChange([...next])
  }

  const handleSelectSameKcn = () => {
    if (!targetSameKcn) return
    const next = new Set(ids)
    for (const s of scenario.shipments) {
      if (s.origin === targetSameKcn) next.add(s.id)
    }
    onChange([...next])
  }

  return <div>
    <div className="f4-selection-tools">
      <div className="f4-origin-actions">
        <select
          aria-label="Lọc theo KCN"
          className="field-select"
          value={originFilter}
          disabled={disabled}
          onChange={e => setOriginFilter(e.target.value)}
        >
          <option value="ALL">Tất cả KCN ({scenario.shipments.length} lô)</option>
          {origins.map(o => {
            const count = scenario.shipments.filter(s => s.origin === o).length
            const name = kcnDisplayName(o)
            return <option key={o} value={o}>{name ? `${o} · ${name}` : o} ({count})</option>
          })}
        </select>
        <input
          type="search"
          aria-label="Tìm kiếm theo mã lô"
          className="field-input f4-lot-search"
          placeholder="Tìm mã lô (VD: L001)…"
          value={searchQuery}
          disabled={disabled}
          onChange={e => setSearchQuery(e.target.value)}
        />
      </div>
      <div className="f4-selection-buttons">
        <button
          type="button"
          className="btn btn--secondary btn--sm"
          disabled={disabled || filteredShipments.length === 0}
          onClick={handleSelectFiltered}
        >
          Chọn tất cả lô đang lọc ({filteredShipments.length})
        </button>
        <button
          type="button"
          className="btn btn--secondary btn--sm"
          disabled={disabled || !targetSameKcn}
          title={targetSameKcn ? `Chọn tất cả lô xuất phát từ ${targetSameKcn}` : undefined}
          onClick={handleSelectSameKcn}
        >
          Chọn tất cả lô cùng KCN{targetSameKcn ? ` (${targetSameKcn})` : ''}
        </button>
        <button
          type="button"
          className="btn btn--ghost btn--sm"
          disabled={disabled || !ids.length}
          onClick={() => onChange([])}
        >
          Bỏ chọn tất cả
        </button>
      </div>
    </div>

    <p className="f4-selection-total" role="status">
      {totals.lots > 0 ? (
        <>Đã chọn: <strong>{totals.lots} lô · {totals.containers} container · {totals.teu} TEU</strong></>
      ) : (
        <span>Chưa chọn lô hàng để so sánh chi phí.</span>
      )}
    </p>

    <div className="f4-lots-scroll">
      <table className="data-table f4-lot-table">
        <thead>
          <tr>
            <th>Chọn</th>
            <th>Lô hàng</th>
            <th>KCN xuất phát</th>
            <th>Container</th>
            <th>Tổng TEU</th>
            <th>Hạn giao cảng</th>
          </tr>
        </thead>
        <tbody>
          {filteredShipments.length === 0 ? (
            <tr>
              <td colSpan={6} className="f4-empty-filter">
                Không có lô hàng nào khớp bộ lọc hiện tại.
              </td>
            </tr>
          ) : (
            filteredShipments.map(s => {
              const checked = selectedIdSet.has(s.id)
              const kcnName = kcnDisplayName(s.origin)
              const totalCont = s.containers20ft + s.containers40ft
              const totalTeu = s.containers20ft + 2 * s.containers40ft
              return <tr key={s.id} className={checked ? 'f4-selected-row' : ''}>
                <td data-label="Chọn">
                  <label className="f4-lot-choice">
                    <input
                      type="checkbox"
                      disabled={disabled}
                      checked={checked}
                      onChange={e => onChange(e.target.checked ? [...ids, s.id] : ids.filter(id => id !== s.id))}
                      aria-label={`Chọn lô ${lotLabel(s.referenceCode)} · ${s.origin}`}
                    />
                  </label>
                </td>
                <td data-label="Lô hàng" title={s.referenceCode}>
                  <strong>{lotLabel(s.referenceCode)}</strong>
                  <small className="f4-raw-code">{s.referenceCode}</small>
                </td>
                <td data-label="KCN xuất phát">
                  <strong>{kcnName ?? s.origin}</strong>
                  {kcnName && <small className="f4-raw-code">{s.origin}</small>}
                </td>
                <td data-label="Container">
                  <span>{formatContainerComposition(s.containers20ft, s.containers40ft)}</span>
                  <small className="f4-raw-code">{totalCont} container</small>
                </td>
                <td data-label="Tổng TEU"><strong>{totalTeu} TEU</strong></td>
                <td data-label="Hạn giao cảng">{formatDateTimeVn(s.cutoffAt)}</td>
              </tr>
            })
          )}
        </tbody>
      </table>
    </div>
    <p className="f4-help">
      Mỗi lô có thể gồm nhiều container. Các lô được chọn sẽ được kiểm tra khả năng sử dụng chung chuyến sà lan dựa trên tuyến đường, thời gian, sức chứa và rủi ro.
    </p>
  </div>
}

export function F4TripSelection({ trips, tripId, onChange, disabled = false }: { trips: DisplayTrip[]; tripId: string; onChange: (id: string) => void; disabled?: boolean }) {
  return <div className="f4-trip-list">{trips.map(t => <article className={`f4-trip${t.id === tripId ? ' f4-trip--selected' : ''}${!t.selectable ? ' f4-trip--unavailable' : ''}`} key={t.id}>
    <label className="f4-trip-choice"><input type="radio" name="f4-trip" aria-label={`Chọn chuyến ${tripLabel(t.code)}`} checked={tripId === t.id} disabled={disabled || !t.selectable} onChange={() => onChange(t.id)} /><span><strong>Chuyến {tripLabel(t.code)} · {t.fullCharter ? 'Thuê nguyên chuyến' : 'Mua chỗ định kỳ'}</strong><small className="f4-raw-code">{t.code}</small></span><span className={`f4-eligibility${t.selectable ? ' f4-eligibility--ready' : ''}`}>{t.selectable ? 'Có thể ghép theo Backend' : 'Không phù hợp'}</span></label>
    <dl className="f4-trip-info"><div><dt>Khởi hành</dt><dd>{formatDateTimeVn(t.departureAt)}</dd></div><div><dt>Sức chứa</dt><dd>{t.capacityTeu} TEU</dd></div><div><dt>Thời gian</dt><dd>{backendCheckLabel(t, ['readyForTrip', 'meetsCutoff', 'icdWindow'])}</dd></div><div><dt>Rủi ro lỡ tàu</dt><dd>{backendCheckLabel(t, ['withinBeta'])}</dd></div></dl>
    {!t.selectable && <ul className="f4-trip-reasons">{t.reasons.map((r, i) => <li key={i}>{reasonLabel(r)}</li>)}</ul>}
  </article>)}</div>
}
