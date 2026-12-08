import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'

const allDates = { fromDate: '', toDate: '' }
let vite
let research
let mock
let buildComparison
let buildF6PlanBundle
let mockFixtures
let mockComparisons
let readGreenPlan
let selectEmissionsWindows
let GreenLogisticsDashboard
let GreenEmissionsByWindow

before(async () => {
  vite = await createServer({
    configFile: false,
    envDir: false,
    appType: 'custom',
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  })
  const load = (path) => vite.ssrLoadModule(`/src/${path}`)
  const { getBaseControlResearchBundle } = await load('data/baseControlResearchAdapter.ts')
  ;({ MOCK_PLAN_DETAIL_RESPONSES: mockFixtures } = await load('data/mockPlanningFixtures.ts'))
  ;({ MOCK_F7_COMPARISONS: mockComparisons } = await load('data/mockComparisonFixtures.ts'))
  ;({ buildF6PlanBundle } = await load('utils/planningHelpers.ts'))
  ;({ buildF7ComparisonBundle: buildComparison } = await load('utils/comparisonHelpers.ts'))
  ;({ readGreenPlan, selectEmissionsWindows } = await load('utils/greenDashboard.ts'))
  ;({ GreenLogisticsDashboard, GreenEmissionsByWindow } = await load('components/comparison/GreenLogisticsDashboard.tsx'))
  research = getBaseControlResearchBundle().bundle
  mock = buildF6PlanBundle(mockFixtures.succeeded_shape, [], 'mock_ui_shape_only')
})

after(async () => {
  await vite?.close()
})

function compare(plan, baselineResponse = null) {
  return buildComparison({ f6Bundle: plan, baselineResponse })
}

function green(plan, baselineResponse = null) {
  return readGreenPlan(plan, compare(plan, baselineResponse))
}

function dashboard(plan, baselineResponse = null) {
  return renderToStaticMarkup(createElement(GreenLogisticsDashboard, { plan, comparison: compare(plan, baselineResponse) }))
}

test('F11 BASE CONTROL derives intensity and modal split by TEU from the selected snapshot', () => {
  const model = green(research)
  assert.deepEqual([model.totalTeu, model.co2eKg, model.totalCostVnd], [38, '3000', '152556800'])
  assert.equal(model.intensity.toFixed(2), '78.95')
  assert.deepEqual([model.split.roadTeu, model.split.multimodalTeu, model.split.sharePercent.toFixed(2)], [23, 15, '39.47'])
  assert.notEqual(model.split.sharePercent, (7 / 16) * 100)
  const html = dashboard(research)
  assert.match(html, /78,95 kgCO₂e\/TEU/)
  assert.match(html, /Đa phương thức 15 TEU \(39,47%\)/)
  assert.match(html, /Xe tải thẳng 23 TEU \(60,53%\)/)
  assert.match(html, /synthetic.*logistics_ready=false.*Validator 0 vi phạm/)
})

test('F11 keeps zero CO₂e distinct from missing metrics and handles zero, partial or invalid TEU', () => {
  const zeroEmissions = { ...mock, totalCo2eKg: '0' }
  assert.equal(green(zeroEmissions).intensity, 0)
  assert.match(dashboard(zeroEmissions), /0 kgCO₂e\/TEU/)
  const zeroTeu = { ...zeroEmissions, allocations: mock.allocations.map((row) => ({ ...row, teuTotal: 0 })) }
  assert.equal(green(zeroTeu).totalTeu, 0)
  assert.equal(green(zeroTeu).split, null)
  assert.equal(green(zeroTeu).intensity, null)
  for (const missing of [null, 'Infinity', '-10', 'abc']) {
    const plan = { ...mock, totalCo2eKg: missing }
    assert.equal(green(plan).co2eKg, null)
    assert.equal(green(plan).point, null)
    assert.equal(green(plan).intensity, null)
    assert.doesNotMatch(dashboard(plan), /NaN|Infinity/)
  }
  for (const teuTotal of [null, Infinity, -1]) {
    const plan = { ...mock, allocations: [{ ...mock.allocations[0], teuTotal }, ...mock.allocations.slice(1)] }
    assert.equal(green(plan).intensity, null)
    assert.equal(green(plan).split, null)
  }
})

test('F11 rejects mismatched plan or source and ambiguous allocations', () => {
  assert.equal(readGreenPlan(mock, compare(research)), null)
  const foreignSource = { ...compare(mock), dataOrigin: 'real_read_api' }
  assert.equal(readGreenPlan(mock, foreignSource), null)
  const duplicate = { ...mock, allocations: [...mock.allocations, mock.allocations[0]] }
  assert.equal(green(duplicate).split, null)
  const foreign = { ...mock, allocations: [{ ...mock.allocations[0], planId: research.planId }, ...mock.allocations.slice(1)] }
  assert.equal(green(foreign).intensity, null)
  const researchMismatch = { ...research, researchSummary: { ...research.researchSummary, mismatches: ['test inconsistency'] } }
  assert.equal(green(researchMismatch), null)
})

test('F11 one BASE CONTROL window and one actual point do not imply a trend or a Pareto frontier', () => {
  const model = green(research)
  assert.equal(selectEmissionsWindows([model.window], model.window, allDates).windows.length, 1)
  const html = dashboard(research)
  assert.match(html, /Có một cửa sổ có số liệu\. Chưa đủ dữ liệu đánh giá xu hướng/)
  assert.match(html, /Một nghiệm hiện có\. Chưa đủ nghiệm cùng snapshot/)
  assert.equal((html.match(/<circle[^>]*tabindex="0"/g) ?? []).length, 1)
  assert.match(html, /152\.556\.800 VND · 3\.000 kgCO₂e · OPTIMAL/)
  assert.match(html, /CO₂e so với All-Truck<\/th><td>Chưa đủ dữ liệu/)
  assert.match(html, /CO₂e so với Heuristic<\/th><td>Chưa đủ dữ liệu/)
})

