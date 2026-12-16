import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { after, before, test } from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'

let vite
let research
let mock
let buildF6TripCapacitySummaries
let resolveBargeCostTrip
let BargeCostAllocationPanel
let BargeCostTripDetails

before(async () => {
  vite = await createServer({
    configFile: false,
    envDir: false,
    appType: 'custom',
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  })
  const load = (path) => vite.ssrLoadModule(`/src/${path}`)
  const adapter = await load('data/baseControlResearchAdapter.ts')
  const { MOCK_PLAN_DETAIL_RESPONSES } = await load('data/mockPlanningFixtures.ts')
  const { buildF6PlanBundle } = await load('utils/planningHelpers.ts')
  ;({ buildF6TripCapacitySummaries } = await load('utils/resultsViewHelpers.ts'))
  ;({ resolveBargeCostTrip } = await load('utils/bargeCostAllocation.ts'))
  ;({ BargeCostAllocationPanel, BargeCostTripDetails } = await load('components/results/BargeCostAllocationPanel.tsx'))
  research = adapter.getBaseControlResearchBundle().bundle
  mock = buildF6PlanBundle(MOCK_PLAN_DETAIL_RESPONSES.succeeded_shape, [], 'mock_ui_shape_only')
})

after(async () => {
  await vite?.close()
})

function panel(bundle, tripSummaries = bundle ? buildF6TripCapacitySummaries(bundle) : []) {
  const dataMode = bundle?.dataOrigin === 'real_read_api' || !bundle ? 'api' : 'mock'
  return renderToStaticMarkup(createElement(BargeCostAllocationPanel, { bundle, dataMode, tripSummaries }))
}

function select(bundle, tripId, tripSummaries = buildF6TripCapacitySummaries(bundle)) {
  return resolveBargeCostTrip(bundle, tripSummaries, tripId)
}

function detailsHtml(details) {
  assert.equal(details.kind, 'ready')
  return renderToStaticMarkup(createElement(BargeCostTripDetails, { details }))
}

test('F9 selects one BASE CONTROL trip at a time, with a fresh unselected state', () => {
  const trips = buildF6TripCapacitySummaries(research)
  const initial = panel(research, trips)
  assert.match(initial, /TV1 BASE CONTROL · synthetic/)
  assert.match(initial, /Chọn chuyến sà lan/)
  assert.match(initial, /<option value="SYN_J1">SYN_J1<\/option>/)
  assert.match(initial, /<option value="SYN_J2">SYN_J2<\/option>/)
  assert.doesNotMatch(initial, /Chi phí cố định mở chuyến/)
  const first = select(research, 'SYN_J1', trips)
  const second = select(research, 'SYN_J2', trips)
  assert.deepEqual([first.usedTeu, first.capacityTeu, first.utilizationPercent], [11, 48, 22.9])
  assert.deepEqual([second.usedTeu, second.capacityTeu, second.utilizationPercent], [4, 48, 8.3])
  assert.match(detailsHtml(first), /11 TEU/)
  const secondHtml = detailsHtml(second)
  assert.match(secondHtml, /4 TEU/)
  assert.doesNotMatch(secondHtml, /SYN_J1|11 TEU|22\.9%/)
  assert.match(secondHtml, /10:00/)
  assert.match(secondHtml, /00:00.*25\/11\/2026/)
  assert.deepEqual(select(research, '', trips), { kind: 'unselected' })
})

test('F9 displays the exact BASE CONTROL fixed cost matched to the input and both outputs', () => {
  const root = new URL('../src/data/research/base-control/', import.meta.url)
  const read = (name) => JSON.parse(readFileSync(new URL(name, root), 'utf8'))
  const http = read('base-control-http-v1.json').response
  const milp = read('base-control-milp-v1.json')
  const input = read('f5_input.json')
  for (const { trip_id: id, cost_vnd: cost } of http.opened_trip_costs) {
    const details = select(research, id)
    assert.equal(details.openedFixedCostVnd, cost)
    assert.equal(cost, milp.opened_trip_costs.find(({ trip_id }) => trip_id === id).cost_vnd)
    assert.equal(cost, String(input.model.trips.find((trip) => trip.id === id).fixed_vnd))
    const html = detailsHtml(details)
    assert.match(html, /Chi phí cố định mở chuyến.*0 VND/)
    assert.match(html, /Chưa có phân bổ chi phí theo doanh nghiệp/)
    assert.match(html, /Đối chứng xe tải cùng phạm vi chi phí.*chưa được cung cấp/)
    assert.doesNotMatch(html, /152\.556\.800|<svg[^>]*role="img"|<table/)
  }
  assert.deepEqual(research.researchSummary.mismatches, [])
})

test('F9 fails closed on wrong plan, trip or source and never borrows BASE CONTROL for Mock or API', () => {
  const [researchTrip] = buildF6TripCapacitySummaries(research)
  const [mockTrip] = buildF6TripCapacitySummaries(mock)
  assert.equal(select(research, 'unlisted').kind, 'mismatch')
  assert.equal(select(research, researchTrip.tripId, [{ ...researchTrip, planId: mock.planId }]).kind, 'mismatch')
  assert.equal(select(research, researchTrip.tripId, [{ ...researchTrip, dataOrigin: mock.dataOrigin }]).kind, 'mismatch')
  assert.equal(select(research, researchTrip.tripId, [researchTrip, researchTrip]).kind, 'mismatch')
  assert.doesNotMatch(panel(mock, [mockTrip, researchTrip]), /SYN_J1/)
  const api = { ...mock, dataOrigin: 'real_read_api', researchSummary: research.researchSummary }
  assert.match(panel(api), /F9 API · BLOCKED/)
  assert.equal(select(api, mockTrip.tripId, [mockTrip]).kind, 'mismatch')
  assert.equal(select(api, mockTrip.tripId).openedFixedCostVnd, null)
})

