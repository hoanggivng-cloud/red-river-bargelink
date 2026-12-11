import type { HybridScenarioPreview } from '../../data/hybridResearchPreview'
import {
  HYBRID_MODE_META,
  HYBRID_RESEARCH_LABEL,
  HYBRID_RESEARCH_LABEL_VI,
  HYBRID_SCHEDULE_AVAILABILITY,
  HYBRID_SEASON_LABELS,
  HYBRID_TIER_LABELS,
  formatKgCo2e,
  formatSignedKgCo2e,
  formatSignedPercent,
  formatSignedVnd,
  type HybridModeComparison,
} from '../../utils/hybridResearch'
import { formatVndString } from '../../utils/formatters'
import { AlertCircleIcon, InfoIcon } from '../icons/AppIcons'
import { StatusBadge } from '../ui/StatusBadge'

export function HybridResearchBadge() {
  return (
    <StatusBadge tone="info">
      <span lang="en">{HYBRID_RESEARCH_LABEL}</span>
    </StatusBadge>
  )
}

export function HybridResearchDisclaimer() {
  return (
    <div className="f4-warning-box hybrid-disclaimer" role="note">
      <InfoIcon />
      <div>
        <p className="f4-warning-box__title">
          {HYBRID_RESEARCH_LABEL_VI} · <span lang="en">{HYBRID_RESEARCH_LABEL}</span>
        </p>
        <p className="f4-warning-box__desc">
          Số liệu lấy từ lần chạy solver F5 offline (registry <code>hybrid_research</code>) đã đối chiếu với
          bằng chứng TV1 ghim. Trang này không gọi solver qua HTTP, không tạo hay lưu kế hoạch và không đọc dữ liệu
          lô hàng vận hành. Dữ liệu semi-synthetic, chưa sẵn sàng vận hành.
        </p>
      </div>
    </div>
  )
}

export function AdmissionBadge({ scenario }: { scenario: HybridScenarioPreview }) {
  return scenario.admission.status === 'ADMITTED' ? (
    <StatusBadge tone="success">ADMITTED</StatusBadge>
  ) : (
    <StatusBadge tone="danger">REJECTED</StatusBadge>
  )
}

export function HybridScenarioMeta({ scenario }: { scenario: HybridScenarioPreview }) {
  const items: [string, string][] = [
    ['Mức nhu cầu', HYBRID_TIER_LABELS[scenario.demandTier]],
    ['Mùa', HYBRID_SEASON_LABELS[scenario.season]],
    ['Điều kiện DATA-19', scenario.conditionId],
    ['Ánh xạ mùa', scenario.conditionMappingStatus],
    ['Seed', String(scenario.seed)],
    ['Tuần bắt đầu (UTC)', scenario.weekStartUtc],
    ['Số lô', String(scenario.shipmentCount)],
    ['Số container', String(scenario.containerCount)],
    ['TEU', String(scenario.teu)],
    ['Gói dữ liệu', scenario.provenance.packageId],
    ['Trạng thái dữ liệu', scenario.provenance.dataStatus],
    ['Xác minh', scenario.provenance.verificationStatus],
    ['Sẵn sàng vận hành', 'Không (logistics_ready=false)'],
    ['Manifest SHA-256', `${scenario.provenance.manifestSha256.slice(0, 12)}…`],
  ]
  return (
    <dl className="f7-meta-grid hybrid-meta-grid">
      {items.map(([label, value]) => (
        <div className="f7-meta-item" key={label}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  )
}

export function HybridRejectedNotice({ scenario }: { scenario: HybridScenarioPreview }) {
  if (scenario.admission.status !== 'REJECTED') return null
  return (
    <div className="f4-warning-box hybrid-rejected" role="status">
      <AlertCircleIcon />
      <div>
        <p className="f4-warning-box__title">Kịch bản bị TV1 từ chối ở bước admission</p>
        <p className="f4-warning-box__desc">
          Lý do thật: <code>{scenario.admission.reason}</code> ({scenario.admission.classification}). Không mode nào được
          giải nên không có chi phí, phát thải hay phân bổ. Giao diện không thay bằng BASE CONTROL hay kịch bản khác.
        </p>
      </div>
    </div>
  )
}

export function HybridModeTable({ comparison }: { comparison: HybridModeComparison }) {
  return (
    <div className="table-wrap">
      <table className="data-table hybrid-mode-table">
        <thead>
          <tr>
            <th scope="col">Mode</th>
            <th scope="col">Trạng thái solver</th>
            <th scope="col" className="cell-num">Chi phí</th>
            <th scope="col" className="cell-num">CO₂e</th>
            <th scope="col" className="cell-num">Lô ROAD</th>
            <th scope="col" className="cell-num">Lô sà lan</th>
            <th scope="col" className="cell-num">Chuyến mở</th>
            <th scope="col" className="cell-num">Vi phạm</th>
            <th scope="col">So với chi phí thấp nhất</th>
          </tr>
        </thead>
        <tbody>
          {comparison.rows.map((row) => (
            <tr key={row.mode}>
              <th scope="row">
                {row.label}
                <span className="cell-secondary hybrid-mode-definition">{HYBRID_MODE_META[row.mode].definition}</span>
              </th>
              <td><StatusBadge tone="success">{row.evidence.solveStatus}</StatusBadge></td>
              <td className="cell-num">{formatVndString(row.evidence.totalCostVnd)}</td>
              <td className="cell-num">{formatKgCo2e(row.evidence.totalCo2eKg)}</td>
              <td className="cell-num">{row.evidence.roadLots}</td>
              <td className="cell-num">{row.evidence.bargeLots}</td>
              <td className="cell-num">{row.evidence.tripsOpened}</td>
              <td className="cell-num">{row.evidence.violations}</td>
              <td>
                {row.mode === 'cheapest'
                  ? 'Mốc so sánh'
                  : row.identicalToCheapest
                    ? 'Trùng lời giải chi phí thấp nhất'
                    : `${formatSignedVnd(row.costDeltaVnd)} (${formatSignedPercent(row.costDeltaPercent)}) · ${formatSignedKgCo2e(row.co2eDeltaKg)} (${formatSignedPercent(row.co2eDeltaPercent)})`}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/** F6 Gantt gate: trip times are ASSUMED inputs, so no bar is drawn. */
export function HybridScheduleUnavailable() {
  return (
    <div className="hybrid-unavailable" role="status">
      <p className="hybrid-unavailable__title">{HYBRID_SCHEDULE_AVAILABILITY.title}</p>
      <p className="hybrid-note">{HYBRID_SCHEDULE_AVAILABILITY.reason}</p>
      <p className="hybrid-unavailable__subtitle">Hợp đồng dữ liệu lịch trình cần có trước khi vẽ Gantt:</p>
      <ul className="hybrid-unavailable__list">
        {HYBRID_SCHEDULE_AVAILABILITY.requiredContract.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
    </div>
  )
}
