import type { TlcReply } from '../../api/researchTotalCost'
import { formatVndString } from '../../utils/formatters'

type F4CorridorPreviewProps = {
  lotsCount: number
  containersCount: number
  teuTotal: number
  originLabel: string
  tripCode: string | null
  fullCharter: boolean
  pending: boolean
  reply: TlcReply | null
}

function formatMoneyCompact(v: string | null | undefined): string {
  if (v === null || v === undefined) return 'Chưa có dữ liệu'
  const clean = v.trim()
  if (!clean) return 'Chưa có dữ liệu'
  return `${clean.startsWith('-') ? '−' : ''}${formatVndString(clean.replace(/^-/, ''))}`
}

export function F4CorridorPreview({
  lotsCount,
  containersCount,
  teuTotal,
  originLabel,
  tripCode,
  fullCharter,
  pending,
  reply,
}: F4CorridorPreviewProps) {
  const rec = reply?.assessment.recommendation ?? null
  const roadActive = rec === 'ROAD'
  const multiActive = rec === 'MULTIMODAL'
  const hasWinner = roadActive || multiActive

  return (
    <div
      className={`f4-corridor-stage${pending ? ' f4-corridor-stage--busy' : ''}`}
      aria-label="Sơ đồ trực quan hai phương án hành lang vận tải"
    >
      <div className="f4-corridor-stage__head">
        <div>
          <span className="f4-corridor-stage__eyebrow">Trực quan hành lang vận tải</span>
          <h3 className="f4-corridor-stage__title">
            {originLabel || 'Chưa chọn KCN'} → Cảng TC-HICT
          </h3>
        </div>
        <div className="f4-corridor-stage__metrics">
          <span>{lotsCount} lô</span>
          <span>{containersCount} cont</span>
          <strong>{teuTotal} TEU</strong>
        </div>
      </div>

      {pending && (
        <div className="f4-solving-bar" role="status" aria-live="polite">
          <div className="f4-solving-bar__track">
            <div className="f4-solving-bar__sweep" />
          </div>
          <span>Đang đối chiếu chi phí, rủi ro và ngưỡng hòa vốn từ Backend…</span>
        </div>
      )}

      <div className="f4-corridor-lanes">
        {/* Lane 1: Direct Road */}
        <div
          className={`f4-corridor-lane f4-corridor-lane--road${
            roadActive ? ' f4-corridor-lane--winner' : hasWinner ? ' f4-corridor-lane--dimmed' : ''
          }`}
        >
          <div className="f4-corridor-lane__head">
            <span className="f4-corridor-lane__mode">Phương án 1 · Xe tải trực tiếp</span>
            {roadActive && <span className="f4-corridor-pill f4-corridor-pill--road">Chi phí thấp hơn</span>}
          </div>
          <div className="f4-corridor-track">
            <span className="f4-corridor-node">{originLabel || 'KCN'}</span>
            <span className="f4-corridor-line f4-corridor-line--road">
              <svg width="34" height="20" viewBox="0 0 64 42" fill="none" aria-hidden="true">
                <rect x="6" y="10" width="36" height="19" rx="2" fill="var(--road-color)" />
                <rect x="8" y="12" width="32" height="11" rx="1" fill="#38bdf8" />
                <rect x="44" y="11" width="12" height="17" rx="3" fill="var(--border-subtle)" stroke="var(--text-secondary)" strokeWidth="1.2" />
                <rect x="52" y="13" width="3" height="13" rx="1" fill="#0f172a" />
                <circle cx="15" cy="32" r="3" fill="#0f172a" />
                <circle cx="33" cy="32" r="3" fill="#0f172a" />
                <circle cx="49" cy="32" r="3" fill="#0f172a" />
              </svg>
            </span>
            <span className="f4-corridor-node">TC-HICT</span>
          </div>
          <div className="f4-corridor-lane__foot">
            <span>Đường bộ trực tiếp KCN → Cảng</span>
            <strong>{reply ? formatMoneyCompact(reply.assessment.roadCostVnd) : 'Chờ tính toán'}</strong>
          </div>
        </div>

        {/* Lane 2: Multimodal */}
        <div
          className={`f4-corridor-lane f4-corridor-lane--barge${
            multiActive ? ' f4-corridor-lane--winner' : hasWinner ? ' f4-corridor-lane--dimmed' : ''
          }`}
        >
          <div className="f4-corridor-lane__head">
            <span className="f4-corridor-lane__mode">
              Phương án 2 · Đa phương thức{tripCode ? ` (${tripCode})` : ''}
            </span>
            {multiActive && <span className="f4-corridor-pill f4-corridor-pill--barge">Chi phí thấp hơn</span>}
          </div>
          <div className="f4-corridor-track">
            <span className="f4-corridor-node">{originLabel || 'KCN'}</span>
            <span className="f4-corridor-line f4-corridor-line--feeder" />
            <span className="f4-corridor-node f4-corridor-node--icd">ICD Quế Võ</span>
            <span className="f4-corridor-line f4-corridor-line--barge">
              <svg width="38" height="20" viewBox="0 0 64 42" fill="none" aria-hidden="true">
                <path d="M8 10 L48 10 L60 21 L48 32 L8 32 Z" fill="var(--barge-ink)" stroke="var(--barge-color)" strokeWidth="1.3" />
                <rect x="11" y="14.5" width="7" height="13" rx="1.5" fill="var(--bg-subtle)" />
                <rect x="20" y="13.5" width="12" height="7" rx="1" fill="var(--barge-color)" />
                <rect x="20" y="21.5" width="12" height="7" rx="1" fill="var(--road-color)" />
                <rect x="34" y="13.5" width="12" height="7" rx="1" fill="#0d9488" />
                <rect x="34" y="21.5" width="12" height="7" rx="1" fill="var(--text-secondary)" />
              </svg>
            </span>
            <span className="f4-corridor-node f4-corridor-node--port">TC-HICT</span>
          </div>
          <div className="f4-corridor-lane__foot">
            <span>
              {tripCode
                ? `${fullCharter ? 'Thuê nguyên chuyến' : 'Mua chỗ định kỳ'} · qua ICD`
                : 'Chưa chọn chuyến sà lan'}
            </span>
            <strong>{reply ? formatMoneyCompact(reply.assessment.multimodalCostVnd) : 'Chờ tính toán'}</strong>
          </div>
        </div>
      </div>
    </div>
  )
}
