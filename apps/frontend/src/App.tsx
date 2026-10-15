import { useEffect, useState } from 'react'
import { apiGet, type Health } from './api/client'
import './App.css'

type State = { kind: 'loading' } | { kind: 'error'; message: string } | { kind: 'ready'; health: Health }

export default function App() {
  const [state, setState] = useState<State>({ kind: 'loading' })
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    apiGet<Health>('/health', AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]))
      .then(health => { if (!controller.signal.aborted) setState({ kind: 'ready', health }) })
      .catch((error: unknown) => { if (!controller.signal.aborted) setState({ kind: 'error', message: error instanceof Error ? error.message : 'Không thể kết nối API' }) })
    return () => controller.abort()
  }, [attempt])
  return <main>
    <p className="eyebrow">SMART LOGISTICS · FOUNDATION</p>
    <h1>Red River BargeLink</h1>
    <p>Nền tảng phân bổ container tuyến Bắc Ninh – Hải Phòng.</p>
    <section aria-live="polite" aria-label="Trạng thái hệ thống">
      <h2>Trạng thái kết nối</h2>
      {state.kind === 'loading' && <p>Đang kiểm tra hệ thống…</p>}
      {state.kind === 'error' && <p role="alert">Không kết nối được backend: {state.message}</p>}
      {state.kind === 'ready' && <><p>{state.health.status === 'ok' ? 'Các dịch vụ sẵn sàng' : 'Một số dịch vụ chưa sẵn sàng'}</p><dl>{(['db', 'optimizer', 'ocr'] as const).map(key => <div key={key}><dt>{key === 'db' ? 'PostgreSQL / PostGIS' : key}</dt><dd data-status={state.health[key]}>{state.health[key]}</dd></div>)}</dl></>}
      <button disabled={state.kind === 'loading'} onClick={() => { setState({ kind: 'loading' }); setAttempt(n => n + 1) }}>Kiểm tra lại</button>
    </section>
    <small>Tuần 1 · Chức năng nghiệp vụ đang được phát triển.</small>
  </main>
}
