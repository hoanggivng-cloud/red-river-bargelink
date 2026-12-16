import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { after, before, test } from 'node:test'
import { createServer } from 'vite'

const PLAN = '50000000-0000-4000-8000-000000000001'
const OTHER_PLAN = '50000000-0000-4000-8000-000000000002'
const SHIPMENT = '10000000-0000-4000-8000-000000000001'
const ALLOCATION = '20000000-0000-4000-8000-000000000001'
const TRIP = '30000000-0000-4000-8000-000000000001'
const DEPARTURE = '2026-11-24T03:00:00Z'
const ARRIVAL = '2026-11-24T17:00:00Z'
let vite
let results
let planning
let research
let nodeEvidence
let mock
let fixtures
let comparison
let formatDateTimeVn

before(async () => {
  globalThis.window = { setTimeout, clearTimeout }
  vite = await createServer({
    configFile: false,
    envDir: false,
    appType: 'custom',
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  })
  const load = (name) => vite.ssrLoadModule('/src/' + name + '.ts')
  const [adapter, nodes, mockService, planFixtures, formatters] = await Promise.all([
    load('data/baseControlResearchAdapter'),
    load('data/researchNodes'),
    load('services/mockDataService'),
    load('data/mockPlanningFixtures'),
    load('utils/formatters'),
  ])
  ;[results, planning, comparison] = await Promise.all([
    load('utils/resultsViewHelpers'),
    load('utils/planningHelpers'),
    load('utils/comparisonHelpers'),
  ])
  research = adapter.getBaseControlResearchBundle()
  nodeEvidence = nodes.TV2_RESEARCH_NODES
  mock = mockService
  fixtures = planFixtures.MOCK_PLAN_DETAIL_RESPONSES
  formatDateTimeVn = formatters.formatDateTimeVn
})

after(async () => {
  await vite?.close()
  delete globalThis.window
})

function apiPlan(modelEdits = {}) {
  return {
    id: PLAN,
    status: 'succeeded',
    objectiveMode: 'cheapest',
    riskBeta: '0.1',
    emissionLimitKg: null,
    windowStart: '2026-11-23T00:00:00Z',
    windowEnd: '2026-11-26T00:00:00Z',
    totalCostVnd: '1000000',
    totalCo2eKg: '100.000',
    inputSnapshot: {
      snapshotVersion: 'planning-input-snapshot.v1',
      uuidBindings: { shipments: { LOT: SHIPMENT }, trips: { SAILING: TRIP } },
      f5Input: {
        scenario_id: 'TEST_FIXTURE',
        data_status: 'synthetic',
        model: {
          shipments: [{
            id: 'LOT', n20: 1, n40: 2, park: 'KCN001', terminal: 'PORT001',
            ready_at: '2026-11-23T04:00:00Z', cutoff_at: '2026-11-25T04:00:00Z',
          }],
          trips: [{
            id: 'SAILING', icd: 'ICD001', terminal: 'PORT001',
            departure_at: DEPARTURE, arrival_at: ARRIVAL, capacity_teu: 10,
          }],
          ...modelEdits,
        },
      },
    },
    outputSnapshot: { plan_id: PLAN, solve_status: 'OPTIMAL' },
    assignments: [{
      id: ALLOCATION, shipmentId: SHIPMENT, mode: 'barge', bargeTripId: TRIP,
      costVnd: '1000000', co2eKg: '100.000', missProbability: '0.1',
    }],
  }
}

function sourceLocations() {
  return nodeEvidence.map((node, index) => ({
    ...node,
    nodeType: node.role === 'kcn' ? 'industrial_cluster'
      : node.role.startsWith('icd_') ? 'icd' : 'seaport',
    id: '40000000-0000-4000-8000-' + String(index + 1).padStart(12, '0'),
    sourceName: 'TEST catalogue fixture',
  }))
}

