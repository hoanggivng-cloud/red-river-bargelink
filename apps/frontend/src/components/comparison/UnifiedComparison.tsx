import { useState, type ReactNode } from 'react'
import './unifiedComparison.css'
import { SingleMetricColumnChart, ModalSplitTrack } from './ComparisonCharts'
import { SectionCard } from '../ui/SectionCard'
import { displayMetric, type ComparisonView, type ComparisonRow, type SplitUnit } from './comparisonPresentation'

/** One presentation for Demo, saved plans and experimental TLC; adapters never solve or reprice. */
export function UnifiedComparison({ view, children }: { view: ComparisonView; children?: ReactNode }) {
  const [unit, setUnit] = useState<SplitUnit>('teu')
  const milp = view.rows.find(r => r.key === 'milp')
  const invalid = view.rows.find(r => r.key === 'all_road' && r.referenceInvalid)
  const hasReference = view.rows.some(r => r.key === 'all_road' && r.cost !== null)
  const labels = { shipments: 'Số lô', containers: 'Số container', teu: 'TEU' }
  const unitLabel = { shipments: 'lô', containers: 'container', teu: 'TEU' }[unit]
  return <div className="f7-unified page-stack">
    <SectionCard title="Thông tin kế hoạch" headerRight={<span className="f7-source-label">{view.source}</span>}>
      <dl className="f7-plan-info">
        <div><dt>Kịch bản</dt><dd>{view.scenario}</dd></div>
        <div><dt>Chế độ tối ưu</dt><dd>{view.mode}</dd></div>
        <div><dt>Quy mô kế hoạch</dt><dd>{displayMetric(view.counts.lots)} lô · {displayMetric(view.counts.containers)} container · {displayMetric(view.counts.teu)} TEU</dd></div>
      </dl>
      <p className="cell-secondary">{view.verification}</p>
    </SectionCard>
    <section className="f7-overview" aria-label="Chỉ số tổng quan MILP">
      <div><span>{view.costLabel} · MILP</span><strong>{displayMetric(milp?.cost)}</strong><small>VND</small></div>
      <div><span>Tổng CO₂e vận chuyển · MILP</span><strong>{displayMetric(milp?.co2)}</strong><small>kg CO₂e</small></div>
      <div><span>Chênh lệch chi phí · ALL_ROAD − MILP</span><strong>{hasReference ? displayMetric(view.delta.vnd) : 'Chưa lưu đối chứng'}</strong><small>{hasReference ? `VND · ${displayMetric(view.delta.percent)}${view.delta.percent == null ? '' : '%'}` : 'Kế hoạch này chưa có ALL_ROAD'}</small></div>
      <div><span>Kiểm tra ràng buộc · MILP</span><strong className="f7-validation-value">{milp?.validation ?? 'Chưa có kết quả'}</strong><small>Theo kết quả nguồn</small></div>
    </section>
    <p className="cell-secondary">{view.costNote}</p>
    {invalid && <div className="f7-reference-notice" role="status"><strong>{invalid.violations.some(v => /^R7\b/.test(v)) ? 'Không đáp ứng giới hạn phát thải' : 'ALL_ROAD không khả thi'}</strong><p>ALL_ROAD là phương án tham chiếu không khả thi. Đây không phải so sánh hai phương án đều hợp lệ. Chênh lệch chi phí chỉ giữ khi có dữ liệu cùng phạm vi.</p></div>}
    <section className="f7-charts-showcase" aria-label="Biểu đồ so sánh chi phí và phát thải">
      <div className="f7-charts-showcase__head">
        <div>
          <h2 className="f7-charts-showcase__title">Biểu đồ so sánh phương án</h2>
          <p className="f7-charts-showcase__sub">Các phương án trên cùng phạm vi kế hoạch · Di chuột vào trụ để xem chi tiết</p>
        </div>
      </div>
      <div className="f7-charts-two-col">
        {(['cost', 'co2'] as const).map(metric => <SingleMetricColumnChart key={metric} compact variant="neon3d"
          title={metric === 'cost' ? view.costLabel === 'Tổng chi phí TLC' ? 'Tổng chi phí logistics (VND)' : 'Tổng chi phí theo nguồn (VND)' : 'Phát thải vận chuyển (kg CO₂e)'}
          subtitle="Các phương án trên cùng phạm vi kế hoạch." unitLabel={metric === 'cost' ? 'VND' : 'kg CO₂e'}
          items={view.rows.map(row => ({ alt: { key: row.key, label: row.label, shortLabel: row.key === 'all_road' ? 'ALL_ROAD' : row.key === 'milp' ? 'MILP' : 'Luật kinh nghiệm', accentColor: row.key === 'milp' ? 'var(--alternative-milp)' : row.key === 'all_road' ? 'var(--alternative-reference)' : 'var(--alternative-heuristic)', availability: 'available', availabilityReason: row.referenceInvalid ? 'Phương án tham chiếu không khả thi' : null },
            numericValue: row[metric] != null && row[metric]!.trim() !== '' && Number.isFinite(Number(row[metric])) ? Number(row[metric]) : null,
            displayValue: displayMetric(row[metric]), subValue: row.referenceInvalid ? 'Tham chiếu không khả thi' : '', referenceInvalid: row.referenceInvalid }))} />)}
      </div>
    </section>
    {view.heuristicNote && <p className="cell-secondary">Luật kinh nghiệm: {view.heuristicNote}</p>}
    <SectionCard className="f7-split-card" title="Cơ cấu vận tải" description="Đường bộ trực tiếp (ROAD) và đa phương thức (MULTIMODAL)." headerRight={<div className="f7-denom-tabs" role="group" aria-label="Đơn vị cơ cấu vận tải">{(['shipments', 'containers', 'teu'] as const).map(u => <button type="button" className={`f7-denom-tab${u === unit ? ' f7-denom-tab--active' : ''}`} key={u} aria-pressed={u === unit} onClick={() => setUnit(u)}>{labels[u]}</button>)}</div>}>
      <div className="f7-stacked-list">{view.rows.map(row => {
        const { road, multimodal } = row.splits[unit]
        const ready = road != null && multimodal != null
        const total = ready ? road + multimodal : null
        return <div className="f7-stacked-row" key={row.key}>
          <div className="f7-stacked-row__meta"><strong>{row.label}</strong><span className="f7-split-numbers">{ready ? `MULTIMODAL: ${displayMetric(multimodal)} · ROAD: ${displayMetric(road)} ${unitLabel}` : `Chưa có dữ liệu theo ${unitLabel}`}</span></div>
          {ready && <ModalSplitTrack variant="neon3d" roadPct={total ? road / total * 100 : 0} bargePct={total ? multimodal / total * 100 : 0} roadValue={road} multimodalValue={multimodal} unitLabel={unitLabel} />}
        </div>
      })}</div>
      <div className="f7-split-legend">
        <span><i className="f7-split-dot f7-split-dot--barge" /> MULTIMODAL (qua ICD và sà lan)</span>
        <span><i className="f7-split-dot f7-split-dot--road" /> ROAD (đường bộ trực tiếp)</span>
      </div>
    </SectionCard>
    <SectionCard title="Bảng đối chiếu">
      <div className="table-wrap"><table className="data-table"><thead><tr><th>Chỉ tiêu</th>{view.rows.map(r => <th key={r.key}>{r.label}</th>)}</tr></thead><tbody>
        {([
          [view.costLabel + ' (VND)', (r: ComparisonRow) => displayMetric(r.cost)],
          ['CO₂e vận chuyển (kg)', (r: ComparisonRow) => displayMetric(r.co2)],
          ['Số chuyến định kỳ', (r: ComparisonRow) => displayMetric(r.scheduled)],
          ['Số chuyến charter (thuê nguyên)', (r: ComparisonRow) => displayMetric(r.charter)],
          ['Ràng buộc', (r: ComparisonRow) => r.constraints],
          ['Kết quả kiểm tra', (r: ComparisonRow) => r.validation],
        ] as const).map(([label, value]) => <tr key={label}><th scope="row">{label}</th>{view.rows.map(r => <td key={r.key}>{value(r)}{label === 'Ràng buộc' && r.validationNotes?.map(note => <p className="cell-secondary" key={note}>{note}</p>)}</td>)}</tr>)}
      </tbody></table></div>
    </SectionCard>
    <details className="f6-details-accordion f7-technical"><summary>Chi tiết mở rộng · Phí, nguồn, giả định và truy vết</summary><div className="f6-details-accordion__body">
      <p>Mã kế hoạch: {view.planId} · Kịch bản: {view.scenario}</p>
      {view.rows.map(r => <p key={r.key}>{r.label} · Mã lỗi kiểm tra gốc: {r.violations.join('; ') || (r.hasValidationEvidence === false ? 'Chưa đủ dữ liệu xác nhận kiểm định.' : r.hasValidationEvidence ? 'Validator trả danh sách vi phạm rỗng trong phạm vi đang áp dụng.' : 'Không có mã lỗi được cung cấp')}</p>)}
      {children}
    </div></details>
  </div>
}
