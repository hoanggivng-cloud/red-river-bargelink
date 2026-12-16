import type { ResearchBreakevenResponse } from '../../api/researchPlanning'
import { formatVndString } from '../../utils/formatters'
import { SectionCard } from '../ui/SectionCard'

const money = (v: string | null) => v === null ? 'Chưa đủ dữ liệu' : `${v.startsWith('-') ? '−' : ''}${formatVndString(v.replace(/^-/, ''))}`
const componentNames: Record<string, string> = {
  TTL_LINEHAUL_REFERENCE: 'Cước xe tải tham chiếu', HICT_TRUCK_RECEIPT: 'Phí nhận xe tại HICT',
  HICT_YARD_TRUCK_FUEL: 'Phụ phí nhiên liệu tại HICT', FEEDER_DERIVED: 'Cước xe tải đến ICD (suy ra)',
  ICD_TRUCK_RECEIPT: 'Phí nhận xe tại ICD', MSC_BARGE_SLOT: 'Giá slot sà lan tham chiếu',
  ICD_BARGE_LIFT_QV: 'Phí nâng hạ sà lan tại ICD', HICT_BARGE_LIFT: 'Phí nâng hạ sà lan tại HICT',
}
function missingLabel(v: string): string {
  if (v.includes('CHARTER_ALLOCATION_UNDEFINED')) return 'Chưa xác định cách chia phí thuê nguyên chuyến cho một lô.'
  if (v.includes('R_TOLL')) return 'Phí cao tốc xe tải: chưa rõ tính riêng hay đã bao gồm.'
  if (v.includes('R_INFRA') || v.includes('M_INFRA')) return 'Phí hạ tầng cảng: chưa xác nhận giá trị/phạm vi áp dụng.'
  if (v.includes('M_LIFT')) return 'Phí nâng hạ ICD: chưa rõ tính riêng hay đã bao gồm.'
  if (v.includes('M_DISCHARGE')) return 'Phí dỡ tại cảng: chưa rõ tính riêng hay đã bao gồm.'
  if (v.includes('M_FREIGHT')) return 'Phí thuê chuyến chia cho lô: chưa có cơ sở phân bổ.'
  return v.replace(/^[A-Z_]+: /, '')
}

