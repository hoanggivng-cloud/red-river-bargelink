import { useEffect, useRef, useState } from 'react'
import { isAbortError } from '../../api/client'
import { useDataMode } from '../../context/useDataMode'
import type { F7BaselineResponse } from '../../types/comparison'
import type { F6PlanResultBundle } from '../../types/planning'
import { buildF7ComparisonBundle } from '../../utils/comparisonHelpers'
import { createPlanReport, reportBlockReason, REPORT_SECTIONS, type ReportSection } from '../../utils/planReport'
import { formatShortEntityId } from '../../utils/formatters'
import { ModalDialog } from '../ui/ModalDialog'
import { StateNotice } from '../ui/StateNotice'

function downloadWorkbook(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  document.body.append(anchor)
  try {
    anchor.click()
  } finally {
    anchor.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
}

export function PlanReportDialog({ bundle, allocationWarning, onClose }: {
  bundle: F6PlanResultBundle
  allocationWarning: string | null
  onClose: () => void
}) {
  const { dataService, dataMode } = useDataMode()
  const blocker = reportBlockReason(bundle, allocationWarning)
  const [format, setFormat] = useState('xlsx')
  const [sections, setSections] = useState<ReportSection[]>(['overview', 'allocations', 'trips', 'green'])
  const [baseline, setBaseline] = useState<{ response: F7BaselineResponse | null } | null>(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ kind: 'error' | 'status'; text: string } | null>(null)
  const active = useRef<AbortController | null>(null)
  const canLoadBaselines = !blocker && bundle.dataOrigin === 'mock_ui_shape_only' && dataMode === 'mock'
  const planId = bundle.planId

  useEffect(() => {
    if (!canLoadBaselines) return
    const controller = new AbortController()
    dataService.getPlanComparisonBaselines(planId, controller.signal)
      .then((response) => { if (!controller.signal.aborted) setBaseline({ response }) })
      .catch(() => { if (!controller.signal.aborted) setBaseline({ response: null }) })
    return () => controller.abort()
  }, [canLoadBaselines, dataService, planId])

  useEffect(() => () => active.current?.abort(), [])

  const hasComparison = baseline?.response && buildF7ComparisonBundle({ f6Bundle: bundle, baselineResponse: baseline.response })
  const comparisonAvailable = hasComparison && (hasComparison.allTruck.availability === 'available' || hasComparison.heuristic.availability === 'available')

  const handleExport = async () => {
    if (active.current || blocker) return
    const controller = new AbortController()
    active.current = controller
    setBusy(true)
    setMessage(null)
    let preview: Window | null = null

    try {
      const report = createPlanReport(bundle, sections, baseline?.response ?? null, new Date(), allocationWarning)
      if (format === 'xlsx') {
        const { createPlanReportXlsx, XLSX_MIME } = await import('../../utils/planReportXlsx')
        controller.signal.throwIfAborted()
        const bytes = createPlanReportXlsx(report)
        downloadWorkbook(new Blob([bytes], { type: XLSX_MIME }), `${report.filename}.xlsx`)
        setMessage({ kind: 'status', text: 'Đã tạo Excel và yêu cầu trình duyệt tải xuống.' })
      } else if (format === 'print') {
        preview = window.open('', '_blank')
        if (!preview) throw new Error('Trình duyệt chặn cửa sổ bản in. Hãy cho phép mở cửa sổ cho ứng dụng.')
        preview.opener = null
        const { openPlanReportPrint } = await import('./openPlanReportPrint')
        controller.signal.throwIfAborted()
        openPlanReportPrint(preview, report)
        setMessage({ kind: 'status', text: 'Đã mở bản in A4. Chọn In / Lưu PDF trong cửa sổ mới.' })
      } else {
        throw new Error('Định dạng xuất không hợp lệ.')
      }
    } catch (error: unknown) {
      preview?.close()
      if (!controller.signal.aborted && !isAbortError(error)) {
        setMessage({ kind: 'error', text: error instanceof Error ? error.message : 'Không tạo được báo cáo.' })
      }
    } finally {
      active.current = null
      if (!controller.signal.aborted) setBusy(false)
    }
  }

  return (
    <ModalDialog
      open
      title="Xuất báo cáo kế hoạch"
      subtitle={`Plan ID ${formatShortEntityId(bundle.planId)}`}
      onClose={onClose}
      footer={(
        <>
          <button className="btn btn--secondary" type="button" onClick={onClose}>Đóng</button>
          <button className="btn btn--primary" type="button" disabled={Boolean(blocker) || busy || sections.length === 0} onClick={() => { void handleExport() }}>
            {busy ? 'Đang tạo báo cáo…' : format === 'print' ? 'Mở bản in' : 'Tải Excel'}
          </button>
        </>
      )}
    >
      {blocker ? (
        <StateNotice kind="empty" title="Xuất báo cáo chưa khả dụng" description={blocker} />
      ) : (
        <div className="page-stack">
          <p>{bundle.dataOrigin === 'research_base_control' ? 'Nguồn: kết quả nghiên cứu BASE CONTROL · dữ liệu synthetic · chưa sẵn sàng vận hành' : 'Nguồn: dữ liệu mô phỏng trong trình duyệt (MOCK / SYNTHETIC)'}</p>
          <p className="cell-secondary">Bản xuất cục bộ để nghiên cứu hoặc kiểm thử. Chưa xác nhận đặt chỗ vận tải.</p>
          <label className="form-field">
            <span>Định dạng</span>
            <select className="field-select" disabled={busy} value={format} onChange={(event) => setFormat(event.target.value)}>
              <option value="xlsx">Excel (.xlsx)</option>
              <option value="print">In / lưu PDF thủ công (A4)</option>
            </select>
          </label>
          <div className="report-options-grid" role="group" aria-label="Nội dung báo cáo">
            {(Object.entries(REPORT_SECTIONS) as [ReportSection, string][]).map(([id, label]) => (
              <label key={id} className="report-option-item">
                <input
                  type="checkbox"
                  checked={sections.includes(id)}
                  disabled={busy || (id === 'comparison' && !comparisonAvailable)}
                  onChange={(event) => {
                    const checked = event.target.checked
                    setSections((previous) => checked ? [...previous, id] : previous.filter((item) => item !== id))
                  }}
                />
                <span>
                  {label}
                  {id === 'comparison' && !comparisonAvailable && (
                    <span className="cell-secondary" style={{ display: 'block' }}>
                      {canLoadBaselines && !baseline ? 'Đang đọc đối chứng' : 'Chưa có đối chứng tương thích'}
                    </span>
                  )}
                </span>
              </label>
            ))}
          </div>
          <p className="cell-secondary">Phạm vi {bundle.allocations.length} phân bổ của kế hoạch. Bộ lọc F6 không giới hạn file xuất. Nguồn và cảnh báo đi kèm mọi báo cáo.</p>
          {sections.length === 0 && <p role="status">Chọn ít nhất một nội dung để xuất.</p>}
          {message && <p role={message.kind === 'error' ? 'alert' : 'status'}>{message.text}</p>}
        </div>
      )}
    </ModalDialog>
  )
}
