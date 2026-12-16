import type { TlcReply } from '../../api/researchTotalCost'
import { formatVndString } from '../../utils/formatters'
import { SectionCard } from '../ui/SectionCard'

const money = (v: string | number | null) => v === null ? 'Chưa xác định' : `${String(v).startsWith('-') ? '−' : ''}${formatVndString(String(v).replace(/^-/, ''))}`
const modeNames: Record<string, string> = { ROAD: 'Xe tải', MULTIMODAL: 'Xe tải + sà lan', COMMON: 'Chung: cộng một lần vào mỗi phương án' }
const sensitivityNames: Record<string, string> = {
  FX_LOW: 'FX giả định 24.000 VND/USD', FX_HIGH: 'FX giả định 28.000 VND/USD',
  BUNDLED_LIFTS: 'Giả thuyết slot đã gồm xếp ICD/dỡ HICT', TOLLS_SEPARATE: 'Cầu đường tính riêng: stress +500.000 VND/container',
  ROAD_TERMINAL_BUNDLED: 'Giả thuyết TTL đã gồm nhận xe HICT + phụ phí nhiên liệu',
  STORAGE_DOUBLE: 'Hai đơn vị lưu ICD + hai ngày tính phí HICT',
  CHARTER_LOW: 'Charter: proxy 48 slot 20ft', CHARTER_HIGH: 'Charter: proxy 72 slot 20ft',
  CAPACITY_STEP: 'Nhu cầu giả định vượt một chuyến: kiểm tra bậc phí; chưa có lịch đặt thêm',
}
function threshold(a: TlcReply['assessment'], teu?: number | null) {
  if (a.thresholdUnit === 'HETEROGENEOUS_RISK_NO_SCALAR') return 'Rủi ro khác nhau giữa các lô; chưa xác định được một ngưỡng hòa vốn chung chính xác.'
  if (a.status === 'INSUFFICIENT_DATA') return 'Chưa đủ dữ liệu'
  if (a.thresholdUnit === 'MIXED_NO_SCALAR') return 'Tập lô trộn container 20ft và 40ft; chưa có một ngưỡng hòa vốn chung.'
  if (a.breakevenMinContainers === null) return 'Không có ngưỡng có lợi trong mô hình này'
  return `${a.breakevenMinContainers} container ${a.thresholdUnit === 'CONTAINER_40FT' ? '40ft' : '20ft'}${teu === null || teu === undefined ? '' : ` / ${teu} TEU`}`
}
function parseVnd(v: string | null): bigint | null {
  if (v === null || !/^-?\d+$/.test(v.trim())) return null
  return BigInt(v.trim())
}
function barWidths(road: bigint | null, multi: bigint | null): { roadPct: number; multiPct: number } | null {
  if (road === null || multi === null || road < 0n || multi < 0n) return null
  const max = road > multi ? road : multi
  if (max === 0n) return { roadPct: 100, multiPct: 100 }
  return {
    roadPct: Math.max(8, Number((road * 1000n) / max) / 10),
    multiPct: Math.max(8, Number((multi * 1000n) / max) / 10),
  }
}
export function TotalCostResult({ reply, hideSensitivity = false }: { reply: TlcReply; hideSensitivity?: boolean }) {
  const a = reply.assessment
  const roadNum = parseVnd(a.roadCostVnd)
  const multiNum = parseVnd(a.multimodalCostVnd)
  const deltaNum = parseVnd(a.deltaVnd)
  const bars = barWidths(roadNum, multiNum)
  const deltaTone = deltaNum === null || deltaNum === 0n ? 'neutral' : deltaNum > 0n ? 'save' : 'cost'
  const deltaHint =
    deltaNum === null ? 'Chưa có chênh lệch'
    : deltaNum > 0n ? 'Đa phương thức thấp hơn xe tải'
    : deltaNum < 0n ? 'Đa phương thức cao hơn xe tải'
    : 'Hai phương án bằng chi phí'
  return <div className="page-stack">
    <SectionCard title="Kết quả cho tập lô đã chọn" description="Chi phí theo giả định nghiên cứu; chưa phải báo giá vận hành.">
      <p>{reply.cohort.origin} · {reply.cohort.lotCount} lô · {reply.cohort.containers20ft}×20ft + {reply.cohort.containers40ft}×40ft · {reply.cohort.totalTeu} TEU<small className="f4-raw-code">{reply.scenarioId}</small></p>
      <p>{reply.serviceType === 'FULL_CHARTER_COHORT' ? 'Thuê chuyến ở cấp toàn tập lô; không phân bổ xuống từng lô, không cộng giá slot.' : 'Mua chỗ định kỳ; không cộng phí thuê nguyên chuyến.'}</p>
      {a.status === 'INSUFFICIENT_DATA' || a.missingInputs.length > 0 ? <p role="alert">Thiếu dữ liệu bắt buộc: {a.missingInputs.join(', ')}. Không có kết luận.</p> : <p role="status"><strong>Theo mô phỏng này: </strong>{a.recommendation === 'MULTIMODAL' ? 'Đa phương thức có chi phí thấp hơn.' : a.recommendation === 'INDIFFERENT' ? 'Hai phương án bằng chi phí.' : a.recommendation === 'ROAD' ? `Phương án sà lan không tiết kiệm chi phí: xe tải thấp hơn${deltaNum !== null && deltaNum < 0n ? ` ${money(String(-deltaNum))}` : ''}.` : 'Backend chưa đưa ra phương án có chi phí thấp hơn.'} Kết luận phụ thuộc các giả định phía dưới.</p>}
      <div className="f4-cost-overview" aria-label="Kết quả so sánh chi phí">
        <div className={`f4-cost-card${a.recommendation === 'ROAD' ? ' f4-cost-card--best' : ''}`}>
          <div className="f4-cost-card__head">
            <span>Tổng chi phí đi xe tải</span>
            {a.recommendation === 'ROAD' && <em className="f4-cost-badge f4-cost-badge--best">Thấp hơn</em>}
          </div>
          <strong>{money(a.roadCostVnd)}</strong>
          <small>Phương án đường bộ trực tiếp</small>
        </div>
        <div className={`f4-cost-card${a.recommendation === 'MULTIMODAL' ? ' f4-cost-card--best' : ''}`}>
          <div className="f4-cost-card__head">
            <span>Tổng chi phí đa phương thức</span>
            {a.recommendation === 'MULTIMODAL' && <em className="f4-cost-badge f4-cost-badge--best">Thấp hơn</em>}
          </div>
          <strong>{money(a.multimodalCostVnd)}</strong>
          <small>{reply.serviceType === 'FULL_CHARTER_COHORT' ? 'Xe tải ngắn + thuê chuyến sà lan' : 'Xe tải ngắn + mua slot sà lan'}</small>
        </div>
        <div className={`f4-cost-card f4-cost-card--delta f4-cost-card--${deltaTone}`}>
          <div className="f4-cost-card__head">
            <span>Chênh lệch · xe tải − đa phương thức</span>
            {a.savingsPercent !== null && <em className={`f4-cost-badge f4-cost-badge--${deltaTone}`}>{deltaNum !== null && deltaNum > 0n ? 'Tiết kiệm ' : ''}{a.savingsPercent}%</em>}
          </div>
          <strong>{deltaNum !== null && deltaNum > 0n ? `+${money(a.deltaVnd)}` : money(a.deltaVnd)}</strong>
          <small>{deltaHint}{a.savingsPercent === null ? ' · Chưa có tỷ lệ chênh lệch' : ` · ${a.savingsPercent}% theo kết quả Backend`}</small>
        </div>
      </div>
      {bars && <div className="f4-cost-bars" aria-label="Biểu đồ tỷ lệ chi phí hai phương án">
        <div className="f4-cost-bar-row">
          <span className="f4-cost-bar-label">Xe tải</span>
          <div className="f4-cost-bar-track"><div className={`f4-cost-bar-fill${a.recommendation === 'ROAD' ? ' f4-cost-bar-fill--best' : ' f4-cost-bar-fill--road'}`} style={{ width: `${bars.roadPct}%` }} /></div>
          <span className="f4-cost-bar-value">{money(a.roadCostVnd)}</span>
        </div>
        <div className="f4-cost-bar-row">
          <span className="f4-cost-bar-label">Đa phương thức</span>
          <div className="f4-cost-bar-track"><div className={`f4-cost-bar-fill${a.recommendation === 'MULTIMODAL' ? ' f4-cost-bar-fill--best' : ' f4-cost-bar-fill--multi'}`} style={{ width: `${bars.multiPct}%` }} /></div>
          <span className="f4-cost-bar-value">{money(a.multimodalCostVnd)}</span>
        </div>
      </div>}
      <div className="f4-threshold"><strong>Điều kiện hòa vốn</strong><p>{threshold(a, reply.breakevenMinTeu)}</p></div>
      {reply.serviceType === 'FULL_CHARTER_COHORT' && <p>Phí cố định: <strong>{money(reply.fixedTripCostVnd)}</strong> mỗi chuyến · {reply.result.barge_trips ?? 'Chưa xác định'} chuyến theo mô hình. Phí tính cho toàn bộ tập lô, không chia xuống từng lô.</p>}
      {a.thresholdWithinSelectedTrip === false && <p role="alert">Ngưỡng vượt sức chứa chuyến đã chọn. Không coi đây là lượng đặt được trên chuyến này.</p>}
    </SectionCard>
    <details className="f4-disclosure"><summary>Nguồn và chi tiết tính toán</summary><div className="f4-disclosure-body">
      <p><strong>Phạm vi:</strong> container khô đã đóng tại cổng KCN → nhận bãi TC-HICT và lưu bãi theo giả định; chưa gồm dịch vụ sau điểm này.</p>
      <ul>{a.notes.map((v) => <li key={v}>{v}</li>)}</ul>
      <p>Chi phí rủi ro kỳ vọng đa phương thức: {money(reply.risk.costVnd)} · Phí cố định mỗi chuyến: {money(reply.fixedTripCostVnd)} · Số chuyến: {reply.result.barge_trips ?? 'Chưa có'}</p>
      <p>Ngưỡng liên tục một chuyến tham chiếu: {a.breakevenContinuous?.ratio ?? 'Không khả dụng'}. Ngưỡng do lõi F4 f4.1 trả về, không được tính gần đúng tại giao diện.</p>
    <SectionCard title="Chi tiết từng khoản phí" description="SOURCE_BASED là giá tham chiếu có nguồn, không đồng nghĩa đã xác nhận áp dụng cho lô. Các khoản bao gồm/không phát sinh đều là giả định công khai.">
      <div className="table-wrap"><table className="data-table"><thead><tr><th>Phương án / khoản phí</th><th>Đơn giá và đơn vị</th><th>Số lượng</th><th>Thành tiền</th><th>Trạng thái / phạm vi bao gồm / nguồn</th></tr></thead><tbody>
        {reply.ledger.map((line) => <tr key={line.id}>
          <td>{modeNames[line.mode]}<br /><strong>{line.name}</strong>{line.containerFt && ` · ${line.containerFt}ft`}</td>
          <td>{money(line.unitAmountVnd)}<br />{line.unit}</td><td>{line.quantity ?? 'Chưa xác định'}</td>
          <td>{line.contributionVnd === null ? (line.includedIn ? 'Nằm trong khoản khác theo giả định' : line.inclusion === 'NOT_APPLICABLE_ASSUMPTION' ? 'Không phát sinh theo giả định; không coi giá thiếu là 0' : 'Thiếu giá trị áp dụng, chưa tính được') : money(line.contributionVnd)}</td>
          <td>{line.status}<br />{line.includedIn && `Giả định nằm trong ${line.includedIn}`}<br />{line.conditions}
            <details><summary>Nguồn và giả định của khoản này</summary>
              {[...line.sourceIds, ...line.assumptionIds].map((id) => {
                const source = reply.sources[id]
                return <p key={id} style={{ overflowWrap: 'anywhere' }}><strong>{id}</strong><br />{source?.quote ?? 'Thiếu nguồn'}<br />
                  {source?.source_url?.startsWith('https://') ? <a href={source.source_url} target="_blank" rel="noreferrer">Nguồn công bố</a> : source?.source_url}<br />{source?.effective_at && `Ngày tham chiếu: ${source.effective_at}`}<br />{source?.evidence_file}</p>
              })}
            </details>
          </td>
        </tr>)}
      </tbody></table></div>
    </SectionCard>
    <SectionCard title="Giả định, khoản còn thiếu và giới hạn">
      {reply.riskPolicyOverride && <p><strong>F4–F5–F7 thử nghiệm:</strong> {reply.riskPolicyOverride}</p>}
      <p>Giả định chính: cước TTL bao gồm cầu đường; các sự kiện nâng hạ nhận hàng được tính riêng; giá lịch sử giữ cho năm mô phỏng; một đơn vị lưu ICD và một ngày lưu HICT tính phí. Không khẳng định đây là điều kiện thanh toán thực tế.</p>
      <ul>{reply.limitations.map((v) => <li key={v}>{v}</li>)}</ul>
      <details><summary>Danh sách giả định và dữ liệu nguồn còn thiếu</summary>
        <ul>{reply.assumptions.map((v) => <li key={v.id}><strong>{v.id} — {v.status}:</strong> {String(v.value)}. {v.reason}</li>)}</ul>
        <ul>{reply.sourceGaps.map((v) => <li key={v}>{v}</li>)}</ul>
      </details>
      <details><summary>Phiên bản và dấu vết tính toán</summary>
        <p style={{ overflowWrap: 'anywhere' }}>{reply.provenance.packageId} / {reply.provenance.datasetVersion}<br />Overlay: {reply.provenance.overlayPackageId}<br />Input SHA-256: {reply.provenance.inputHash}<br />Overlay manifest: {reply.provenance.overlayManifestSha256}</p>
      </details>
    </SectionCard>
      <details><summary>Phản hồi tính toán gốc và thông tin kiểm chứng</summary><pre>{JSON.stringify(reply, null, 2)}</pre></details>
    </div></details>
    {!hideSensitivity && <details className="f4-disclosure"><summary>Tùy chọn nâng cao · Phân tích độ nhạy</summary><TotalCostSensitivity reply={reply} /></details>}
  </div>
}


export function TotalCostSensitivity({ reply }: { reply: TlcReply }) {
  return (
    <SectionCard title="Độ nhạy của các khoản chưa chắc chắn" description="Các phép tính mới từ lõi F4 với từng giả thuyết thay đổi; không phải biên giá thị trường hoặc khoảng tin cậy thống kê.">
      <div className="table-wrap"><table className="data-table"><thead><tr><th>Giả thuyết</th><th>TEU / số chuyến</th><th>Xe tải</th><th>Đa phương thức</th><th>Chênh lệch</th><th>Hòa vốn</th></tr></thead><tbody>
        {reply.sensitivity.map((s) => <tr key={s.variant}><td>{sensitivityNames[s.variant] ?? s.variant}</td><td>{s.result.total_teu} TEU / {s.result.barge_trips ?? '—'} chuyến</td><td>{money(s.assessment.roadCostVnd)}</td><td>{money(s.assessment.multimodalCostVnd)}</td><td>{money(s.assessment.deltaVnd)}</td><td>{threshold(s.assessment)}</td></tr>)}
      </tbody></table></div>
    </SectionCard>
  )
}
