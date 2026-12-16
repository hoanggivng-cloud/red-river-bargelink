import { useState } from 'react'
import type { ImportedScenario } from '../../api/researchPlanning'
import { formatDateTimeVn } from '../../utils/formatters'
import { backendCheckLabel, lotLabel, reasonLabel, selectionTotals, tripLabel, type DisplayTrip } from './f4Presentation'

export function F4ShipmentSelection({ scenario, ids, onChange, disabled = false }: {
  scenario: ImportedScenario; ids: string[]; onChange: (ids: string[]) => void; disabled?: boolean
}) {
  const lots = scenario.shipments.filter(s => ids.includes(s.id))
  const totals = selectionTotals(lots)
  const origins = [...new Set(scenario.shipments.map(s => s.origin))]
  const [origin, setOrigin] = useState(origins[0] ?? '')
  return <div>
    <div className="f4-selection-tools"><div className="f4-origin-actions">
      <select aria-label="KCN để chọn nhanh" className="field-select" value={origin} disabled={disabled} onChange={e => setOrigin(e.target.value)}>{origins.map(o => <option key={o} value={o}>{o}</option>)}</select>
      <button type="button" className="btn btn--secondary btn--sm" disabled={disabled || !origin} onClick={() => onChange(scenario.shipments.filter(s => s.origin === origin).map(s => s.id))}>Chọn tất cả lô cùng {origin}</button>
    </div><button type="button" className="btn btn--ghost btn--sm" disabled={disabled || !ids.length} onClick={() => onChange([])}>Xóa toàn bộ lựa chọn</button></div>
    <p className="f4-selection-total" role="status">Đã chọn <strong>{totals.lots} lô · {totals.containers} container · {totals.teu} TEU</strong></p>
    <div className="f4-lots-scroll"><table className="data-table f4-lot-table"><thead><tr><th>Chọn lô</th><th>KCN</th><th>Loại container / số lượng</th><th>TEU</th><th>Hạn giao tại cảng</th></tr></thead><tbody>
      {scenario.shipments.map(s => <tr key={s.id} className={ids.includes(s.id) ? 'f4-selected-row' : ''}>
        <td><label className="f4-lot-choice"><input type="checkbox" disabled={disabled} checked={ids.includes(s.id)} onChange={e => onChange(e.target.checked ? [...ids, s.id] : ids.filter(id => id !== s.id))} aria-label={`Chọn lô ${lotLabel(s.referenceCode)} · ${s.origin}`} /><span><strong>Lô {lotLabel(s.referenceCode)}</strong><small className="f4-raw-code">{s.referenceCode}</small></span></label></td>
        <td data-label="KCN">{s.origin}</td><td data-label="Container">{s.containers20ft} × 20ft · {s.containers40ft} × 40ft<small className="f4-raw-code">{s.containers20ft + s.containers40ft} container</small></td>
        <td data-label="TEU">{s.containers20ft + 2 * s.containers40ft}</td><td data-label="Hạn giao">{formatDateTimeVn(s.cutoffAt)}</td>
      </tr>)}
    </tbody></table></div>
    <p className="f4-help">Các lô cùng KCN vẫn cần Backend kiểm tra lịch, tuyến, sức chứa, tải trọng và rủi ro trước khi ghép chuyến.</p>
  </div>
}

export function F4TripSelection({ trips, tripId, onChange, disabled = false }: { trips: DisplayTrip[]; tripId: string; onChange: (id: string) => void; disabled?: boolean }) {
  return <div className="f4-trip-list">{trips.map(t => <article className={`f4-trip${t.id === tripId ? ' f4-trip--selected' : ''}${!t.selectable ? ' f4-trip--unavailable' : ''}`} key={t.id}>
    <label className="f4-trip-choice"><input type="radio" name="f4-trip" aria-label={`Chọn chuyến ${tripLabel(t.code)}`} checked={tripId === t.id} disabled={disabled || !t.selectable} onChange={() => onChange(t.id)} /><span><strong>Chuyến {tripLabel(t.code)} · {t.fullCharter ? 'Thuê nguyên chuyến' : 'Mua chỗ định kỳ'}</strong><small className="f4-raw-code">{t.code}</small></span><span className={`f4-eligibility${t.selectable ? ' f4-eligibility--ready' : ''}`}>{t.selectable ? 'Đủ điều kiện để so chi phí' : 'Chưa thể so chi phí'}</span></label>
    <dl className="f4-trip-info"><div><dt>Khởi hành</dt><dd>{formatDateTimeVn(t.departureAt)}</dd></div><div><dt>Sức chứa</dt><dd>{t.capacityTeu} TEU</dd></div><div><dt>Thời gian</dt><dd>{backendCheckLabel(t, ['readyForTrip', 'meetsCutoff', 'icdWindow'])}</dd></div><div><dt>Rủi ro lỡ tàu</dt><dd>{backendCheckLabel(t, ['withinBeta'])}</dd></div></dl>
    <dl className="f4-trip-info"><div><dt>Tuyến của từng lô</dt><dd>{backendCheckLabel(t, ['route'])}</dd></div><div><dt>Sức chứa từng lô</dt><dd>{backendCheckLabel(t, ['fitsOneTrip'])}</dd></div><div><dt>Tải trọng từng lô</dt><dd>{backendCheckLabel(t, ['grossBudget'])}</dd></div><div><dt>Thời hạn xe tải trực tiếp</dt><dd>{backendCheckLabel(t, ['roadDeadline'])}</dd></div></dl>
    {!t.selectable && <><ul className="f4-trip-reasons">{t.reasons.length ? t.reasons.map((r, i) => <li key={i}>{reasonLabel(r)}</li>) : <li>Máy chủ chưa cung cấp lý do. Cần kiểm tra dữ liệu trước khi kết luận.</li>}</ul><p className="f4-help">Đây là kết quả kiểm tra lựa chọn này, chưa phải kết luận sà lan đắt hơn xe tải. Điều kiện có ghi “thiếu” cần được bổ sung hoặc xác minh.</p></>}
    {t.selectable && <p className="f4-help">Đã qua bước kiểm tra để tính chi phí; chưa kết luận phương án này rẻ hơn hoặc có chỗ đặt thực tế.</p>}
  </article>)}</div>
}
