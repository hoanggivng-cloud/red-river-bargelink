import { useMemo, useState } from 'react'
import type { HybridResearchPreview, HybridScenarioPreview } from '../../data/hybridResearchPreview'
import { HYBRID_REPORT_WARNING, buildHybridReportTables, buildHybridResearchReport } from '../../utils/hybridResearch'
import { SectionCard } from '../ui/SectionCard'
import { HybridResearchBadge } from './HybridResearchParts'
import { reportCellText } from '../../utils/reportCellText'

function download(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  anchor.rel = 'noopener'
  document.body.append(anchor)
  anchor.click()
  anchor.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 0)
}

export function HybridResearchReportPanel({
  preview,
  scenario,
}: {
  preview: HybridResearchPreview
  scenario: HybridScenarioPreview
}) {
  const tables = useMemo(() => buildHybridReportTables(preview, scenario), [preview, scenario])
  const [message, setMessage] = useState<{ kind: 'status' | 'alert'; text: string } | null>(null)
  const [busy, setBusy] = useState(false)

  const exportReport = async (format: 'xlsx' | 'print') => {
    if (busy) return
    setBusy(true)
    setMessage(null)
    let printWindow: Window | null = null
    try {
      const fresh = buildHybridResearchReport(preview, scenario, new Date())
      if (format === 'xlsx') {
        const { createPlanReportXlsx, XLSX_MIME } = await import('../../utils/planReportXlsx')
        download(new Blob([createPlanReportXlsx(fresh)], { type: XLSX_MIME }), `${fresh.filename}.xlsx`)
        setMessage({ kind: 'status', text: 'Đã tạo Excel báo cáo nghiên cứu và yêu cầu trình duyệt tải xuống.' })
      } else {
        printWindow = window.open('', '_blank')
        if (!printWindow) throw new Error('Trình duyệt chặn cửa sổ bản in. Hãy cho phép mở cửa sổ cho ứng dụng.')
        printWindow.opener = null
        const { openHybridReportPrint } = await import('./openHybridReportPrint')
        openHybridReportPrint(printWindow, fresh)
        setMessage({ kind: 'status', text: 'Đã mở bản in A4. Chọn In / Lưu PDF trong cửa sổ mới.' })
      }
    } catch (error) {
      printWindow?.close()
      setMessage({ kind: 'alert', text: error instanceof Error ? error.message : 'Không xuất được báo cáo.' })
    } finally {
      setBusy(false)
    }
  }

  return (
    <SectionCard
      title="Báo cáo nghiên cứu"
      description="Báo cáo của kịch bản đang chọn, xuất Excel hoặc bản in A4/PDF. Đây là báo cáo nghiên cứu, không phải kế hoạch vận hành."
      headerRight={<HybridResearchBadge />}
    >
      <p className="hybrid-note">{HYBRID_REPORT_WARNING}</p>
      {tables.map((table) => (
        <div className="table-wrap hybrid-report-table" key={table.id}>
          <table className="data-table">
            <caption>{table.name}</caption>
            <thead>
              <tr>{table.headings.map((heading) => <th key={heading} scope="col">{heading}</th>)}</tr>
            </thead>
            <tbody>
              {table.rows.map((row, index) => (
                <tr key={index}>
                  {table.headings.map((heading, column) => {
                    const cell = row[column]
                    return <td key={heading}>{reportCellText(cell)}</td>
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}
      <div className="hybrid-actions">
        <button type="button" className="btn btn--primary" disabled={busy} onClick={() => void exportReport('xlsx')}>
          Xuất Excel (.xlsx)
        </button>
        <button type="button" className="btn btn--secondary" disabled={busy} onClick={() => void exportReport('print')}>
          Bản in A4 / PDF
        </button>
      </div>
      {message && (
        <p role={message.kind} className={message.kind === 'alert' ? 'field-error' : 'hybrid-note'}>
          {message.text}
        </p>
      )}
    </SectionCard>
  )
}