test('F11 can display distinct compatible reported windows and excludes overlapping or duplicate runs', () => {
  const window = green(mock).window
  const first = { ...window, planId: 'f11-test-week-one', windowStart: '2026-11-02T00:00:00+07:00', windowEnd: '2026-11-08T00:00:00+07:00', co2eKg: '0' }
  const second = { ...window, planId: 'f11-test-week-two', windowStart: '2026-11-09T00:00:00+07:00', windowEnd: '2026-11-15T00:00:00+07:00', co2eKg: '500' }
  const otherSource = { ...first, dataOrigin: 'real_read_api' }
  assert.deepEqual(selectEmissionsWindows([second, first, otherSource], window, allDates).windows, [first, second])
  const html = renderToStaticMarkup(createElement(GreenEmissionsByWindow, { windows: [first, second], scope: window }))
  assert.match(html, /02\/11\/2026/)
  assert.match(html, /09\/11\/2026/)
  assert.match(html, /0 kgCO₂e/)
  assert.match(html, /500 kgCO₂e/)
  assert.deepEqual(selectEmissionsWindows([first, second], window, { fromDate: '2026-11-03', toDate: '2026-11-16' }).windows, [second])
  assert.equal(selectEmissionsWindows([first], window, { fromDate: '2026-11-10', toDate: '2026-11-01' }).invalidRange, true)
  const duplicateRun = { ...first, planId: 'f11-test-run-two' }
  const result = selectEmissionsWindows([first, duplicateRun, second], window, allDates)
  assert.equal(result.conflicts, true)
  assert.deepEqual(result.windows, [second])
  assert.deepEqual(selectEmissionsWindows([first, first], window, allDates).windows, [])
})

test('F11 ignores unverified sweep points and unsuitable baselines and falls back to the selected-plan point', () => {
  const baseline = mockComparisons[mock.planId]
  assert.ok(baseline)
  const mismatched = { ...baseline, planId: 'different-plan', paretoFrontierPoints: [
    { objectiveMode: 'green', label: 'Khác snapshot', totalCostVnd: '12345678999', totalCo2eKg: '200' },
  ] }
  const html = dashboard(mock, mismatched)
  assert.equal((html.match(/<circle[^>]*tabindex="0"/g) ?? []).length, 1)
  assert.doesNotMatch(html, /Khác snapshot|12\.345\.678\.999/)
  assert.match(html, /CO₂e so với All-Truck<\/th><td>Chưa đủ dữ liệu/)
  const unverifiedSamePlan = { ...baseline, paretoFrontierPoints: mismatched.paretoFrontierPoints }
  const samePlanHtml = dashboard(mock, unverifiedSamePlan)
  assert.equal((samePlanHtml.match(/<circle[^>]*tabindex="0"/g) ?? []).length, 1)
  assert.doesNotMatch(samePlanHtml, /Khác snapshot|12\.345\.678\.999/)
  assert.notEqual(compare(mock, baseline).co2eVsAllTruck.percent, null)
})

test('F11 omits scatter points and emissions metrics for pending and infeasible plans', () => {
  for (const scenario of ['infeasible_shape', 'queued_to_running']) {
    const plan = buildF6PlanBundle(mockFixtures[scenario], [], 'mock_ui_shape_only')
    assert.equal(green(plan).point, null)
    assert.equal(green(plan).co2eKg, null)
    assert.doesNotMatch(dashboard(plan), /Một nghiệm kế hoạch trên trục/)
  }
})

test('the shared Comparison route preserves plan/source for the F7 and F11 tabs and blocks a foreign source', async () => {
  const { ComparisonPage } = await vite.ssrLoadModule('/src/pages/ComparisonPage.tsx')
  const { DataModeContext } = await vite.ssrLoadModule('/src/context/dataModeStore.ts')
  const { getComparisonHash } = await vite.ssrLoadModule('/src/config/navigation.ts')
  const baseHash = getComparisonHash(research.planId, 'research')
  const greenHash = getComparisonHash(research.planId, 'research', 'green')
  globalThis.window = { location: { hash: greenHash } }
  const renderPage = (dataMode) => renderToStaticMarkup(createElement(
    DataModeContext.Provider, { value: { dataMode, mockVersion: 0, mockSimulation: 'normal' } }, createElement(ComparisonPage),
  ))
  try {
    const f11 = renderPage('mock')
    assert.match(f11, /Dashboard logistics xanh/)
    assert.ok(f11.includes(`href="${baseHash.replaceAll('&', '&amp;')}"`))
    assert.doesNotMatch(f11, /D\. Bảng đối chiếu chỉ tiêu chi tiết/)
    const wrongSource = renderPage('api')
    assert.match(wrongSource, /Đường dẫn không khớp nguồn/)
    assert.doesNotMatch(wrongSource, /78,95|3\.000 kgCO₂e/)
    window.location.hash = baseHash
    const f7 = renderPage('mock')
    assert.match(f7, /D\. Bảng đối chiếu chỉ tiêu chi tiết/)
    assert.ok(f7.includes(`href="${greenHash.replaceAll('&', '&amp;')}"`))
  } finally {
    delete globalThis.window
  }
})
