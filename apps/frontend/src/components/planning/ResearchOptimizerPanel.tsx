import { useAuthSession } from '../../context/useAuthSession'
import { useDataMode } from '../../context/useDataMode'
import { resolveBusinessAccess } from '../../context/businessAccess'
import { useState, type FormEvent } from 'react'
import { formatApiError } from '../../api/client'
import {
  calculateResearchF4,
  solveResearchF5,
  type ResearchF4Response,
  type ResearchF5Response,
  type ResearchObjective,
} from '../../api/research-optimizer'
import { SectionCard } from '../ui/SectionCard'
import { StateNotice } from '../ui/StateNotice'
import { formatKgCo2eValue, formatProbabilityPercent } from '../../utils/numberFormat'

const enabled =
  import.meta.env.DEV &&
  import.meta.env.VITE_OPTIMIZER_RESEARCH_DEMO_ENABLED === 'true'

function formatNumber(value: string | null, unit = '') {
  if (value === null) return 'Không có nghiệm khả thi'
  const match = /^(-?)(\d+)(?:\.(\d+))?$/.exec(value)
  if (!match) return `${value}${unit}`
  const [, sign, integer, fraction] = match
  const grouped = integer.replace(/\B(?=(\d{3})+(?!\d))/g, '.')
  return `${sign}${grouped}${fraction ? `,${fraction}` : ''}${unit}`
}