test('F6 uses frozen UUID bindings for both shipments and trips, including stored f5Input', () => {
  const plan = apiPlan()
  const misleadingLiveRow = { id: SHIPMENT, teuTotal: 99, containers20ft: 99 }
  const bundle = planning.buildF6PlanBundle(plan, [misleadingLiveRow], 'real_read_api')
  const [row] = bundle.allocations
  assert.equal(bundle.planId, PLAN)
  assert.equal(bundle.scenarioId, 'TEST_FIXTURE')
  assert.equal(bundle.domainDataStatus, 'synthetic')
  assert.deepEqual(
    [row.allocationId, row.shipmentId, row.bargeTripId, row.routeId],
    [ALLOCATION, SHIPMENT, TRIP, null],
  )
  assert.deepEqual([row.containers20ft, row.containers40ft, row.containerCount, row.teuTotal], [1, 2, 3, 5])
  assert.equal(row.bargeTripSummary.departureAt, DEPARTURE)
  assert.equal(row.intermediateNode.code, 'ICD001')
  assert.equal(row.bargeTripSummary.destinationNode.code, 'PORT001')
  assert.equal(row.shipmentMatchSource, 'plan_input_snapshot')
  const { f5Input, ...rest } = plan.inputSnapshot
  const envelope = { ...plan, inputSnapshot: { ...rest, f5_input: f5Input } }
  assert.deepEqual(planning.buildF6PlanBundle(envelope, [], 'real_read_api'), bundle)
})

test('F6 leaves orphaned and ambiguous bindings unknown and discards snapshots for other plans', () => {
  const plan = apiPlan()
  const missing = structuredClone(plan)
  delete missing.inputSnapshot.uuidBindings
  const wrongPlan = {
    ...plan,
    inputSnapshot: { ...plan.inputSnapshot, planId: OTHER_PLAN },
    outputSnapshot: { ...plan.outputSnapshot, plan_id: OTHER_PLAN },
  }
  const ambiguous = structuredClone(plan)
  const shipments = ambiguous.inputSnapshot.f5Input.model.shipments
  shipments.push({ ...shipments[0], id: 'COLLISION', n20: 3 })
  ambiguous.inputSnapshot.uuidBindings.shipments.COLLISION = SHIPMENT
  for (const candidate of [missing, wrongPlan, ambiguous]) {
    const result = planning.buildF6PlanBundle(
      candidate, [{ id: SHIPMENT, teuTotal: 77 }], 'real_read_api',
    )
    assert.equal(result.allocations[0].teuTotal, null)
    assert.equal(result.allocations[0].originNode, null)
    assert.equal(result.allocations[0].shipmentMatchSource, 'unmatched_null')
  }
  const result = planning.buildF6PlanBundle(wrongPlan, [], 'real_read_api')
  assert.equal(result.solverStatus, null)
  assert.equal(result.allocations[0].bargeTripSummary.departureAt, null)
})

test('F6 resolves exact location UUIDs and codes without substituting gates for berths', () => {
  const locations = sourceLocations()
  const origin = locations.find((loc) => loc.code === 'KCN001')
  const bundle = planning.buildF6PlanBundle(apiPlan(), [], 'real_read_api')
  const barge = { ...bundle.allocations[0], originNode: { id: origin.id, code: origin.id, name: origin.id } }
  const road = {
    ...barge, allocationId: 'ROAD', mode: 'truck', bargeTripId: null, bargeTripSummary: null,
  }
  const withTwo = { ...bundle, allocations: [barge, road] }
  const model = results.buildF6MapModel(withTwo, locations)
  assert.deepEqual(model.schematicLegs.map(({ fromCode, toCode }) => [fromCode, toCode]), [
    ['KCN001', 'ICD001_GATE'], ['ICD001_BERTH', 'PORT001_BERTH'],
    ['KCN001', 'PORT001_GATE'],
  ])
  // Same shipment ID intentionally exercises focus by Allocation ID rather than by lot label.
  assert.equal(results.selectFocusMapElements(model, barge, true).visibleLegs.length, 2)
  assert.equal(results.selectFocusMapElements(model, road, true).visibleLegs.length, 1)
  assert.equal(results.selectFocusMapElements(model, null, true).visibleNodes.length, locations.length)
  assert.equal(results.selectFocusMapElements(model, null, true).visibleLegs.length, 0)
  assert.equal(results.selectFocusMapElements(model, barge, false).visibleLegs.length, 0)

  const noBerths = results.buildF6MapModel(
    withTwo, locations.filter((loc) => !loc.code.endsWith('_BERTH')),
  )
  assert.deepEqual(noBerths.schematicLegs.map((leg) => leg.mode), ['road', 'road'])
  assert.equal(noBerths.endpointsByAllocationId.get(ALLOCATION).icdBerthCode, null)
  assert.equal(noBerths.endpointsByAllocationId.get(ALLOCATION).bargeDestCode, null)

  const explicitGateTrip = { ...barge.bargeTripSummary, originNode: {
    id: 'ICD001_GATE', code: 'ICD001_GATE', name: 'ICD gate',
  } }
  const gateModel = results.buildF6MapModel(
    { ...bundle, allocations: [{ ...barge, bargeTripSummary: explicitGateTrip }] },
    locations,
  )
  assert.equal(gateModel.endpointsByAllocationId.get(ALLOCATION).icdBerthCode, null)
  assert.equal(gateModel.schematicLegs.some((leg) => leg.mode === 'barge'), false)

  const badOrigin = { ...barge, originNode: { id: SHIPMENT, code: 'KCN001', name: 'Wrong ID' } }
  const missing = { ...badOrigin, intermediateNode: null, destinationNode: null, bargeTripSummary: null }
  const missingModel = results.buildF6MapModel({ ...bundle, allocations: [missing] }, locations)
  const focus = results.selectFocusMapElements(missingModel, missing, true)
  assert.equal(missingModel.endpointsByAllocationId.get(ALLOCATION).originCode, null)
  assert.equal(focus.visibleLegs.length, 0)
  assert.equal(focus.visibleNodes.length, locations.length)
})

