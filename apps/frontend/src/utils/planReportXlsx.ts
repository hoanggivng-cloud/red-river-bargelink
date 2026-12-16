import type { PlanReport, ReportCell, ReportTable } from './planReport'

const NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
const PACKAGE_REL = 'http://schemas.openxmlformats.org/package/2006/relationships'
const DECLARATION = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
export const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'

function xml(value: string): string {
  if (value.length > 32767) throw new Error('Một ô vượt giới hạn 32.767 ký tự của Excel.')
  return Array.from(value, (character) => {
    const code = character.codePointAt(0)!
    if ((code < 32 && ![9, 10, 13].includes(code)) || (code >= 0xd800 && code <= 0xdfff) || code === 0xfffe || code === 0xffff) return '\ufffd'
    switch (character) {
      case '&': return '&amp;'
      case '<': return '&lt;'
      case '>': return '&gt;'
      case '"': return '&quot;'
      case '\r': return '&#13;'
      default: return character
    }
  }).join('')
}

function columnName(index: number): string {
  let column = ''
  for (let ordinal = index + 1; ordinal > 0; ordinal = Math.floor((ordinal - 1) / 26)) {
    column = String.fromCharCode(65 + (ordinal - 1) % 26) + column
  }
  return column
}

function encodeCell(value: ReportCell, ref: string, header: boolean): string {
  if (value === null) return `<c r="${ref}"/>`
  const raw = typeof value === 'object' ? value.decimal : String(value)
  const isNumber = typeof value === 'number' || typeof value === 'object'
  // Signed decimals stay numeric too (e.g. a negative CO₂e delta), so Excel can compute on them.
  if (isNumber && /^-?\d+(?:\.\d+)?$/.test(raw)) {
    const negative = raw.startsWith('-')
    const unsigned = (negative ? raw.slice(1) : raw)
      .replace(/^0+(?=\d)/, '').replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '')
    const normalized = negative && unsigned !== '0' ? `-${unsigned}` : unsigned
    const digits = unsigned.replace('.', '').replace(/^0+/, '').length
    if (digits <= 15 && String(Number(normalized)) === normalized) return `<c r="${ref}" t="n"><v>${normalized}</v></c>`
  }
  // Explicit inline strings are never interpreted as formulas or external links.
  return `<c r="${ref}"${header ? ' s="1"' : ''} t="inlineStr"><is><t xml:space="preserve">${xml(raw)}</t></is></c>`
}

function worksheet(table: ReportTable): string {
  const rows = [table.headings, ...table.rows]
  if (rows.length > 1048576 || table.headings.length > 16384) throw new Error('Bảng vượt giới hạn số dòng hoặc cột của Excel.')
  const columns = table.headings.map((heading, index) => {
    const width = rows.reduce((current, row) => {
      const value = row[index]
      return Math.max(current, Math.min(60, value == null ? 0 : typeof value === 'object' ? value.decimal.length : String(value).length))
    }, Math.max(heading.length, 12))
    const ordinal = index + 1
    return `<col min="${ordinal}" max="${ordinal}" width="${Math.min(62, width + 2)}" customWidth="1"/>`
  }).join('')
  const content = rows.map((row, index) => {
    const rowNumber = index + 1
    return `<row r="${rowNumber}">${row.map((cell, col) => encodeCell(cell, `${columnName(col)}${rowNumber}`, index === 0)).join('')}</row>`
  }).join('')
  const end = `${columnName(table.headings.length - 1)}${rows.length}`
  return `${DECLARATION}<worksheet xmlns="${NS}"><dimension ref="A1:${end}"/><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${columns}</cols><sheetData>${content}</sheetData>${table.filter ? `<autoFilter ref="A1:${end}"/>` : ''}</worksheet>`
}

const STYLES = `${DECLARATION}<styleSheet xmlns="${NS}">
<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><color rgb="FFFFFFFF"/><sz val="11"/><name val="Calibri"/></font></fonts>
<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF0F766E"/><bgColor indexed="64"/></patternFill></fill></fills>
<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/></cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`

