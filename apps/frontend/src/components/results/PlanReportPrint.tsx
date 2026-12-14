import { useState } from 'react'
import type { PlanReport } from '../../utils/planReport'
import { printStyles, printTables } from './reportPrintShared'
import { reportCellText } from '../../utils/reportCellText'

export function PlanReportPrint({ report, onPrint }: { report: PlanReport; onPrint: () => void }) {
  const [failed, setFailed] = useState(false)

  return (
    <main className="report-page">
      <style>{printStyles}</style>
      <div className="report-actions">
        <button type="button" onClick={() => {
          try { onPrint(); setFailed(false) } catch { setFailed(true) }
        }}>In / Lưu PDF</button>
        <p>Chọn « Lưu dưới dạng PDF » trong hộp thoại in. Có thể bật đầu trang và chân trang của trình duyệt để hiện số trang.</p>
        {failed && <p role="alert">Không mở được hộp thoại in. Hãy dùng lệnh In của trình duyệt.</p>}
      </div>
      <header className="report-header">
        <h1>Điều phối Vận tải</h1>
        <p className="report-subtitle">Báo cáo kế hoạch phân bổ vận tải</p>
        <p className="report-meta">Kế hoạch {report.planId} · {report.source}</p>
        <p>Xuất lúc {report.exportedAt}</p>
        <p className="report-warning">{report.warning}</p>
      </header>
      {report.tables.flatMap(printTables).map((table) => (
        <section key={table.name}>
          <h2>{table.name}</h2>
          <table className={table.id === 'sources' ? 'source-table' : table.headings.length === 2 ? 'wide-value' : undefined}>
            <thead><tr>{table.headings.map((heading) => <th key={heading} scope="col">{heading}</th>)}</tr></thead>
            <tbody>{table.rows.map((row, index) => (
              <tr key={index}>{table.headings.map((heading, column) => {
                const cell = row[column]
                return <td key={heading}>{reportCellText(cell)}</td>
              })}</tr>
            ))}</tbody>
          </table>
        </section>
      ))}
    </main>
  )
}