test('F6 never borrows Research markers for Mock or missing API coordinates', () => {
  const api = planning.buildF6PlanBundle(apiPlan(), [], 'real_read_api')
  assert.equal(results.buildF6MapModel(api, []).nodes.length, 0)
  const roadOnlyNodes = sourceLocations().filter((node) => !node.code.endsWith('_BERTH'))
  const mockMap = results.buildF6MapModel({ ...api, dataOrigin: 'mock_ui_shape_only' }, roadOnlyNodes)
  assert.equal(mockMap.nodes.length, roadOnlyNodes.length)
  assert.equal(mockMap.schematicLegs.some((leg) => leg.mode === 'barge'), false)
  assert.ok(mockMap.nodes.every((node) => node.sourceName === 'TEST catalogue fixture'))
  const researchMap = results.buildF6MapModel(research.bundle, roadOnlyNodes)
  assert.equal(researchMap.nodes.length, 12)
  assert.ok(researchMap.nodes.every((node) => node.sourceName !== 'TEST catalogue fixture'))
  assert.equal(researchMap.geometryAvailable, false)
})

test('F6 keeps missing TEU and capacity unknown and separates schedule from shipment window', () => {
  const bundle = planning.buildF6PlanBundle(apiPlan(), [], 'real_read_api')
  const [row] = bundle.allocations
  const incomplete = {
    ...bundle,
    allocations: [row, { ...row, allocationId: 'UNKNOWN', shipmentId: 'UNKNOWN', teuTotal: null, containers40ft: null }],
  }
  const summary = results.computeF6PlanKpis(incomplete)
  assert.equal(summary.teuTotal, null)
  assert.equal(summary.containers40ft, null)
  assert.equal(summary.hasPartialContainerMetadata, true)
  const [trip] = results.buildF6TripCapacitySummaries(incomplete)
  assert.equal(trip.usedTeu, null)
  assert.equal(trip.utilizationPercent, null)
  assert.deepEqual(trip.shipmentIds, [SHIPMENT, 'UNKNOWN'])

  for (const capacityTeu of [null, 0]) {
    const variant = {
      ...bundle,
      allocations: [{ ...row, bargeTripSummary: { ...row.bargeTripSummary, capacityTeu, arrivalAt: null } }],
    }
    const [load] = results.buildF6TripCapacitySummaries(variant)
    assert.equal(load.capacityTeu, capacityTeu)
    assert.equal(load.usedTeu, 5)
    assert.equal(load.utilizationPercent, null)
    const gantt = results.buildF6GanttModel(variant, [load])
    assert.equal(gantt.scheduledBars.length, 0)
    assert.equal(gantt.unscheduledTrips[0].tripId, TRIP)
    assert.equal(gantt.shipmentWindows.length, 1)
  }
  for (const departureAt of [null, '2026-11-24T03:00:00', ARRIVAL]) {
    const gantt = results.buildF6GanttModel(bundle, [{ ...trip, departureAt }])
    assert.equal(gantt.scheduledBars.length, 0)
  }
  const zeroLoad = { ...bundle, allocations: [{ ...row, teuTotal: 0 }] }
  assert.equal(results.buildF6TripCapacitySummaries(zeroLoad)[0].utilizationPercent, 0)
})

