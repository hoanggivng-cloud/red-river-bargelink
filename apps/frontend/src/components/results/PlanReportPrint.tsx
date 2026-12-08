import { useState } from 'react'
import type { PlanReport, ReportTable } from '../../utils/planReport'

const printStyles = `
  @page { size: A4 landscape; margin: 13mm; }
  body { margin: 0; color: #14252b; background: #fff; font: 10pt/1.4 "Segoe UI", Arial, sans-serif; }
  .report-page { max-width: 1100px; margin: 28px auto; padding: 0 18px; }
  .report-actions { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; margin-bottom: 22px; }
  .report-actions button { padding: 8px 14px; border: 1px solid #0f766e; border-radius: 4px; background: #fff; color: #0f766e; font: inherit; cursor: pointer; }
  .report-header { border-bottom: 2px solid #0f766e; padding-bottom: 13px; break-inside: avoid; }
  h1, h2, p { margin: 0; }
  h1 { font-size: 22pt; color: #0f766e; }
  .report-subtitle { font-size: 12pt; margin: 3px 0 9px; }
  .report-meta { overflow-wrap: anywhere; }
  .report-warning { color: #773f00; margin-top: 7px; font-weight: 600; }
  h2 { font-size: 13pt; margin: 17px 0 5px; break-after: avoid-page; page-break-after: avoid; }
  table { border-collapse: collapse; width: 100%; table-layout: fixed; break-inside: auto; }
  thead { display: table-header-group; }
  tr { break-inside: avoid; page-break-inside: avoid; }
  th, td { border-bottom: 1px solid #cbd5e1; padding: 5px 6px; text-align: left; vertical-align: top; overflow-wrap: anywhere; }
  th { background: #eaf5f2; color: #134e4a; font-weight: 700; }
  .wide-value th:first-child { width: 28%; }
  .source-table th:first-child { width: 20%; }
  .source-table th:last-child { width: 28%; }
  @media print {
    .report-page { max-width: none; margin: 0; padding: 0; }
    .report-actions { display: none; }
    thead { display: table-header-group; }
    th { print-color-adjust: exact; }
  }
`

function printTables(table: ReportTable) {
  if (table.headings.length <= 9) return [table]
  // Repeat the two identifier columns in each group so a wide dataset fits A4 landscape.
  const groups = []
  for (let offset = 2; offset < table.headings.length; offset += 7) {
    groups.push({
      ...table,
      name: `${table.name} · Phần ${groups.length + 1}`,
      headings: [...table.headings.slice(0, 2), ...table.headings.slice(offset, offset + 7)],
      rows: table.rows.map((row) => [...row.slice(0, 2), ...row.slice(offset, offset + 7)]),
    })
  }
  return groups
}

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
        <h1>Red River BargeLink</h1>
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
                return <td key={heading}>{cell == null ? '' : typeof cell === 'object' ? cell.decimal : cell}</td>
              })}</tr>
            ))}</tbody>
          </table>
        </section>
      ))}
    </main>
  )
}

