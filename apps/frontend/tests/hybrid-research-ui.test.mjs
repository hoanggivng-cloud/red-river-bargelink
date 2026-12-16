import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { after, before, test } from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'

let vite
let preview
let helpers
let load

before(async () => {
  vite = await createServer({
    configFile: false,
    envDir: false,
    appType: 'custom',
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  })
  load = (path) => vite.ssrLoadModule(`/src/${path}`)
  preview = (await load('data/hybridResearchPreview.ts')).getHybridResearchPreview()
  helpers = await load('utils/hybridResearch.ts')
})

after(async () => {
  await vite?.close()
})

const scenario = (id) => preview.scenarios.find((row) => row.scenarioId === id)
const escapeHash = (hash) => hash.replaceAll('&', '&amp;')

function withWindow(hash, run) {
  const calls = []
  const originalFetch = globalThis.fetch
  globalThis.window = { location: { hash }, addEventListener() {}, removeEventListener() {} }
  globalThis.fetch = (...args) => {
    calls.push(args)
    throw new Error('Hybrid research views must not call the network')
  }
  try {
    return run(calls)
  } finally {
    delete globalThis.window
    globalThis.fetch = originalFetch
  }
}

test('filters cover all 30 scenarios by tier, season and admission', () => {
  const { filterHybridScenarios, DEFAULT_HYBRID_FILTERS: all } = helpers
  assert.equal(filterHybridScenarios(preview.scenarios, all).length, 30)
  for (const tier of ['LOW', 'MEDIUM', 'HIGH']) {
    assert.equal(filterHybridScenarios(preview.scenarios, { ...all, tier }).length, 10)
  }
  assert.equal(filterHybridScenarios(preview.scenarios, { ...all, season: 'dry' }).length, 15)
  assert.equal(filterHybridScenarios(preview.scenarios, { ...all, season: 'wet' }).length, 15)
  assert.equal(filterHybridScenarios(preview.scenarios, { ...all, admission: 'ADMITTED' }).length, 19)
  assert.equal(filterHybridScenarios(preview.scenarios, { ...all, admission: 'REJECTED' }).length, 11)
  assert.deepEqual(
    filterHybridScenarios(preview.scenarios, { tier: 'MEDIUM', season: 'dry', admission: 'REJECTED' }).map((row) => row.scenarioId),
    ['HYB_MEDIUM_DRY_R4'],
  )
  assert.equal(filterHybridScenarios(preview.scenarios, { ...all, tier: 'HIGH', admission: 'ADMITTED' }).length, 0)
})

test('selection accepts only identifiers in the verified preview', () => {
  const { resolveHybridScenario } = helpers
  assert.equal(resolveHybridScenario(preview, 'HYB_LOW_WET_R2').scenarioId, 'HYB_LOW_WET_R2')
  for (const value of [null, '', 'HYB_LOW_WET_R6', '../HYB_LOW_WET_R2', 'TV1_BASE_CONTROL_APPROVED_20261124', 'hyb_low_wet_r2']) {
    assert.equal(resolveHybridScenario(preview, value), null)
  }
})

test('mode comparison uses the exact evidence values and differences', () => {
  const { compareHybridModes, formatSignedVnd, formatSignedKgCo2e, formatSignedPercent } = helpers
  const low = compareHybridModes(scenario('HYB_LOW_DRY_R1'))
  assert.equal(low.allModesIdentical, true)
  assert.deepEqual(low.rows.map((row) => row.evidence.totalCostVnd), ['125034200', '125034200', '125034200'])

  const medium = compareHybridModes(scenario('HYB_MEDIUM_WET_R3'))
  const [cheapest, balanced, green] = medium.rows
  assert.equal(cheapest.evidence.totalCostVnd, '287041000')
  assert.equal(cheapest.evidence.totalCo2eKg, '8184')
  assert.equal(balanced.identicalToCheapest, true)
  assert.equal(balanced.costDeltaVnd, '0')
  assert.equal(green.evidence.totalCostVnd, '290093500')
  assert.equal(green.evidence.totalCo2eKg, '8031')
  assert.equal(green.costDeltaVnd, '3052500')
  assert.equal(green.co2eDeltaKg, '-153')
  assert.equal(formatSignedVnd(green.costDeltaVnd), '+3.052.500 VND')
  assert.equal(formatSignedKgCo2e(green.co2eDeltaKg), '−153 kgCO₂e')
  assert.equal(formatSignedPercent(green.costDeltaPercent), '+1,06%')
  assert.equal(formatSignedPercent(green.co2eDeltaPercent), '−1,87%')
  assert.equal(green.abatementVndPerKg, '19951')
  assert.deepEqual(medium.lowestCostModes, ['cheapest', 'balanced'])
  assert.deepEqual(medium.lowestCo2eModes, ['green'])
  assert.equal(green.evidence.roadLots, 7)
  assert.equal(green.evidence.bargeLots, 19)
})

