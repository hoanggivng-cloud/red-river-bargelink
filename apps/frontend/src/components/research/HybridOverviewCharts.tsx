import { useState } from 'react'
import { HYBRID_MODES, type HybridMode, type HybridResearchPreview } from '../../data/hybridResearchPreview'
import { HYBRID_MODE_META, HYBRID_SEASON_LABELS, HYBRID_TIER_LABELS } from '../../utils/hybridResearch'
import {
  buildHybridAllocationGroups,
  buildHybridDesignMatrix,
  buildHybridResearchFlow,
  describeRejectionReason,
  hybridReplicate,
} from '../../utils/hybridOverview'
import { SectionCard } from '../ui/SectionCard'
import './hybridOverview.css'

/**
 * Overview charts for the Hybrid research page (read-only, pinned preview).
 * Frontend area owned by TV6: added for review before official integration.
 */

type OpenScenario = (scenarioId: string) => void

const nf = new Intl.NumberFormat('vi-VN')
const SEASON_SHORT = { dry: 'Mùa khô', wet: 'Mùa lũ' } as const

export function HybridDesignMatrix({
  preview,
  selectedId,
  onOpen,
}: {
  preview: HybridResearchPreview
  selectedId: string | null
  onOpen: OpenScenario
}) {
  const rows = buildHybridDesignMatrix(preview)
  return (
    <SectionCard
      title="Ma trận 30 kịch bản"
      description="3 mức nhu cầu × 2 mùa × 5 lần lặp. Bấm một ô để mở chi tiết kịch bản."
      className="hybrid-overview-card"
    >
      <div className="hybrid-legend" aria-hidden="true">
        <span><i className="hybrid-legend__swatch hybrid-legend__swatch--admitted" />ADMITTED · được nhận và giải</span>
        <span><i className="hybrid-legend__swatch hybrid-legend__swatch--rejected" />REJECTED · bị loại ở admission</span>
      </div>
      <div className="hybrid-matrix" role="group" aria-label="Ma trận kịch bản theo mức nhu cầu và mùa">
        <div className="hybrid-matrix__corner" aria-hidden="true" />
        {(['dry', 'wet'] as const).map((season) => (
          <div key={season} className={`hybrid-matrix__season hybrid-matrix__season--${season}`} aria-hidden="true">
            {SEASON_SHORT[season]}
          </div>
        ))}
        {rows.map((row) => (
          <div key={row.tier} className="hybrid-matrix__row">
            <div className="hybrid-matrix__tier">{HYBRID_TIER_LABELS[row.tier]}</div>
            {row.seasons.map(({ season, cells }) => (
              <div key={season} className="hybrid-matrix__cells">
                <span className="hybrid-matrix__season-inline">{SEASON_SHORT[season]}</span>
                {cells.map((scenario, index) =>
                  scenario ? (
                    <button
                      key={scenario.scenarioId}
                      type="button"
                      data-scenario={scenario.scenarioId}
                      className={`hybrid-cell hybrid-cell--${scenario.admission.status.toLowerCase()}${
                        scenario.scenarioId === selectedId ? ' hybrid-cell--selected' : ''
                      }`}
                      aria-pressed={scenario.scenarioId === selectedId}
                      aria-label={`${scenario.scenarioId}: ${scenario.teu} TEU, ${scenario.admission.status}${
                        scenario.admission.status === 'REJECTED'
                          ? `, lý do: ${describeRejectionReason(scenario.admission.reason)}`
                          : ''
                      }. Mở chi tiết.`}
                      onClick={() => onOpen(scenario.scenarioId)}
                    >
                      <span className="hybrid-cell__rep">R{hybridReplicate(scenario)}</span>
                      <span className="hybrid-cell__teu">{nf.format(scenario.teu)} TEU</span>
                      <span className="hybrid-cell__status">{scenario.admission.status}</span>
                      <span className="hybrid-cell__status-short" aria-hidden="true">
                        {scenario.admission.status === 'ADMITTED' ? 'Nhận' : 'Loại'}
                      </span>
                      <span className="hybrid-tip" role="presentation">
                        <strong>{scenario.scenarioId}</strong>
                        <span>
                          {HYBRID_TIER_LABELS[scenario.demandTier]} · {HYBRID_SEASON_LABELS[scenario.season]}
                        </span>
                        <span>
                          {scenario.shipmentCount} lô · {scenario.containerCount} container · {scenario.teu} TEU
                        </span>
                        {scenario.admission.status === 'REJECTED' ? (
                          <span>
                            Lý do loại: {describeRejectionReason(scenario.admission.reason)} (
                            <code>{scenario.admission.reason}</code>)
                          </span>
                        ) : (
                          <span>Được nhận · có evidence cho 3 mode</span>
                        )}
                      </span>
                    </button>
                  ) : (
                    <span key={`missing-${index}`} className="hybrid-cell hybrid-cell--missing">
                      <span className="hybrid-cell__rep">R{index + 1}</span>
                      <span className="hybrid-cell__status">Thiếu dữ liệu</span>
                    </span>
                  ),
                )}
              </div>
            ))}
          </div>
        ))}
      </div>
      <p className="hybrid-note">
        <strong>REJECTED</strong> là kết quả của bước admission theo chính sách TV1 đang áp dụng: kịch bản bị loại{' '}
        <em>trước</em> khi chạy MILP, nên không có lời giải. Đây không phải trường hợp MILP đã giải rồi kết luận vô nghiệm.
      </p>
    </SectionCard>
  )
}

