import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { after, before, test } from 'node:test'
import { crc32 } from 'node:zlib'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'

const date = new Date('2026-12-07T17:30:00Z')
const sections = ['overview', 'allocations', 'trips', 'comparison', 'green']
let vite
let research
let mock
let baseline
let createPlanReport
let createPlanReportXlsx
let reportBlockReason
let reportFileName
let PlanReportPrint

before(async () => {
  vite = await createServer({
    configFile: false,
    envDir: false,
    appType: 'custom',
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  })
  const load = (path) => vite.ssrLoadModule(`/src/${path}`)
  const { getBaseControlResearchBundle } = await load('data/baseControlResearchAdapter.ts')
  const { MOCK_PLAN_DETAIL_RESPONSES } = await load('data/mockPlanningFixtures.ts')
  const { MOCK_F7_COMPARISONS } = await load('data/mockComparisonFixtures.ts')
  const { buildF6PlanBundle } = await load('utils/planningHelpers.ts')
  ;({ createPlanReport, reportBlockReason, reportFileName } = await load('utils/planReport.ts'))
  ;({ createPlanReportXlsx } = await load('utils/planReportXlsx.ts'))
  ;({ PlanReportPrint } = await load('components/results/PlanReportPrint.tsx'))
  research = getBaseControlResearchBundle().bundle
  mock = buildF6PlanBundle(MOCK_PLAN_DETAIL_RESPONSES.succeeded_shape, [], 'mock_ui_shape_only')
  baseline = MOCK_F7_COMPARISONS[mock.planId]
})

after(async () => {
  await vite?.close()
})

function workbookParts(report) {
  const bytes = Buffer.from(createPlanReportXlsx(report))
  const eocd = bytes.length - 22
  assert.equal(bytes.readUInt32LE(eocd), 0x06054b50)
  const entryCount = bytes.readUInt16LE(eocd + 10)
  let central = bytes.readUInt32LE(eocd + 16)
  const parts = new Map()
  for (let index = 0; index < entryCount; index += 1) {
    assert.equal(bytes.readUInt32LE(central), 0x02014b50)
    assert.equal(bytes.readUInt16LE(central + 10), 0)
    const length = bytes.readUInt32LE(central + 24)
    const nameLength = bytes.readUInt16LE(central + 28)
    const name = bytes.toString('utf8', central + 46, central + 46 + nameLength)
    const offset = bytes.readUInt32LE(central + 42)
    assert.equal(bytes.readUInt32LE(offset), 0x04034b50)
    const start = offset + 30 + bytes.readUInt16LE(offset + 26) + bytes.readUInt16LE(offset + 28)
    const contents = bytes.subarray(start, start + length)
    assert.equal(crc32(contents), bytes.readUInt32LE(central + 16), name)
    assert.equal(crc32(contents), bytes.readUInt32LE(offset + 14), name)
    parts.set(name, contents.toString('utf8'))
    central += 46 + nameLength + bytes.readUInt16LE(central + 30) + bytes.readUInt16LE(central + 32)
  }
  assert.equal(central, eocd)
  return parts
}