test('F6 rejects contradictory snapshot totals and preserves explicit null TEU', () => {
  for (const teuTotal of [null, 9]) {
    const plan = apiPlan()
    const [shipment] = plan.inputSnapshot.f5Input.model.shipments
    Object.assign(shipment, { teuTotal, containerCount: 18 })
    const [row] = planning.buildF6PlanBundle(plan, [], 'real_read_api').allocations
    assert.equal(row.containers40ft, 2)
    assert.equal(row.containerCount, null)
    assert.equal(row.teuTotal, null)
  }
})

test('F6 viewport policy fits late-arriving data and new selection once', () => {
  let state = { initialized: false, selectionKey: null, fittedSelection: false }
  const step = (key, hasNodes, hasJourney) => {
    const decision = results.decideF6ViewportFit(state, key, hasNodes, hasJourney)
    state = decision.state
    return decision.fit
  }
  assert.equal(step(null, false, false), null)
  assert.equal(step(null, true, false), 'corridor')
  for (let rerender = 0; rerender < 5; rerender++) {
    assert.equal(step(null, true, false), null)
  }
  assert.equal(step('ROAD', true, true), 'journey')
  assert.equal(step('ROAD', true, true), null)
  assert.equal(step('BARGE', true, false), null)
  assert.equal(step('BARGE', true, true), 'journey')
  assert.equal(step('BARGE', false, false), null)
  assert.equal(step('BARGE', true, true), null)
  assert.equal(step(null, true, false), null)
  assert.equal(step('BARGE', true, true), 'journey')
})

test('BASE CONTROL keeps KPI and Gantt values from TV1 evidence', () => {
  const root = new URL('../src/data/research/base-control/', import.meta.url)
  const evidence = JSON.parse(readFileSync(new URL('base-control-http-v1.json', root), 'utf8'))
  const input = JSON.parse(readFileSync(new URL('f5_input.json', root), 'utf8'))
  const bundle = research.bundle
  const kpis = results.computeF6PlanKpis(bundle)
  assert.deepEqual(
    [kpis.shipmentCount, kpis.containerCount, kpis.teuTotal, kpis.roadCount, kpis.bargeCount],
    [16, 25, 38, 9, 7],
  )
  assert.equal(kpis.totalCostVnd, evidence.response.metrics.total_cost_vnd)
  assert.equal(kpis.totalCo2eKg, evidence.response.metrics.total_co2e_kg)
  assert.equal(bundle.solverStatus, 'OPTIMAL')
  assert.equal(bundle.researchSummary.validatorViolationsCount, 0)
  assert.deepEqual(bundle.researchSummary.mismatches, [])
  const trips = results.buildF6TripCapacitySummaries(bundle)
  assert.deepEqual(trips.map((trip) => [trip.tripId, trip.usedTeu, trip.capacityTeu, trip.utilizationPercent]), [
    ['SYN_J1', 11, 48, 22.9], ['SYN_J2', 4, 48, 8.3],
  ])
  const gantt = results.buildF6GanttModel(bundle, trips)
  assert.equal(gantt.scheduledBars.length, 2)
  assert.equal(gantt.unscheduledTrips.length, 0)
  assert.equal(gantt.shipmentWindows.length, 16)
  for (const { trip, startMs, endMs } of gantt.scheduledBars) {
    const source = input.model.trips.find((entry) => entry.id === trip.tripId)
    assert.equal(startMs, Date.parse(source.departure_at))
    assert.equal(endMs, Date.parse(source.arrival_at))
    assert.match(formatDateTimeVn(trip.departureAt), /10:00/)
    assert.match(formatDateTimeVn(trip.arrivalAt), /00:00.*25\/11\/2026/)
  }
  const map = results.buildF6MapModel(bundle, [])
  assert.equal(results.selectFocusMapElements(map, bundle.allocations.find((row) => row.mode === 'truck'), true).visibleLegs.length, 1)
  assert.equal(results.selectFocusMapElements(map, bundle.allocations.find((row) => row.mode === 'barge'), true).visibleLegs.length, 2)
})