export function ResearchF5Result({ result }: { result: ResearchF5Response }) {
  const assignments = result.assignments
  const solverStatuses: Record<ResearchF5Response['solve_status'], string> = {
    OPTIMAL: 'Tối ưu',
    INFEASIBLE: 'Không khả thi',
    TIMEOUT: 'Hết thời gian',
  }
  return (
    <div className="research-optimizer__result" aria-live="polite">
      <div className="research-optimizer__metrics">
        <div><span>Trạng thái tối ưu</span><strong>{solverStatuses[result.solve_status]}</strong></div>
        <div><span>Tổng chi phí</span><strong>{formatNumber(result.total_cost_vnd, ' VND')}</strong></div>
        <div><span>Phát thải</span><strong>{formatNumber(result.total_kgco2e, ' kgCO₂e')}</strong></div>
      </div>
      {assignments.length > 0 ? (
        <div className="table-wrap">
          <table className="data-table research-optimizer__assignments">
            <thead>
              <tr>
                <th scope="col">Lô nghiên cứu</th>
                <th scope="col">Phương thức</th>
                <th scope="col">Chuyến sà lan</th>
                <th scope="col">Chi phí</th>
                <th scope="col">CO₂e</th>
                <th scope="col">Xác suất lỡ chuyến</th>
              </tr>
            </thead>
            <tbody>
              {assignments.map((assignment) => (
                <tr key={assignment.shipment_id}>
                  <td><strong>{assignment.shipment_id}</strong></td>
                  <td>{assignment.option === 'MULTIMODAL' ? 'Đa phương thức' : 'Đường bộ'}</td>
                  <td>{assignment.trip_id ?? 'Không áp dụng'}</td>
                  <td className="cell-num">{formatExactInteger(assignment.assignment_cost_vnd)} VND</td>
                  <td className="cell-num">{formatKgCo2eValue(assignment.co2e_kg, '—')}</td>
                  <td className="cell-num">{formatProbabilityPercent(assignment.miss_probability, 2, '—')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <StateNotice kind="empty" title="Solver không trả về phân bổ" description="Kết quả không có phương án khả thi cho bộ dữ liệu nghiên cứu này." />
      )}
    </div>
  )
}

function formatExactInteger(value: string) {
  return /^-?\d+$/.test(value)
    ? value.replace(/\B(?=(\d{3})+(?!\d))/g, '.')
    : value
}

export function ResearchF4Result({ result }: { result: ResearchF4Response }) {
  const statusLabels: Record<string, string> = {
    OK: 'Đã tính xong',
    NO_BREAKEVEN: 'Không có điểm hòa vốn',
    BARGE_RISK_INFEASIBLE: 'Không khả thi do rủi ro sà lan',
    BARGE_CAPACITY_INFEASIBLE: 'Không khả thi do sức chứa',
    INSUFFICIENT_DATA: 'Thiếu dữ liệu',
  }
  const recommendations: Record<string, string> = {
    ROAD: 'Xe tải',
    MULTIMODAL: 'Đa phương thức',
    INDIFFERENT: 'Chi phí tương đương',
  }
  const dataStatusLabels = { synthetic: 'tổng hợp', estimated: 'ước tính', real: 'thực' }
  return (
    <div className="research-optimizer__result" aria-live="polite">
      <p>
        {statusLabels[result.status] ?? result.status} · dữ liệu {dataStatusLabels[result.data_status]} · khuyến nghị: {result.recommendation ? recommendations[result.recommendation] ?? result.recommendation : 'chưa đủ dữ liệu'}
      </p>
      <div className="research-optimizer__metrics">
        <div><span>Đường bộ</span><strong>{formatNumber(result.road_cost_vnd, ' VND')}</strong></div>
        <div><span>Đa phương thức</span><strong>{formatNumber(result.multimodal_cost_vnd, ' VND')}</strong></div>
        <div><span>Số container hòa vốn</span><strong>{result.breakeven_min_containers ?? '—'}</strong></div>
      </div>
      {result.breakeven_containers_continuous && (
        <p>Điểm hòa vốn liên tục: {result.breakeven_containers_continuous.ratio} containers</p>
      )}
    </div>
  )
}

export function ResearchOptimizerPanel() {
  const auth=useAuthSession()
  const {dataMode,capabilities}=useDataMode()
  const access=resolveBusinessAccess('optimizerCalculate',dataMode,capabilities,auth)
  const canCalculate=enabled && dataMode==='api' && access.canWrite
  const [mode, setMode] = useState<ResearchObjective>('cheapest')
  const [epsilon, setEpsilon] = useState('')
  const [delta, setDelta] = useState('')
  const [result, setResult] = useState<ResearchF5Response | null>(null)
  const [f4Result, setF4Result] = useState<ResearchF4Response | null>(null)
  const [pending, setPending] = useState<'f4' | 'f5' | null>(null)
  const [error, setError] = useState<string | null>(null)

  if (!canCalculate) {
    return (
      <SectionCard title="Optimizer nghiên cứu" className="research-optimizer">
        <div className="research-optimizer__notice" role="note">
          <strong>Đang khóa</strong><span>{access.reason}</span>
          <span>Chạy thử F4/F5 trên dữ liệu nghiên cứu chỉ khả dụng khi được bật rõ ràng trong môi trường phát triển. Tạo và lưu kế hoạch vận hành chưa khả dụng.</span>
        </div>
      </SectionCard>
    )
  }

  const solve = async (event: FormEvent) => {
    event.preventDefault()
    setPending('f5')
    setError(null)
    setResult(null)
    try {
      const input: Parameters<typeof solveResearchF5>[0] = {
        optimization_mode: mode,
      }
      if (mode === 'balanced') input.epsilon_kgco2e = Number(epsilon)
      if (mode === 'green') input.delta_vnd = Number(delta)
      setResult(await solveResearchF5(input))
    } catch (cause) {
      setError(formatApiError(cause).message)
    } finally {
      setPending(null)
    }
  }

  const calculateF4 = async () => {
    setPending('f4')
    setError(null)
    setF4Result(null)
    try {
      setF4Result(await calculateResearchF4())
    } catch (cause) {
      setError(formatApiError(cause).message)
    } finally {
      setPending(null)
    }
  }

  return (
    <SectionCard
      title="Optimizer nghiên cứu · Python thật"
      description="Yêu cầu chạy thật qua NestJS tới TV1 Optimizer bằng bộ BASE CONTROL gồm 16 lô synthetic. Không sử dụng lô F2 đang chọn và không tạo hoặc lưu kế hoạch vận hành."
      className="research-optimizer"
    >
      <div className="research-optimizer__notice">
        <strong>Dữ liệu nghiên cứu · synthetic</strong>
        <span>Không dùng tuyến PENDING, biểu phí thiếu hoặc tham số chưa xác minh của TV2.</span>
      </div>
      <form className="research-optimizer__form" onSubmit={solve}>
        <label className="form-field">
          <span>Mục tiêu F5 v2</span>
          <select
            className="field-select"
            value={mode}
            onChange={(event) => { setMode(event.target.value as ResearchObjective); setResult(null) }}
            disabled={pending !== null}
          >
            <option value="cheapest">Rẻ nhất</option>
            <option value="balanced">Cân bằng · cần epsilon CO₂e</option>
            <option value="green">Xanh nhất · cần delta VND</option>
          </select>
        </label>
        {mode === 'balanced' && (
          <label className="form-field">
            <span>Giới hạn epsilon (kgCO₂e)</span>
            <input className="field-input" type="number" min="0" step="1" required value={epsilon} onChange={(event) => setEpsilon(event.target.value)} />
          </label>
        )}
        {mode === 'green' && (
          <label className="form-field">
            <span>Mức tăng chi phí tối đa delta (VND)</span>
            <input className="field-input" type="number" min="0" step="1" required value={delta} onChange={(event) => setDelta(event.target.value)} />
          </label>
        )}
        <button type="submit" className="btn btn--primary" disabled={pending !== null}>
          {pending === 'f5' ? 'Đang chạy solver…' : 'Chạy F5 v2 · HTTP thật'}
        </button>
        <button type="button" className="btn btn--secondary" onClick={calculateF4} disabled={pending !== null}>
          {pending === 'f4' ? 'Đang tính…' : 'Tính F4 hòa vốn'}
        </button>
      </form>
      {pending && <StateNotice kind="loading" title="Đang gọi optimizer" description="NestJS đang gửi fixture nghiên cứu tới Python solver qua HTTP." />}
      {error && <StateNotice kind="error" title="Không chạy được optimizer" description={error} />}
      {result && <ResearchF5Result result={result} />}
      {f4Result && <ResearchF4Result result={f4Result} />}
    </SectionCard>
  )
}