test('F13 creates a workbook with all BASE CONTROL allocations and source-backed totals and sailing times', () => {
  const before = structuredClone(research)
  const report = createPlanReport(research, sections, null, date)
  const parts = workbookParts(report)
  assert.match(parts.get('[Content_Types].xml'), /spreadsheetml\.sheet\.main\+xml/)
  const workbook = parts.get('xl/workbook.xml')
  assert.match(workbook, /Tổng quan.*Phân bổ lô hàng.*Chuyến sà lan.*Logistics xanh.*Nguồn và giả định/)
  assert.doesNotMatch(workbook, /So sánh phương án|Chi phí doanh nghiệp/)
  const overview = parts.get('xl/worksheets/sheet1.xml')
  for (const value of ['16', '25', '38', '9', '7', '152556800', '3000']) assert.ok(overview.includes(`<v>${value}</v>`))
  assert.match(overview, /OPTIMAL/)
  assert.match(overview, /Số vi phạm validator.*?<v>0<\/v>/)
  const allocations = parts.get('xl/worksheets/sheet2.xml')
  assert.equal((allocations.match(/<row /g) ?? []).length, 17)
  assert.match(allocations, /<autoFilter ref="A1:Q17"\/>/)
  assert.match(allocations, /ySplit="1" topLeftCell="A2"/)
  const trips = parts.get('xl/worksheets/sheet3.xml')
  assert.match(trips, /SYN_J1.*?<v>48<\/v>.*?<v>11<\/v>/)
  assert.match(trips, /SYN_J2.*?<v>48<\/v>.*?<v>4<\/v>/)
  assert.match(trips, /10:00.*24\/11\/2026/)
  assert.match(trips, /00:00.*25\/11\/2026/)
  assert.match(parts.get('xl/worksheets/sheet4.xml'), /<v>39\.47<\/v>/)
  const provenance = parts.get('xl/worksheets/sheet5.xml')
  assert.match(provenance, /RESEARCH · TV1 BASE CONTROL · SYNTHETIC/)
  assert.match(provenance, /logistics_ready=false/)
  assert.match(provenance, /Chưa có đối chứng tương thích/)
  assert.deepEqual(research, before)
})

test('F13 keeps all six evidence digests in the export and independently verifies the source bytes', () => {
  const report = createPlanReport(research, ['overview'], null, date)
  const sources = report.tables.find(({ id }) => id === 'sources')
  const root = new URL('../src/data/research/base-control/', import.meta.url)
  const evidenceNames = ['base-control-http-v1.json', 'base-control-milp-v1.json', 'f5_input.json', 'manifest.json', 'decision.json', 'validation.json']
  for (const name of evidenceNames) {
    const hash = createHash('sha256').update(readFileSync(new URL(name, root))).digest('hex')
    assert.equal(sources.rows.find((row) => row[0] === name)?.[2], hash, name)
  }
})

test('F13 preserves blanks, precise decimals and identifiers, with inert strings and an allowlist of fields', () => {
  const original = mock.allocations[0]
  const testPlan = {
    ...mock,
    secret: 'API_SECRET_TEST_ONLY',
    allocations: [{
      ...original, planId: mock.planId, shipmentId: '000123456789012345678',
      shipmentReferenceCode: '=1+1 <img data-test>', costVnd: '123456789012345678.123',
      co2eKg: '12.125', readyAt: null, routeId: null, privatePhoto: 'RAW_EIR_PRIVATE_VALUE',
    }],
  }
  const report = createPlanReport(testPlan, ['allocations', 'trips'], null, date)
  const parts = workbookParts(report)
  const allocations = parts.get('xl/worksheets/sheet1.xml')
  assert.match(allocations, /<c r="A2" t="inlineStr">.*=1\+1 &lt;img data-test&gt;/)
  assert.match(allocations, /<c r="B2" t="inlineStr">.*000123456789012345678/)
  assert.match(allocations, /<c r="N2" t="inlineStr">.*123456789012345678\.123/)
  assert.match(allocations, /<c r="O2" t="n"><v>12\.125<\/v>/)
  assert.match(allocations, /<c r="L2"\/>.*<c r="Q2"\/>/)
  assert.doesNotMatch(allocations, /<f[ >]|<hyperlink|<img/)
  const trip = parts.get('xl/worksheets/sheet2.xml')
  assert.match(trip, /<c r="E2"\/>.*<c r="F2"\/>/)
  assert.match(trip, /Chưa có ETD và ETA/)
  assert.doesNotMatch([...parts.entries()].flat().join(' '), /API_SECRET_TEST_ONLY|RAW_EIR_PRIVATE_VALUE|externalLinks|vbaProject/)
  const html = renderToStaticMarkup(createElement(PlanReportPrint, { report, onPrint: () => {} }))
  assert.match(html, /&lt;img data-test&gt;/)
  assert.doesNotMatch(html, /<img|API_SECRET_TEST_ONLY|RAW_EIR_PRIVATE_VALUE/)
})

