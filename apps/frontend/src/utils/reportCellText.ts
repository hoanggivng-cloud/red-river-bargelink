import type { ReportCell } from './planReport'
import { formatDecimalVi } from './numberFormat'

/**
 * Text for a report cell in the on-screen preview and the printable A4/PDF
 * report. Numeric cells use vi-VN notation (so "360.000" is never read as three
 * hundred sixty thousand). Excel keeps the raw machine value as a number cell.
 */
export function reportCellText(cell: ReportCell | undefined): string {
  if (cell === null || cell === undefined) return ''
  if (typeof cell === 'object') return formatDecimalVi(cell.decimal, { maxFractionDigits: 6 }) ?? cell.decimal
  // Plain number cells are counts, percentages or identifiers such as seeds:
  // use the vi-VN decimal comma but no thousands grouping.
  if (typeof cell === 'number') return Number.isFinite(cell) ? String(cell).replace('.', ',') : ''
  return cell
}