export function ResearchBreakevenResult({ reply }: { reply: ResearchBreakevenResponse }) {
  const a = reply.assessment
  const incomplete = a.status === 'INSUFFICIENT_DATA'
  const recommendation: Record<string, string> = { ROAD: 'Xe tải', MULTIMODAL: 'Đa phương thức', INDIFFERENT: 'Hai phương án bằng chi phí' }
  return <div className="page-stack">
    <SectionCard title="So sánh chi phí lô hàng và điểm hòa vốn" description="Kết quả từ Backend → lõi TV1 f4.1; không thay đổi phân bổ F5.">
      <p>{reply.scenarioId} · {reply.serviceType === 'FULL_CHARTER' ? 'Thuê nguyên chuyến' : 'Mua chỗ chuyến định kỳ'} · {reply.result.total_teu} TEU · synthetic · Chỉ nghiên cứu</p>
      {incomplete ? <div role="status"><strong>Chưa đủ dữ liệu để kết luận hoặc khuyến nghị.</strong>
        <p>Không coi khoản thiếu bằng 0. Bảng hệ số tham khảo phía dưới chưa phải tổng chi phí đủ phí.</p>
        <ul>{a.missingInputs.map((m) => <li key={m}>{missingLabel(m)}</li>)}</ul>
      </div> : <p role="status">Trạng thái: {a.status}. {a.recommendation && `Theo phạm vi mô hình: ${recommendation[a.recommendation] ?? a.recommendation}.`}{a.recommendation === 'ROAD' && ' Phương án sà lan không tiết kiệm chi phí cho lô và chuyến này.'}</p>}
      <div className="table-wrap"><table className="data-table"><thead><tr><th>Kết quả cho lô</th><th>Giá trị</th></tr></thead><tbody>
        <tr><td>Chi phí xe tải</td><td>{money(a.roadCostVnd)}</td></tr>
        <tr><td>Chi phí đa phương thức</td><td>{money(a.multimodalCostVnd)}</td></tr>
        <tr><td>Chênh lệch xe tải − đa phương thức</td><td>{money(a.deltaVnd)}{a.savingsPercent !== null && ` (${a.savingsPercent}%)`}</td></tr>
        <tr><td>Số container tối thiểu n_min</td><td>{a.breakevenMinContainers === null ? (incomplete ? 'Chưa đủ dữ liệu' : 'Không có ngưỡng đơn loại khả dụng') : `${a.breakevenMinContainers} container ${a.thresholdUnit === 'CONTAINER_40FT' ? '40ft' : '20ft'}`}</td></tr>
        <tr><td>Ngưỡng liên tục n* tham chiếu</td><td>{a.breakevenContinuous?.ratio ?? 'Chưa có ngưỡng khả dụng'}</td></tr>
      </tbody></table></div>
      {a.thresholdWithinSelectedTrip === false && <p role="alert">Ngưỡng vượt sức chứa chuyến đã chọn, không phải lượng có thể đặt trên chuyến này.</p>}
      <ul>{a.notes.map((note) => <li key={note}>{note}</li>)}</ul>
    </SectionCard>
    <details className="f4-disclosure"><summary>Nguồn và chi tiết tính toán</summary><div className="f4-disclosure-body">
    <SectionCard title="Các hệ số hiện có của đúng lô và chuyến" description="Phạm vi mô hình nghiên cứu, chưa xác nhận đủ phí cửa đến cửa. Không phải kết luận hòa vốn.">
      <div className="table-wrap"><table className="data-table"><thead><tr><th>Khoản tham khảo</th><th>Giá trị</th></tr></thead><tbody>
        <tr><td>Hệ số xe tải × số container</td><td>{money(reply.comparison.roadCostVnd)}</td></tr>
        <tr><td>Đa phương thức: biến phí của lô</td><td>{money(reply.comparison.multimodalVariableCostVnd)}</td></tr>
        <tr><td>Phí cố định toàn chuyến, chưa phải phần của lô</td><td>{money(reply.comparison.fixedTripCostVnd)}</td></tr>
        <tr><td>Phí cố định đã phân bổ cho lô</td><td>{reply.comparison.allocatedFixedCostVnd === null ? 'Chưa xác định cách chia phí' : money(reply.comparison.allocatedFixedCostVnd)}</td></tr>
        <tr><td>Chi phí rủi ro kỳ vọng theo giả định</td><td>{money(reply.comparison.riskCostVnd)}</td></tr>
        <tr><td>Tổng các hệ số đa phương thức đã xác định cho lô</td><td>{money(reply.comparison.multimodalCostVnd)}</td></tr>
      </tbody></table></div>
      <ul>{reply.limitations.map((note) => <li key={note}>{note}</li>)}</ul>
      <details><summary>Nguồn, giả định và điều kiện áp dụng</summary>
        <p>{reply.provenance.packageId} · {reply.provenance.datasetVersion} · logistics_ready=false</p>
        <p style={{ overflowWrap: 'anywhere' }}>Manifest SHA-256: {reply.provenance.manifestSha256}<br />Input F4 SHA-256: {reply.provenance.inputHash}<br />Input nguồn SHA-256: {reply.provenance.sourceInputHash}</p>
        <ul>{reply.provenance.sourceFiles.map((f) => <li key={f} style={{ overflowWrap: 'anywhere' }}>{f}</li>)}</ul>
        <ul>{reply.eligibility.unverifiedConditions.map((v) => <li key={v}>{v}</li>)}</ul>
        {(['road', 'multimodal'] as const).map((scope) => <div key={scope}><strong>{scope === 'road' ? 'Đường bộ' : 'Đa phương thức'} · VND/container</strong>
          <ul>{reply.components[scope].map((c) => <li key={c.code}>{componentNames[c.code] ?? c.code}: {money(String(c.amount_vnd))}</li>)}</ul>
        </div>)}
      </details>
      <details><summary>Phản hồi gốc và mã kiểm chứng</summary><pre>{JSON.stringify(reply, null, 2)}</pre></details>
    </SectionCard>
    </div></details>
  </div>
}