const crcTable = Uint32Array.from({ length: 256 }, (_, value) => {
  let crc = value
  for (let bit = 0; bit < 8; bit += 1) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0)
  return crc
})

function crc32(data: Uint8Array): number {
  let crc = 0xffffffff
  for (const byte of data) crc = (crc >>> 8) ^ crcTable[(crc ^ byte) & 255]
  return (crc ^ 0xffffffff) >>> 0
}

/** Packages OOXML parts in a ZIP with the store method (no compression or runtime dependency). */
function zip(parts: [string, string][]): Uint8Array<ArrayBuffer> {
  const encoder = new TextEncoder()
  const entries = parts.map(([name, content]) => ({ name: encoder.encode(name), data: encoder.encode(content) }))
  const packedLength = entries.reduce((size, { name, data }) => size + 30 + name.length + data.length, 0)
  const directoryLength = entries.reduce((size, { name }) => size + 46 + name.length, 0)
  if (packedLength + directoryLength + 22 > 0xffffffff) throw new Error('Workbook vượt giới hạn ZIP được hỗ trợ.')
  const output = new Uint8Array(packedLength + directoryLength + 22)
  const view = new DataView(output.buffer)
  const u16 = (offset: number, value: number) => view.setUint16(offset, value, true)
  const u32 = (offset: number, value: number) => view.setUint32(offset, value, true)
  let local = 0
  let central = packedLength
  for (const { name, data } of entries) {
    const checksum = crc32(data)
    u32(local, 0x04034b50)
    u16(local + 4, 20)
    u16(local + 6, 0x0800)
    u16(local + 12, 33)
    u32(local + 14, checksum)
    u32(local + 18, data.length)
    u32(local + 22, data.length)
    u16(local + 26, name.length)
    output.set(name, local + 30)
    output.set(data, local + 30 + name.length)

    u32(central, 0x02014b50)
    u16(central + 4, 20)
    u16(central + 6, 20)
    u16(central + 8, 0x0800)
    u16(central + 14, 33)
    u32(central + 16, checksum)
    u32(central + 20, data.length)
    u32(central + 24, data.length)
    u16(central + 28, name.length)
    u32(central + 42, local)
    output.set(name, central + 46)
    local += 30 + name.length + data.length
    central += 46 + name.length
  }
  u32(central, 0x06054b50)
  u16(central + 8, entries.length)
  u16(central + 10, entries.length)
  u32(central + 12, directoryLength)
  u32(central + 16, packedLength)
  return output
}

export function createPlanReportXlsx(report: Pick<PlanReport, 'tables'>): Uint8Array<ArrayBuffer> {
  const sheets = report.tables.map((table, index) => ({ id: index + 1, table }))
  const types = sheets.map(({ id }) => `<Override PartName="/xl/worksheets/sheet${id}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')
  const declarations = sheets.map(({ id, table }) => `<sheet name="${xml(table.name)}" sheetId="${id}" r:id="rId${id}"/>`).join('')
  const relationships = sheets.map(({ id }) => `<Relationship Id="rId${id}" Type="${REL}/worksheet" Target="worksheets/sheet${id}.xml"/>`).join('')
  const parts: [string, string][] = [
    ['[Content_Types].xml', `${DECLARATION}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${types}</Types>`],
    ['_rels/.rels', `${DECLARATION}<Relationships xmlns="${PACKAGE_REL}"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ['xl/workbook.xml', `${DECLARATION}<workbook xmlns="${NS}" xmlns:r="${REL}"><bookViews><workbookView/></bookViews><sheets>${declarations}</sheets></workbook>`],
    ['xl/_rels/workbook.xml.rels', `${DECLARATION}<Relationships xmlns="${PACKAGE_REL}">${relationships}<Relationship Id="styles" Type="${REL}/styles" Target="styles.xml"/></Relationships>`],
    ['xl/styles.xml', STYLES],
  ]
  for (const { id, table } of sheets) parts.push([`xl/worksheets/sheet${id}.xml`, worksheet(table)])
  return zip(parts)
}