test('F7 regression keeps Research MILP separate from the three Mock alternatives', async () => {
  const researchView = comparison.buildF7ComparisonBundle({
    f6Bundle: research.bundle, baselineResponse: null,
  })
  assert.equal(researchView.stateKind, 'optimal_only')
  assert.equal(researchView.optimal.teuTotal, 38)
  assert.equal(researchView.costVsAllTruck.deltaVnd, null)
  mock.resetMockStore()
  const mockPlan = fixtures.succeeded_shape
  const shipments = (await mock.mockDataService.listShipments({ page: 1, limit: 100 })).data
  const mockBundle = planning.buildF6PlanBundle(mockPlan, shipments, 'mock_ui_shape_only')
  const baselineResponse = await mock.mockDataService.getPlanComparisonBaselines(mockPlan.id)
  const mockView = comparison.buildF7ComparisonBundle({ f6Bundle: mockBundle, baselineResponse })
  assert.equal(mockView.stateKind, 'full_three_alternatives')
  assert.equal(mockView.dataOrigin, 'mock_ui_shape_only')
  assert.notEqual(mockView.planId, researchView.planId)
})

test('F6 keeps viewport stable when Focus Mode is off (selectionKey null)', () => {
  const first = results.decideF6ViewportFit(
    { initialized: false, selectionKey: null, fittedSelection: false },
    null,
    true,
    true,
  )
  assert.equal(first.fit, 'corridor')
  const afterClickWithoutFocus = results.decideF6ViewportFit(first.state, null, true, true)
  assert.equal(afterClickWithoutFocus.fit, null)
  const focusActivated = results.decideF6ViewportFit(afterClickWithoutFocus.state, 'plan:alloc-1', true, true)
  assert.equal(focusActivated.fit, 'journey')
  const focusRerender = results.decideF6ViewportFit(focusActivated.state, 'plan:alloc-1', true, true)
  assert.equal(focusRerender.fit, null)
})

test('F6 maps Mock 5002 MULTIMODAL (MOCK-SYN-KCN001-20) and ROAD (MOCK-SYN-KCN003-40) without borrowing Research', async () => {
  mock.resetMockStore()
  const locations = (await mock.mockDataService.listLocations({ page: 1, limit: 100 })).data
  const shipments = (await mock.mockDataService.listShipments({ page: 1, limit: 100 })).data
  const detail = await mock.mockDataService.getPlanDetail(fixtures.succeeded_shape.id)
  const bundle = planning.buildF6PlanBundle(detail, shipments, 'mock_ui_shape_only')
  const map = results.buildF6MapModel(bundle, locations)

  assert.equal(locations.length, 12)
  assert.equal(map.nodes.length, 12)

  const multimodal = bundle.allocations.find((row) => row.shipmentReferenceCode === 'MOCK-SYN-KCN001-20')
  const road = bundle.allocations.find((row) => row.shipmentReferenceCode === 'MOCK-SYN-KCN003-40')
  assert.ok(multimodal && road)

  assert.deepEqual(map.endpointsByAllocationId.get(multimodal.allocationId), {
    originCode: 'KCN001',
    truckDestCode: null,
    icdGateCode: 'ICD001_GATE',
    icdBerthCode: 'ICD001_BERTH',
    bargeDestCode: 'PORT001_BERTH',
  })
  const focusMultimodal = results.selectFocusMapElements(map, multimodal, true)
  assert.equal(focusMultimodal.isFocusActive, true)
  assert.deepEqual(
    focusMultimodal.visibleLegs.map((leg) => [leg.mode, leg.fromCode, leg.toCode, leg.tripId]),
    [
      ['road', 'KCN001', 'ICD001_GATE', '00000000-0000-4000-8000-000000007001'],
      ['barge', 'ICD001_BERTH', 'PORT001_BERTH', '00000000-0000-4000-8000-000000007001'],
    ],
  )
  assert.deepEqual(
    focusMultimodal.visibleNodes.map((node) => node.code).sort(),
    ['ICD001_BERTH', 'ICD001_GATE', 'KCN001', 'PORT001_BERTH'],
  )
  assert.equal(results.selectFocusMapElements(map, multimodal, false).visibleLegs.length, 0)

  const focusRoad = results.selectFocusMapElements(map, road, true)
  assert.deepEqual(
    focusRoad.visibleLegs.map((leg) => [leg.mode, leg.fromCode, leg.toCode]),
    [['road', 'KCN003', 'PORT001_GATE']],
  )

  const withoutBerths = results.buildF6MapModel(
    bundle,
    locations.filter((loc) => !loc.code.endsWith('_BERTH')),
  )
  assert.equal(withoutBerths.endpointsByAllocationId.get(multimodal.allocationId).icdBerthCode, null)
  assert.equal(withoutBerths.endpointsByAllocationId.get(multimodal.allocationId).bargeDestCode, null)
  assert.equal(results.selectFocusMapElements(withoutBerths, multimodal, true).visibleLegs.length, 1)
})
