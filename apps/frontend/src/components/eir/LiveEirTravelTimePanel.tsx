import { useAuthSession } from '../../context/useAuthSession'
import { resolveBusinessAccess } from '../../context/businessAccess'
import { useDataMode } from '../../context/useDataMode'
import { canUseEirLocalDemo } from '../../utils/eirLocalDemoAccess'
import { useCallback, useEffect, useState } from 'react'
import { formatApiError, isAbortError } from '../../api/client'
import {
  fetchLiveEirTravelTimes,
  seedLiveTravelPair,
  type LiveTravelTimesResult,
} from '../../api/eir'
import { formatDateTimeVn } from '../../utils/formatters'
import { KpiCard } from '../ui/KpiCard'
import { SectionCard } from '../ui/SectionCard'
import { StateNotice } from '../ui/StateNotice'
import { StatusBadge } from '../ui/StatusBadge'

const numberFormat = new Intl.NumberFormat('vi-VN', {
  maximumFractionDigits: 2,
})

function seasonLabel(season: string | null): string {
  if (season === 'DRY') return 'Mùa khô (DRY)'
  if (season === 'FLOOD') return 'Mùa lũ (FLOOD)'
  return season ?? 'Chưa gán mùa'
}

export function LiveEirTravelTimePanel() {
  const { dataMode, capabilities } = useDataMode()
  const auth = useAuthSession()
  const seedAccess = resolveBusinessAccess('eirSeed', dataMode, capabilities, auth)
  const canSeed = dataMode === 'api' && seedAccess.canWrite
  const enabled = canUseEirLocalDemo(capabilities)
  const [minHoursText, setMinHoursText] = useState('0.5')
  const [maxHoursText, setMaxHoursText] = useState('120')
  const [minSamplesText, setMinSamplesText] = useState('1')
  const [result, setResult] = useState<LiveTravelTimesResult | null>(null)
  const [loading, setLoading] = useState(true)
  const [seeding, setSeeding] = useState(false)
  const [error, setError] = useState<{ title: string; message: string } | null>(
    null,
  )
  const [notice, setNotice] = useState<string | null>(null)

  const loadStats = useCallback(
    async (signal?: AbortSignal) => {
      if (!enabled) { setLoading(false); return }
      setLoading(true)
      setError(null)
      try {
        const minHours = Number(minHoursText)
        const maxHours = Number(maxHoursText)
        const minSamples = Number(minSamplesText)
        const data = await fetchLiveEirTravelTimes(
          {
            minHours: Number.isFinite(minHours) && minHours >= 0 ? minHours : 0.5,
            maxHours: Number.isFinite(maxHours) && maxHours > 0 ? maxHours : 120,
            minSamples:
              Number.isSafeInteger(minSamples) && minSamples >= 1
                ? minSamples
                : 1,
          },
          signal,
        )
        setResult(data)
      } catch (err: unknown) {
        if (isAbortError(err)) return
        const formatted = formatApiError(err)
        setError({ title: formatted.title, message: formatted.message })
      } finally {
        setLoading(false)
      }
    },
    [minHoursText, maxHoursText, minSamplesText, enabled],
  )

  useEffect(() => {
    const controller = new AbortController()
    const timer = window.setTimeout(() => {
      void loadStats(controller.signal)
    }, 0)
    return () => {
      window.clearTimeout(timer)
      controller.abort()
    }
  }, [loadStats])

  const handleSeedPair = async () => {
    if (!canSeed || seeding) return
    setSeeding(true)
    setError(null)
    setNotice(null)
    try {
      const pair = await seedLiveTravelPair()
      const container =
        pair.origin.extract.records[0]?.extracted_fields.container_number ??
        'IBDU1756438'
      setNotice(
        `Đã chạy OCR thật + xác nhận cặp phiếu synthetic (${container}: ICD001 GATE_OUT → PORT001 GATE_IN, chênh 14.0 giờ).`,
      )
      await loadStats()
    } catch (err: unknown) {
      const formatted = formatApiError(err)
      setError({ title: formatted.title, message: formatted.message })
    } finally {
      setSeeding(false)
    }
  }

  if (!enabled) return <StateNotice kind="empty" title="Thống kê demo chưa được bật" description="Kho EIR synthetic cho F10 chưa được bật. Đăng nhập không thay thế gate nghiệp vụ hoặc M5." />
  return (
    <div className="page-stack">
      <SectionCard
        title="Thống kê thời gian EIR synthetic (F10 · NestJS → Python)"
        description="Kho demo synthetic, người thao tác chưa xác minh. Chỉ phiếu confirmed được ghép cặp; kết quả chưa phải số liệu vận hành."
        headerRight={
          <StatusBadge tone="info" dot>
            Live API · 0.3-proposed
          </StatusBadge>
        }
      >
        <div className="page-stack">
          <div className="form-skeleton__row">
            <label className="form-field">
              <span>Giới hạn dưới min_hours (giờ)</span>
              <input
                type="number"
                min="0"
                step="0.5"
                className="field-input"
                value={minHoursText}
                onChange={(e) => setMinHoursText(e.target.value)}
              />
            </label>
            <label className="form-field">
              <span>Giới hạn trên max_hours (giờ)</span>
              <input
                type="number"
                min="1"
                step="1"
                className="field-input"
                value={maxHoursText}
                onChange={(e) => setMaxHoursText(e.target.value)}
              />
            </label>
            <label className="form-field">
              <span>Số mẫu tối thiểu min_samples</span>
              <input
                type="number"
                min="1"
                step="1"
                className="field-input"
                value={minSamplesText}
                onChange={(e) => setMinSamplesText(e.target.value)}
              />
            </label>
          </div>

          <div className="eir-actions-bar">
            <button
              type="button"
              className="btn btn--secondary btn--sm"
              disabled={loading || seeding}
              onClick={() => void loadStats()}
            >
              {loading ? 'Đang tính toán…' : 'Tính lại thống kê F10'}
            </button>
            <button
              type="button"
              className="btn btn--primary btn--sm"
              disabled={!canSeed || loading || seeding}
              onClick={() => void handleSeedPair()}
            >
              {seeding
                ? 'Đang trích xuất & xác nhận cặp mẫu…'
                : 'Nạp & xác nhận nhanh 1 cặp EIR mẫu (GATE_OUT → GATE_IN)'}
            </button>
          </div>

          {!canSeed && <p role="status">{seedAccess.reason} Shortcut tự xác nhận fixture không được cấp quyền trong M3.</p>}
          {notice && (
            <div className="feedback-banner feedback-banner--success" role="status">
              <span>{notice}</span>
            </div>
          )}
        </div>
      </SectionCard>

      {error && (
        <StateNotice
          kind="error"
          title={error.title}
          description={error.message}
          actionLabel="Thử lại"
          onAction={() => void loadStats()}
        />
      )}

      {loading && !result ? (
        <StateNotice
          kind="loading"
          title="Đang tổng hợp thời gian vận chuyển qua Python OCR…"
          description="NestJS đang gửi các bản ghi EIR sang POST /v1/travel-times."
        />
      ) : result ? (
        <>
          <div className="kpi-grid" aria-label="Chỉ tiêu thống kê EIR live">
            <KpiCard
              label="Bản ghi gửi đối soát"
              value={result.response.counts.received}
              unit="bản ghi"
              accent="navy"
              hint={
                result.skippedIncompleteCount > 0
                  ? `Bỏ qua ${result.skippedIncompleteCount} bản nháp thiếu trường`
                  : `Đã xác nhận: ${result.response.counts.confirmed}`
              }
            />
            <KpiCard
              label="Bản ghi đã xác nhận"
              value={result.response.counts.confirmed}
              unit="bản ghi"
              accent="cyan"
              hint={`Chưa xác nhận: ${result.response.counts.not_confirmed}`}
            />
            <KpiCard
              label="Cặp hành trình hợp lệ"
              value={result.response.counts.paired}
              unit="cặp"
              accent="teal"
            />
            <KpiCard
              label="Bản ghi bị loại"
              value={result.response.counts.excluded}
              unit="bản ghi"
              accent="amber"
            />
          </div>

          {result.response.summary.length === 0 ? (
            <SectionCard title="Thống kê theo tuyến, phương thức và mùa">
              <StateNotice
                kind="empty"
                title="Chưa có cặp EIR đã xác nhận nào ghép thành công"
                description="Hãy xác nhận ít nhất 1 phiếu xuất (GATE_OUT / BARGE_LOAD tại ICD001) và 1 phiếu nhập (GATE_IN / BARGE_DISCHARGE tại PORT001) của cùng mã container, hoặc bấm nút 'Nạp & xác nhận nhanh 1 cặp EIR mẫu' ở trên."
              />
            </SectionCard>
          ) : (
            <>
              <SectionCard title="Thống kê phân phối theo tuyến, phương thức và mùa">
                <div className="table-wrap">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th scope="col">Tuyến (Origin → Dest)</th>
                        <th scope="col">Phương thức</th>
                        <th scope="col">Mùa</th>
                        <th scope="col">Nhãn dữ liệu</th>
                        <th scope="col">Số cặp (n)</th>
                        <th scope="col">Min (h)</th>
                        <th scope="col">Median (h)</th>
                        <th scope="col">P95 (h)</th>
                        <th scope="col">Max (h)</th>
                      </tr>
                    </thead>
                    <tbody>
                      {result.response.summary.map((row) => (
                        <tr
                          key={`${row.origin_node}-${row.dest_node}-${row.mode}-${row.season}-${row.data_status}`}
                        >
                          <td className="cell-mono">
                            {row.origin_node} → {row.dest_node}
                          </td>
                          <td>{row.mode}</td>
                          <td>{seasonLabel(row.season)}</td>
                          <td>
                            <StatusBadge
                              tone={
                                row.data_status === 'VERIFIED'
                                  ? 'success'
                                  : 'warning'
                              }
                            >
                              {row.data_status}
                            </StatusBadge>
                          </td>
                          <td className="cell-num">{row.n}</td>
                          <td className="cell-num">
                            {row.min_hours !== null
                              ? numberFormat.format(row.min_hours)
                              : '—'}
                          </td>
                          <td className="cell-num">
                            {row.median_hours !== null
                              ? numberFormat.format(row.median_hours)
                              : '—'}
                          </td>
                          <td className="cell-num">
                            {row.p95_hours !== null
                              ? numberFormat.format(row.p95_hours)
                              : '—'}
                          </td>
                          <td className="cell-num">
                            {row.max_hours !== null
                              ? numberFormat.format(row.max_hours)
                              : '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </SectionCard>

              <SectionCard title="Chi tiết các cặp EIR đã ghép thành công">
                <div className="table-wrap">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th scope="col">Container</th>
                        <th scope="col">Tuyến</th>
                        <th scope="col">Phương thức</th>
                        <th scope="col">Xuất phát (VN)</th>
                        <th scope="col">Đến đích (VN)</th>
                        <th scope="col">Thời gian (giờ)</th>
                      </tr>
                    </thead>
                    <tbody>
                      {result.response.pairs.map((pair) => (
                        <tr
                          key={`${pair.origin_record_id}-${pair.dest_record_id}`}
                        >
                          <td className="cell-mono">{pair.container_number}</td>
                          <td className="cell-mono">
                            {pair.origin_node} → {pair.dest_node}
                          </td>
                          <td>{pair.mode}</td>
                          <td className="cell-num">
                            {formatDateTimeVn(pair.depart_utc)}
                          </td>
                          <td className="cell-num">
                            {formatDateTimeVn(pair.arrive_utc)}
                          </td>
                          <td className="cell-num">
                            <strong>
                              {numberFormat.format(pair.travel_hours)} h
                            </strong>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </SectionCard>
            </>
          )}

          {result.response.excluded.length > 0 && (
            <SectionCard title="Các bản ghi bị loại khỏi thống kê (kèm lý do)">
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th scope="col">Mã bản ghi (documentId:page)</th>
                      <th scope="col">Lý do loại trừ</th>
                    </tr>
                  </thead>
                  <tbody>
                    {result.response.excluded.map((item) => (
                      <tr key={item.record_id}>
                        <td className="cell-mono">{item.record_id}</td>
                        <td>
                          <code>{item.reason}</code>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </SectionCard>
          )}
        </>
      ) : null}
    </div>
  )
}