test('F13 print view uses Vietnamese text, repeatable headers, and all fields for a long report', () => {
  const allocations = Array.from({ length: 121 }, (_, index) => ({
    ...mock.allocations[0], allocationId: `export-test-assignment-${index}`, shipmentId: `export-test-lot-${index}`,
    shipmentReferenceCode: `Lô xuất khẩu ${index}`,
  }))
  const report = createPlanReport({ ...mock, allocations }, ['allocations'], null, date)
  const html = renderToStaticMarkup(createElement(PlanReportPrint, { report, onPrint: () => {} }))
  assert.match(html, /@page \{ size: A4 landscape/)
  assert.match(html, /display: table-header-group/)
  assert.match(html, /break-inside: avoid/)
  assert.match(html, /In \/ Lưu PDF/)
  assert.match(html, /Phân bổ lô hàng · Phần 3/)
  assert.match(html, /Route ID/)
  assert.equal((html.match(/Lô xuất khẩu 120</g) ?? []).length, 3)
  assert.equal((html.match(/<thead>/g) ?? []).length, 4)
})

test('F13 separates Mock and Research, enables only verified baseline comparisons, and blocks out-of-scope exports', () => {
  const valid = createPlanReport(mock, ['overview', 'comparison'], baseline, date)
  assert.match(valid.source, /MOCK · SYNTHETIC/)
  assert.equal(valid.tables.find(({ id }) => id === 'comparison')?.rows.length, 3)
  const foreign = createPlanReport(mock, ['overview', 'comparison'], { ...baseline, planId: research.planId }, date)
  assert.ok(!foreign.tables.some(({ id }) => id === 'comparison'))
  assert.match(reportBlockReason(null), /Chọn một kế hoạch/)
  assert.match(reportBlockReason({ ...mock, dataOrigin: 'real_read_api' }), /Chờ TV5/)
  assert.match(reportBlockReason({ ...mock, solverStatus: 'INFEASIBLE' }), /chưa có kết quả/)
  assert.match(reportBlockReason(mock, 'truncated'), /Chưa đối chiếu/)
  assert.match(reportBlockReason({ ...mock, allocations: [...mock.allocations, mock.allocations[0]] }), /Chưa đối chiếu/)
  assert.throws(() => createPlanReport(mock, [], baseline, date), /Chọn ít nhất một nội dung/)
  assert.throws(() => createPlanReport(research, ['comparison'], baseline, date), /chưa có dữ liệu/)
  assert.match(reportFileName(research, date), /_RESEARCH_BASE_CONTROL_7a63ce5f-c901f1_2026-12-08$/)
  assert.equal(reportFileName({ ...mock, planId: 'private/client:name.txt' }, date), 'RedRiverBargeLink_MOCK_PLAN_2026-12-08')
})

test('F13 adds the export entry point to the real Results page and reports format and scope in the modal', async () => {
  const { ResultsPage } = await vite.ssrLoadModule('/src/pages/ResultsPage.tsx')
  const { PlanReportDialog } = await vite.ssrLoadModule('/src/components/results/PlanReportDialog.tsx')
  const { DataModeContext } = await vite.ssrLoadModule('/src/context/dataModeStore.ts')
  globalThis.window = { location: { hash: `#/results?source=research&planId=${research.planId}` } }
  const render = (element, dataMode = 'mock') => renderToStaticMarkup(createElement(
    DataModeContext.Provider, { value: { dataMode, mockSimulation: 'normal', mockVersion: 0 } }, element,
  ))
  try {
    assert.match(render(createElement(ResultsPage)), /class="btn btn--secondary">Xuất báo cáo<\/button>/)
    const modal = (bundle, dataMode) => render(createElement(PlanReportDialog, { bundle, allocationWarning: null, onClose: () => {} }), dataMode)
    const researchHtml = modal(research, 'mock')
    assert.match(researchHtml, /In \/ lưu PDF thủ công \(A4\)/)
    assert.match(researchHtml, /16 phân bổ của kế hoạch/)
    assert.match(researchHtml, /Chưa có đối chứng tương thích/)
    assert.match(modal({ ...research, dataOrigin: 'real_read_api' }, 'api'), /Xuất báo cáo chưa khả dụng/)
  } finally {
    delete globalThis.window
  }
})