export function HybridAllocationChart({
  preview,
  onOpen,
}: {
  preview: HybridResearchPreview
  onOpen: OpenScenario
}) {
  const [mode, setMode] = useState<HybridMode>('cheapest')
  const groups = buildHybridAllocationGroups(preview, mode)
  const maxLots = Math.max(1, ...groups.flatMap((g) => g.bars.map((b) => (b.status === 'OK' ? b.totalLots : 0))))
  return (
    <SectionCard
      title="Phân bổ lô: xe tải và sà lan"
      description="Số lô (không phải container hay TEU) theo evidence đã ghim của từng kịch bản ADMITTED. Bấm thanh để mở chi tiết."
      className="hybrid-overview-card"
      headerRight={
        <div className="segmented" role="group" aria-label="Mode hiển thị">
          {HYBRID_MODES.map((m) => (
            <button
              key={m}
              type="button"
              aria-pressed={mode === m}
              className={mode === m ? 'segmented__btn segmented__btn--active' : 'segmented__btn'}
              onClick={() => setMode(m)}
            >
              {HYBRID_MODE_META[m].label}
            </button>
          ))}
        </div>
      }
    >
      <div className="hybrid-legend" aria-hidden="true">
        <span><i className="hybrid-legend__swatch hybrid-legend__swatch--road" />ROAD · lô đi xe tải</span>
        <span><i className="hybrid-legend__swatch hybrid-legend__swatch--multimodal" />MULTIMODAL · lô kết hợp sà lan</span>
      </div>
      <div className="hybrid-alloc">
        {groups.map((group) => (
          <div key={`${group.tier}-${group.season}`} className="hybrid-alloc__group">
            <h3 className="hybrid-alloc__heading">
              {HYBRID_TIER_LABELS[group.tier]} · {SEASON_SHORT[group.season]}
            </h3>
            {group.bars.length === 0 && (
              <p className="hybrid-alloc__empty">
                Không có kịch bản ADMITTED: {group.rejected}/{group.rejected} bị loại ở admission, không có phân bổ.
              </p>
            )}
            {group.bars.length > 0 &&
              [
                ...group.bars.map((bar) => ({ rep: hybridReplicate(bar.scenario), bar, rejected: null })),
                ...group.rejectedScenarios.map((scenario) => ({ rep: hybridReplicate(scenario), bar: null, rejected: scenario })),
              ]
                .sort((a, b) => a.rep - b.rep)
                .map(({ bar, rejected }) =>
                  rejected ? (
                    <div key={rejected.scenarioId} className="hybrid-alloc__row hybrid-alloc__row--rejected" data-rejected={rejected.scenarioId}>
                      <span className="hybrid-alloc__label">R{hybridReplicate(rejected)}</span>
                      <span className="hybrid-alloc__rejected">REJECTED ở admission · không có phân bổ</span>
                    </div>
                  ) : bar && bar.status === 'OK' ? (
                    <button
                      key={bar.scenario.scenarioId}
                      type="button"
                      className="hybrid-alloc__row"
                      data-scenario={bar.scenario.scenarioId}
                      aria-label={`${bar.scenario.scenarioId}: ${bar.roadLots} lô ROAD, ${bar.multimodalLots} lô MULTIMODAL, tổng ${bar.totalLots} lô. Mở chi tiết.`}
                      onClick={() => onOpen(bar.scenario.scenarioId)}
                    >
                      <span className="hybrid-alloc__label">R{hybridReplicate(bar.scenario)}</span>
                      <span className="hybrid-alloc__track" aria-hidden="true">
                        <span className="hybrid-alloc__seg hybrid-alloc__seg--road" style={{ width: `${(bar.roadLots / maxLots) * 100}%` }} />
                        <span
                          className="hybrid-alloc__seg hybrid-alloc__seg--multimodal"
                          style={{ width: `${(bar.multimodalLots / maxLots) * 100}%` }}
                        />
                      </span>
                      <span className="hybrid-alloc__value">
                        {bar.roadLots} + {bar.multimodalLots} = <strong>{bar.totalLots} lô</strong>
                      </span>
                      <span className="hybrid-tip" role="presentation">
                        <strong>{bar.scenario.scenarioId}</strong>
                        <span>{HYBRID_MODE_META[mode].label}</span>
                        <span>ROAD: {bar.roadLots} lô · MULTIMODAL: {bar.multimodalLots} lô</span>
                        <span>
                          Toàn kịch bản: {bar.scenario.containerCount} container · {bar.scenario.teu} TEU (evidence không
                          tách theo phương án)
                        </span>
                      </span>
                    </button>
                  ) : bar ? (
                    <div key={bar.scenario.scenarioId} className="hybrid-alloc__row hybrid-alloc__row--missing" data-scenario={bar.scenario.scenarioId}>
                      <span className="hybrid-alloc__label">R{hybridReplicate(bar.scenario)}</span>
                      <span className="hybrid-alloc__missing">Thiếu dữ liệu phân bổ: {bar.reason}</span>
                    </div>
                  ) : null,
                )}
          </div>
        ))}
      </div>
    </SectionCard>
  )
}