test('balanced equals cheapest in all 19 admitted scenarios and no difference is invented', () => {
  const comparisons = preview.scenarios.map(helpers.compareHybridModes).filter(Boolean)
  assert.equal(comparisons.length, 19)
  assert.ok(comparisons.every((row) => row.rows[1].identicalToCheapest))
  assert.equal(comparisons.filter((row) => !row.rows[2].identicalToCheapest).length, 8)
  for (const row of comparisons.filter((item) => item.allModesIdentical)) {
    assert.match(helpers.describeHybridTradeOff(row), /không có đánh đổi/)
  }
})

test('rejected scenarios have no comparison and keep the real reason', () => {
  for (const row of preview.scenarios.filter((item) => item.admission.status === 'REJECTED')) {
    assert.equal(helpers.compareHybridModes(row), null)
    assert.equal(row.admission.reason, 'conservative gross precheck failed')
  }
})

test('the research report is accurate and contains no allocation rows', async () => {
  const { buildHybridResearchReport } = helpers
  const { createPlanReportXlsx } = await load('utils/planReportXlsx.ts')
  const at = new Date('2026-12-12T03:00:00.000Z')
  const admitted = buildHybridResearchReport(preview, scenario('HYB_MEDIUM_WET_R3'), at)
  assert.equal(admitted.filename, 'bao-cao-nghien-cuu-hybrid-HYB_MEDIUM_WET_R3-2026-12-12')
  assert.deepEqual(admitted.tables.map((table) => table.id), ['hybrid-summary', 'hybrid-modes', 'hybrid-comparison', 'hybrid-provenance'])
  assert.match(admitted.warning, /không phải kế hoạch vận hành/)
  const summary = Object.fromEntries(admitted.tables[0].rows)
  assert.match(summary['Nhãn'], /OFFLINE VERIFIED RESEARCH/)
  assert.equal(summary['Seed'], 2026121118)
  assert.equal(summary['Admission TV1'], 'ADMITTED')
  assert.deepEqual(admitted.tables[1].rows.map((row) => [row[0], row[2].decimal, row[3].decimal]), [
    ['Chi phí thấp nhất', '287041000', '8184'],
    ['Cân bằng', '287041000', '8184'],
    ['Xanh nhất', '290093500', '8031'],
  ])
  const provenance = Object.fromEntries(admitted.tables[3].rows)
  assert.equal(provenance['Sẵn sàng vận hành'], 'Không (logistics_ready=false)')
  assert.match(provenance['Phân bổ chi tiết (F6)'], /Kết quả vận chuyển → Nghiên cứu Hybrid/)
  assert.ok(!JSON.stringify(admitted.tables).includes('HYB_MEDIUM_WET_R3_L0'))

  const rejected = buildHybridResearchReport(preview, scenario('HYB_HIGH_WET_R4'), at)
  assert.deepEqual(rejected.tables.map((table) => table.id), ['hybrid-summary', 'hybrid-modes', 'hybrid-provenance'])
  assert.equal(Object.fromEntries(rejected.tables[0].rows)['Admission TV1'], 'REJECTED · conservative gross precheck failed (TV1_ADMISSION_REJECTION)')
  assert.equal(Object.fromEntries(rejected.tables[1].rows)['Lý do thật'], 'conservative gross precheck failed')
  assert.doesNotMatch(JSON.stringify(rejected.tables), /VND"|125034200|BASE/)

  const bytes = createPlanReportXlsx(admitted)
  assert.equal(String.fromCharCode(bytes[0], bytes[1]), 'PK')
  const text = Buffer.from(bytes).toString('latin1')
  assert.ok(text.includes('xl/worksheets/sheet4.xml'))
  assert.ok(!text.includes('xl/worksheets/sheet5.xml'))
})

test('F6 Gantt stays unavailable without verified timing and states the timing contract', () => {
  const { HYBRID_SCHEDULE_AVAILABILITY } = helpers
  assert.equal(HYBRID_SCHEDULE_AVAILABILITY.ganttEligible, false)
  assert.equal(HYBRID_SCHEDULE_AVAILABILITY.title, 'Chưa có dữ liệu lịch trình được xác minh')
  assert.ok(HYBRID_SCHEDULE_AVAILABILITY.requiredContract.some((item) => item.startsWith('trips[]')))
  assert.ok(!JSON.stringify(preview).includes('assignment'))
})

test('the F5 explorer renders labels, metadata, mode results and the F6 notice without network calls', async () => {
  const { HybridScenarioExplorer } = await load('components/research/HybridScenarioExplorer.tsx')
  withWindow('#/planning?tab=hybrid&scenario=HYB_MEDIUM_WET_R3', (calls) => {
    const html = renderToStaticMarkup(createElement(HybridScenarioExplorer))
    assert.match(html, /OFFLINE VERIFIED RESEARCH/)
    assert.match(html, /Nghiên cứu offline đã kiểm chứng/)
    assert.match(html, /không gọi solver qua HTTP/)
    assert.equal((html.match(/>Xem</g) ?? []).length, 30)
    assert.match(html, /Đang hiển thị 30\/30 kịch bản/)
    assert.match(html, /2026121118/)
    assert.match(html, /287\.041\.000 VND/)
    assert.match(html, /290\.093\.500 VND/)
    assert.match(html, /8\.031 kgCO₂e/)
    assert.match(html, /Trùng lời giải chi phí thấp nhất/)
    assert.match(html, /Xem phân bổ chi tiết \(F6\)/)
    assert.match(html, /Báo cáo nghiên cứu/)
    assert.doesNotMatch(html, /\/plans/)
    assert.deepEqual(calls, [])
  })
  withWindow('#/planning?tab=hybrid&scenario=HYB_HIGH_DRY_R2', (calls) => {
    const html = renderToStaticMarkup(createElement(HybridScenarioExplorer))
    assert.match(html, /Kịch bản bị TV1 từ chối ở bước admission/)
    assert.match(html, /conservative gross precheck failed/)
    assert.doesNotMatch(html, /Kết quả theo mode<\/h3>/)
    assert.doesNotMatch(html, /So sánh 3 mode \(F7\)/)
    assert.match(html, /Không có phân bổ: kịch bản bị TV1 từ chối/)
    assert.doesNotMatch(html, /Xem phân bổ chi tiết/)
    assert.deepEqual(calls, [])
  })
  withWindow('#/planning?tab=hybrid&scenario=..%2FHYB_LOW_DRY_R1', () => {
    const html = renderToStaticMarkup(createElement(HybridScenarioExplorer))
    assert.match(html, /Mã kịch bản không có trong bộ đã kiểm chứng/)
    assert.doesNotMatch(html, /Báo cáo nghiên cứu/)
  })
})

test('the F7 route shows the Hybrid comparison only under view=hybrid and keeps the plan comparison', async () => {
  const { ComparisonPage } = await load('pages/ComparisonPage.tsx')
  const { DataModeContext } = await load('context/dataModeStore.ts')
  const render = () => renderToStaticMarkup(createElement(
    DataModeContext.Provider, { value: { dataMode: 'mock', mockVersion: 0, mockSimulation: 'normal' } }, createElement(ComparisonPage),
  ))
  withWindow(helpers.getHybridComparisonHash('HYB_MEDIUM_WET_R3'), (calls) => {
    const html = render()
    assert.match(html, /So sánh mode · Nghiên cứu Hybrid/)
    assert.match(html, /OFFLINE VERIFIED RESEARCH/)
    assert.match(html, /\+3\.052\.500 VND/)
    assert.match(html, /−153 kgCO₂e/)
    assert.match(html, /19\.951 VND\/kgCO₂e giảm được/)
    assert.doesNotMatch(html, /BASE CONTROL · 16 lô/)
    assert.deepEqual(calls, [])
  })
  withWindow(helpers.getHybridComparisonHash('HYB_HIGH_WET_R1'), () => {
    const html = render()
    assert.match(html, /conservative gross precheck failed/)
    assert.doesNotMatch(html, /Đánh đổi chi phí – phát thải/)
  })
  withWindow('#/comparison', () => {
    const html = render()
    assert.match(html, /So sánh phương án/)
    assert.match(html, />Nghiên cứu Hybrid</)
    assert.doesNotMatch(html, /So sánh mode · Nghiên cứu Hybrid/)
  })
})

test('Hybrid research code stays isolated from BASE CONTROL and from write APIs', () => {
  const files = [
    'src/utils/hybridResearch.ts',
    'src/data/hybridResearchPreview.ts',
    'src/data/hybridAllocationEvidence.ts',
    ...readdirSync(new URL('../src/components/research/', import.meta.url)).map((name) => `src/components/research/${name}`),
  ]
  for (const file of files) {
    const source = readFileSync(new URL(`../${file}`, import.meta.url), 'utf8')
    assert.doesNotMatch(source, /baseControlResearchAdapter|BASE_CONTROL_PLAN_ID/, file)
    assert.doesNotMatch(source, /\bfetch\(|dataService|\/api\/|method:\s*'(POST|PUT|PATCH|DELETE)'/, file)
  }
})