test('F9 flags duplicate or foreign allocations and research inconsistencies', () => {
  const row = research.allocations.find((item) => item.bargeTripId === 'SYN_J1')
  const duplicate = { ...row, allocationId: 'duplicate-for-test', bargeTripId: 'SYN_J2' }
  assert.equal(select({ ...research, allocations: [...research.allocations, duplicate] }, 'SYN_J1').kind, 'mismatch')
  const foreign = { ...mock, allocations: mock.allocations.map((item) => ({ ...item, planId: research.planId })) }
  const [trip] = buildF6TripCapacitySummaries(mock)
  assert.equal(select(foreign, trip.tripId).kind, 'mismatch')
  const researchSummary = { ...research.researchSummary, mismatches: ['Opened cost differs across evidence'] }
  assert.equal(select({ ...research, researchSummary }, 'SYN_J1').kind, 'mismatch')
})

test('F9 preserves unknown TEU and cost, handles capacity zero and reports over-capacity', () => {
  const [mockTrip] = buildF6TripCapacitySummaries(mock)
  const missing = select(mock, mockTrip.tripId)
  assert.deepEqual([missing.usedTeu, missing.capacityTeu, missing.utilizationPercent, missing.openedFixedCostVnd], [2, null, null, null])
  const withoutTeu = { ...mock, allocations: mock.allocations.map((row) => ({ ...row, teuTotal: null })) }
  assert.equal(select(withoutTeu, mockTrip.tripId).usedTeu, null)
  const html = detailsHtml(missing)
  assert.doesNotMatch(html, /0 VND|NaN|Infinity|18\.350\.000/)
  assert.match(html, /Chưa có dữ liệu/)
  const zeroCapacity = select(mock, mockTrip.tripId, [{ ...mockTrip, capacityTeu: 0, usedTeu: 0 }])
  assert.equal(zeroCapacity.utilizationPercent, null)
  assert.match(detailsHtml(zeroCapacity), /0 TEU/)
  const tooHigh = select(mock, mockTrip.tripId, [{ ...mockTrip, capacityTeu: 4, usedTeu: 5, utilizationPercent: 125 }])
  assert.equal(tooHigh.utilizationPercent, null)
  assert.match(detailsHtml(tooHigh), /TEU phân bổ vượt sức chứa/)
  assert.doesNotMatch(detailsHtml(tooHigh), /125%/)
})

test('F9 supports no trips and a known empty trip without inferring an opened cost', () => {
  const noPlanHtml = panel(null)
  assert.match(noPlanHtml, /Chưa có kế hoạch để xem chi phí chuyến/)
  assert.match(noPlanHtml, /F9 API · BLOCKED/)
  assert.doesNotMatch(noPlanHtml, /<select/)
  const emptyPlan = { ...mock, allocations: [] }
  const noTripsHtml = panel(emptyPlan)
  assert.match(noTripsHtml, /Kế hoạch chưa có chuyến sà lan/)
  assert.doesNotMatch(noTripsHtml, /<select/)
  const allocations = research.allocations.filter((row) => row.bargeTripId !== 'SYN_J1')
  const tripUsages = research.researchSummary.tripUsages.map((trip) => trip.tripId === 'SYN_J1'
    ? { ...trip, usedTeu: 0, shipmentCount: 0, openedFixedCostVnd: null }
    : trip)
  const researchSummary = { ...research.researchSummary, tripUsages }
  const emptyTrip = select({ ...research, allocations, researchSummary }, 'SYN_J1')
  assert.deepEqual([emptyTrip.usedTeu, emptyTrip.utilizationPercent, emptyTrip.openedFixedCostVnd], [0, 0, null])
  assert.match(detailsHtml(emptyTrip), /Chuyến này chưa có lô hàng được phân bổ/)
})

test('F9 is reachable through the real F6 page for BASE CONTROL and data-mode mismatch blocks it', async () => {
  const { ResultsPage } = await vite.ssrLoadModule('/src/pages/ResultsPage.tsx')
  const { DataModeContext } = await vite.ssrLoadModule('/src/context/dataModeStore.ts')
  const { mockDataService } = await vite.ssrLoadModule('/src/services/mockDataService.ts')
  const { apiDataService } = await vite.ssrLoadModule('/src/services/apiDataService.ts')
  const hash = `#/results?source=research&planId=${research.planId}`
  globalThis.window = { location: { hash }, setTimeout, clearTimeout }
  const renderPage = (dataMode, dataService) => renderToStaticMarkup(createElement(
    DataModeContext.Provider,
    { value: { dataMode, dataService, mockSimulation: 'normal', mockVersion: 0 } },
    createElement(ResultsPage),
  ))
  try {
    assert.match(renderPage('mock', mockDataService), /F9 · Chia chi phí chuyến sà lan theo TEU/)
    const api = renderPage('api', apiDataService)
    assert.match(api, /Đường dẫn không khớp nguồn dữ liệu đang chọn/)
    assert.doesNotMatch(api, /F9 · Chia chi phí chuyến sà lan theo TEU/)
  } finally {
    delete globalThis.window
  }
})