export function HybridResearchFlowDiagram({ preview }: { preview: HybridResearchPreview }) {
  const flow = buildHybridResearchFlow(preview)
  const validatorOk = flow.violationsTotal === 0 && flow.modeRunsWithEvidence === flow.modeRunsExpected
  return (
    <SectionCard
      title="Luồng xử lý và xác minh nghiên cứu"
      description="Kết quả nghiên cứu offline đã lưu, không phải trạng thái solver đang chạy trực tiếp."
      className="hybrid-overview-card"
    >
      <ol className="hybrid-flow" aria-label="Các bước xử lý nghiên cứu Hybrid">
        <li className="hybrid-flow__step">
          <span className="hybrid-flow__name">Hybrid Dataset</span>
          <strong className="hybrid-flow__count">{flow.total}</strong>
          <span className="hybrid-flow__desc">kịch bản đầu vào</span>
        </li>
        <li className="hybrid-flow__step hybrid-flow__step--gate">
          <span className="hybrid-flow__name">Kiểm tra admission</span>
          <strong className="hybrid-flow__count">{flow.admitted}</strong>
          <span className="hybrid-flow__desc">ADMITTED đi tiếp</span>
          <div className="hybrid-flow__branch" role="note">
            <span>
              <strong>{flow.rejected} REJECTED</strong> · dừng tại đây, không giải MILP
            </span>
            {flow.rejectionReasons.map((r) => (
              <span key={r.reason} className="hybrid-flow__reason">
                {r.count} × {describeRejectionReason(r.reason)}
              </span>
            ))}
          </div>
        </li>
        <li className="hybrid-flow__step">
          <span className="hybrid-flow__name">MILP F5</span>
          <strong className="hybrid-flow__count">
            {flow.modeRunsOptimal}/{flow.modeRunsExpected}
          </strong>
          <span className="hybrid-flow__desc">
            lượt giải OPTIMAL ({flow.admitted} kịch bản × 3 mode)
          </span>
        </li>
        <li className="hybrid-flow__step">
          <span className="hybrid-flow__name">Validator R1–R7</span>
          <strong className="hybrid-flow__count">{validatorOk ? '0 vi phạm' : `${flow.violationsTotal} vi phạm`}</strong>
          <span className="hybrid-flow__desc">
            trên {flow.modeRunsWithEvidence}/{flow.modeRunsExpected} lượt có evidence
          </span>
        </li>
        <li className="hybrid-flow__step">
          <span className="hybrid-flow__name">Đối chiếu evidence</span>
          <strong className="hybrid-flow__count hybrid-flow__count--mono">{flow.evidenceTv1Ref}</strong>
          <span className="hybrid-flow__desc">evidence TV1 đã ghim (ref)</span>
        </li>
      </ol>
      <p className="hybrid-note">
        Số liệu đọc từ bản xem trước đã ghim; admission là chính sách hiện hành của bộ evidence này, không thay bằng kết quả
        gross-allocation thử nghiệm chưa phê duyệt.
      </p>
    </SectionCard>
  )
}
