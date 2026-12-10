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

const enabled =
  import.meta.env.DEV &&
  import.meta.env.VITE_OPTIMIZER_RESEARCH_DEMO_ENABLED === 'true'

function formatNumber(value: string | null, unit = '') {
  if (value === null) return 'Không có nghiệm khả thi'
  const number = Number(value)
  return Number.isFinite(number)
    ? `${new Intl.NumberFormat('vi-VN').format(number)}${unit}`
    : `${value}${unit}`
}

export function ResearchF5Result({ result }: { result: ResearchF5Response }) {
  return (
    <div className="research-optimizer__result" aria-live="polite">
      <div className="research-optimizer__metrics">
        <div><span>Trạng thái solver</span><strong>{result.solve_status}</strong></div>
        <div><span>Tổng chi phí</span><strong>{formatNumber(result.total_cost_vnd, ' VND')}</strong></div>
        <div><span>Phát thải</span><strong>{formatNumber(result.total_kgco2e, ' kgCO₂e')}</strong></div>
      </div>
      {result.assignments?.length > 0 && (
        <details>
          <summary>Chi tiết phân bổ ({result.assignments.length})</summary>
          <pre>{JSON.stringify(result.assignments, null, 2)}</pre>
        </details>
      )}
    </div>
  )
}

export function ResearchF4Result({ result }: { result: ResearchF4Response }) {
  return (
    <div className="research-optimizer__result" aria-live="polite">
      <p>
        F4 · {result.status} · dữ liệu {result.data_status} · khuyến nghị:{' '}
        {result.recommendation ?? 'chưa đủ dữ liệu'}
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
  const [mode, setMode] = useState<ResearchObjective>('cheapest')
  const [epsilon, setEpsilon] = useState('')
  const [delta, setDelta] = useState('')
  const [result, setResult] = useState<ResearchF5Response | null>(null)
  const [f4Result, setF4Result] = useState<ResearchF4Response | null>(null)
  const [pending, setPending] = useState<'f4' | 'f5' | null>(null)
  const [error, setError] = useState<string | null>(null)

  if (!enabled) return null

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
      description="Luồng demo cục bộ qua NestJS tới TV1 Optimizer, dùng BASE CONTROL đã duyệt cho nghiên cứu. Không tạo hoặc lưu kế hoạch vận hành."
      className="research-optimizer"
    >
      <div className="research-optimizer__notice">
        <strong>APPROVED_RESEARCH_ONLY · synthetic</strong>
        <span>Không dùng tuyến PENDING, biểu phí thiếu hoặc tham số chưa xác minh của TV2.</span>
      </div>
      <form className="research-optimizer__form" onSubmit={solve}>
        <label>
          Mục tiêu F5 v2
          <select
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
          <label>
            Giới hạn epsilon (kgCO₂e)
            <input type="number" min="0" step="1" required value={epsilon} onChange={(event) => setEpsilon(event.target.value)} />
          </label>
        )}
        {mode === 'green' && (
          <label>
            Mức tăng chi phí tối đa delta (VND)
            <input type="number" min="0" step="1" required value={delta} onChange={(event) => setDelta(event.target.value)} />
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
