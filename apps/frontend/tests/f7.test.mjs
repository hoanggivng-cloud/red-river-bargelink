import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { after, before, test } from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'

let server
let f7
let request
let navigation
let research
let baseline
let plan
let mockBundle
let buildF6PlanBundle
let ComparisonCharts

before(async () => {
  globalThis.window = { setTimeout, clearTimeout }
  server = await createServer({
    configFile: false,
    envDir: false,
    appType: 'custom',
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  })
  const load = (path) => server.ssrLoadModule('/src/' + path)
  const modules = await Promise.all([
    load('utils/comparisonHelpers.ts'),
    load('utils/comparisonPlanRequest.ts'),
    load('config/navigation.ts'),
    load('utils/planningHelpers.ts'),
    load('data/mockPlanningFixtures.ts'),
    load('data/mockComparisonFixtures.ts'),
    load('data/baseControlResearchAdapter.ts'),
    load('components/comparison/ComparisonCharts.tsx'),
  ])
  f7 = modules[0]
  request = modules[1]
  navigation = modules[2]
  buildF6PlanBundle = modules[3].buildF6PlanBundle
  plan = modules[4].MOCK_PLAN_DETAIL_RESPONSES.succeeded_shape
  baseline = modules[5].MOCK_F7_COMPARISONS[plan.id]
  research = modules[6].getBaseControlResearchBundle().bundle
  ComparisonCharts = modules[7].ComparisonCharts
  mockBundle = buildF6PlanBundle(plan, [], 'mock_ui_shape_only')
})

after(async () => {
  await server?.close()
  delete globalThis.window
})

function comparison(baselines = baseline, f6Bundle = mockBundle, extra = {}) {
  return f7.buildF7ComparisonBundle({ f6Bundle, baselineResponse: baselines, ...extra })
}

function withTruck(changes) {
  return { ...baseline, allTruck: { ...baseline.allTruck, ...changes } }
}

test('F7 shows three verified Mock alternatives and computes reduction from the baseline', () => {
  const view = comparison()
  assert.equal(view.stateKind, 'full_three_alternatives')
  assert.deepEqual([view.optimal.availability, view.allTruck.availability, view.heuristic.availability],
    ['available', 'available', 'available'])
  assert.deepEqual([view.costVsAllTruck.deltaVnd, view.costVsAllTruck.percent], ['4200000', 18.6])
  assert.deepEqual([view.costVsHeuristic.deltaVnd, view.costVsHeuristic.percent], ['1750000', 8.7])
  assert.deepEqual([view.co2eVsAllTruck.delta, view.co2eVsAllTruck.percent], ['180', 33.3])
  assert.deepEqual([view.co2eVsHeuristic.delta, view.co2eVsHeuristic.percent], ['30', 7.7])
  assert.match(f7.formatCostDifference(view.costVsAllTruck), /^Giảm /)
  assert.equal(view.optimal.multimodalShipmentSharePercent, 50)
  assert.equal(view.optimal.waterwayTeuSharePercent, 33.3)
  assert.equal(view.heuristic.waterwayTeuSharePercent, 66.7)
  assert.ok(view.assumptions.length > 0)
})

test('F7 rejects wrong Plan ID, origin, data label and mismatched alternative identity', () => {
  for (const updates of [
    { planId: 'another-plan' }, { origin: 'real_read_api' }, { domainDataStatus: 'real' },
  ]) {
    const view = comparison({ ...baseline, ...updates, assumptions: ['Different scope claim'] })
    assert.equal(view.allTruck.availability, 'incompatible_scope')
    assert.equal(view.heuristic.availability, 'incompatible_scope')
    assert.equal(view.costVsAllTruck.deltaVnd, null)
    assert.equal(view.co2eVsHeuristic.delta, null)
    assert.deepEqual(view.assumptions, [])
  }
  for (const changes of [{ scopePlanId: 'another-plan' }, { key: 'heuristic' }]) {
    const view = comparison(withTruck(changes))
    assert.equal(view.allTruck.key, 'all_truck')
    assert.equal(view.allTruck.availability, 'incompatible_scope')
    assert.equal(view.heuristic.availability, 'available')
    assert.equal(view.stateKind, 'partial_baselines')
  }
})

test('F7 checks identity of shipments, snapshot, version, window, assumptions and units', () => {
  const scope = baseline.allTruck.scope
  const incompatible = [
    { shipmentIds: ['another-shipment', scope.shipmentIds[1]] },
    { shipmentIds: [scope.shipmentIds[0], scope.shipmentIds[0]] },
    { inputSnapshotId: 'another-snapshot' },
    { dataVersion: 'another-version' },
    { windowStart: '2026-11-24T00:00:00.000Z' },
    { assumptionsId: 'another-assumptions-set' },
    { metricDefinitions: { ...scope.metricDefinitions, costUnit: 'USD' } },
    { metricDefinitions: { ...scope.metricDefinitions, co2e: 'another-co2e-boundary' } },
  ]
  for (const patch of incompatible) {
    const view = comparison(withTruck({ scope: { ...scope, ...patch } }))
    assert.equal(view.allTruck.availability, 'incompatible_scope', JSON.stringify(patch))
    assert.equal(view.allTruck.totalCostVnd, null)
    assert.equal(view.co2eVsAllTruck.delta, null)
  }
  for (const response of [withTruck({ scope: null }), withTruck({ scopePlanId: null })]) {
    assert.equal(comparison(response).allTruck.availability, 'unverified_scope')
  }
  const reversed = { ...scope, shipmentIds: [...scope.shipmentIds].reverse() }
  assert.equal(comparison(withTruck({ scope: reversed })).allTruck.availability, 'available')
  assert.equal(comparison(baseline, { ...mockBundle, comparisonScope: null }).allTruck.availability, 'unverified_scope')
  const liveEdit = [{ id: scope.shipmentIds[0], teuTotal: 199, containers20ft: 199 }]
  assert.deepEqual(buildF6PlanBundle(plan, liveEdit, 'mock_ui_shape_only').allocations, mockBundle.allocations)
})

test('F7 handles zero, absent, equality, increase and decrease for both metrics', () => {
  const zero = comparison(withTruck({ totalCostVnd: '0', totalCo2eKg: '0.000' }))
  assert.deepEqual([zero.costVsAllTruck.deltaVnd, zero.costVsAllTruck.percent, zero.costVsAllTruck.zeroBaseline],
    ['-18350000', null, true])
  assert.deepEqual([zero.co2eVsAllTruck.delta, zero.co2eVsAllTruck.percent, zero.co2eVsAllTruck.zeroBaseline],
    ['-360', null, true])
  assert.match(f7.formatCostDifference(zero.costVsAllTruck), /^Tăng .*đối chứng = 0/)
  assert.match(f7.formatCo2eDifference(zero.co2eVsAllTruck), /^Tăng .*đối chứng = 0/)

  const missing = comparison(withTruck({ totalCostVnd: null, totalCo2eKg: null }))
  assert.equal(missing.costVsAllTruck.deltaVnd, null)
  assert.equal(missing.co2eVsAllTruck.delta, null)
  assert.equal(missing.co2eVsAllTruck.zeroBaseline, false)
  assert.match(f7.formatCo2eDifference(missing.co2eVsAllTruck), /^Chưa đủ/)

  const tied = comparison(withTruck({ totalCostVnd: '18350000', totalCo2eKg: '360.000' }))
  assert.deepEqual([tied.costVsAllTruck.percent, tied.co2eVsAllTruck.percent], [0, 0])
  assert.match(f7.formatCostDifference(tied.costVsAllTruck), /^Bằng nhau/)
  const higher = comparison(withTruck({ totalCostVnd: '10000000', totalCo2eKg: '300.000' }))
  assert.deepEqual([higher.costVsAllTruck.percent, higher.co2eVsAllTruck.percent], [-83.5, -20])
  assert.match(f7.formatCo2eDifference(higher.co2eVsAllTruck), /^Tăng /)
})

test('F7 refuses invalid input and preserves exact VND and thousandth-kg deltas', () => {
  for (const invalid of [undefined, NaN, Infinity, 'NaN', 'Infinity', '-1', '1e3', '', '1/3']) {
    const view = comparison(withTruck({ totalCostVnd: invalid, totalCo2eKg: invalid }))
    assert.equal(view.allTruck.totalCostVnd, null)
    assert.equal(view.allTruck.totalCo2eKg, null)
    assert.equal(view.costVsAllTruck.comparable, false)
    assert.equal(view.co2eVsAllTruck.comparable, false)
  }
  const exact = comparison(withTruck({
    totalCostVnd: '999999999999999999', totalCo2eKg: '999999999999999.999',
  }), { ...mockBundle, totalCostVnd: '999999999999999998', totalCo2eKg: '999999999999999.998' })
  assert.equal(exact.costVsAllTruck.deltaVnd, '1')
  assert.equal(exact.co2eVsAllTruck.delta, '0.001')
  assert.match(f7.formatCo2eDifference(exact.co2eVsAllTruck), /0,001 kgCO₂e/)
  const excessivePrecision = comparison(withTruck({ totalCostVnd: '1.25', totalCo2eKg: '0.0001' }))
  assert.equal(excessivePrecision.costVsAllTruck.deltaVnd, null)
  assert.equal(excessivePrecision.co2eVsAllTruck.delta, null)
})

test('F7 distinguishes missing baselines, infeasible alternatives and pending plans', () => {
  for (const key of ['allTruck', 'heuristic']) {
    const view = comparison({ ...baseline, [key]: null })
    assert.equal(view.stateKind, 'partial_baselines')
    assert.equal(view[key].availability, 'missing_baseline')
  }
  assert.equal(comparison(null).stateKind, 'optimal_only')
  const infeasibleAlt = comparison(withTruck({ availability: 'infeasible', isFeasible: false }))
  assert.equal(infeasibleAlt.allTruck.totalCostVnd, null)
  assert.equal(infeasibleAlt.costVsAllTruck.comparable, false)
  const invalidValidator = comparison(withTruck({ validatorViolationsCount: 1 }))
  assert.equal(invalidValidator.allTruck.availability, 'infeasible')
  assert.equal(invalidValidator.co2eVsAllTruck.comparable, false)
  const infeasible = comparison(baseline, { ...mockBundle, planStatus: 'infeasible', solverStatus: 'INFEASIBLE' })
  assert.equal(infeasible.stateKind, 'optimal_infeasible')
  assert.equal(infeasible.optimal.totalCo2eKg, null)
  assert.equal(infeasible.costVsAllTruck.deltaVnd, null)
  const pending = comparison(baseline, { ...mockBundle, planStatus: 'running' })
  assert.equal(pending.stateKind, 'optimal_pending')
  assert.equal(pending.optimal.shipmentCount, null)
  assert.equal(pending.optimal.totalCostVnd, null)
  const api = comparison(null, { ...mockBundle, dataOrigin: 'real_read_api', comparisonScope: null },
    { apiBaselineNotImplemented: true })
  assert.equal(api.allTruck.availability, 'api_not_implemented')
  assert.equal(api.co2eVsAllTruck.delta, null)
})

test('F7 exposes only coherent transport breakdowns and waits for approved time, risk and Pareto', () => {
  const view = comparison({
    ...withTruck({
      roadTeu: 7,
      aggregateTransitHours: 23,
      aggregateMissRisk: '0.15',
    }),
    paretoFrontierPoints: [
      { objectiveMode: 'cheapest', totalCostVnd: '1', totalCo2eKg: '5' },
      { objectiveMode: 'green', totalCostVnd: '2', totalCo2eKg: '3' },
    ],
  })
  assert.equal(view.allTruck.teuTotal, 6)
  assert.equal(view.allTruck.roadTeu, null)
  assert.equal(view.allTruck.waterwayTeuSharePercent, null)
  assert.equal(view.allTruck.aggregateTransitHours, null)
  assert.equal(view.allTruck.aggregateMissRisk, null)
  assert.equal(view.f11Summary.paretoStatus, 'awaiting_multi_objective_tv1')
  const partial = {
    ...mockBundle,
    allocations: [{ ...mockBundle.allocations[0], teuTotal: null }, ...mockBundle.allocations.slice(1)],
  }
  const missingTeu = comparison(null, partial)
  assert.equal(missingTeu.optimal.teuTotal, null)
  assert.equal(missingTeu.f11Summary.waterwayTeuSharePercent, null)
  assert.equal(missingTeu.optimal.multimodalShipmentSharePercent, 50)
})

test('F7 BASE CONTROL preserves baseline absence, KPI and provenance against evidence', () => {
  const root = new URL('../src/data/research/base-control/', import.meta.url)
  const bytes = readFileSync(new URL('PROVENANCE.md', root), 'utf8').toLowerCase()
  for (const filename of [
    'base-control-http-v1.json', 'base-control-milp-v1.json', 'decision.json', 'f5_input.json',
    'manifest.json', 'validation.json',
  ]) {
    const digest = createHash('sha256').update(readFileSync(new URL(filename, root))).digest('hex')
    assert.ok(bytes.includes(digest), filename)
  }
  const view = comparison(baseline, research)
  assert.equal(view.dataOrigin, 'research_base_control')
  assert.equal(view.domainDataStatus, 'synthetic')
  assert.equal(research.researchSummary.logisticsReady, false)
  assert.equal(view.stateKind, 'optimal_only')
  assert.equal(view.allTruck.availability, 'missing_baseline')
  assert.equal(view.heuristic.availability, 'missing_baseline')
  assert.equal(view.co2eVsAllTruck.percent, null)
  assert.equal(view.costVsHeuristic.deltaVnd, null)
  assert.deepEqual(
    [view.shipmentCount, view.containerCount, view.teuTotal, view.optimal.roadShipmentCount,
      view.optimal.multimodalShipmentCount, view.optimal.totalCostVnd, view.optimal.totalCo2eKg,
      view.solverStatus, view.optimal.validatorViolationsCount],
    [16, 25, 38, 9, 7, '152556800', '3000', 'OPTIMAL', 0],
  )
})

test('F6/F7 links preserve source and keep explicit foreign plans out of the active mode', () => {
  for (const [source, mode, planId] of [
    ['mock', 'mock', plan.id], ['api', 'api', 'api-plan'], ['research', 'mock', research.planId],
  ]) {
    const details = navigation.getResultsHash(planId, source)
    const idFromF6 = navigation.getHashQueryParam(details, 'planId')
    const sourceFromF6 = navigation.getHashQueryParam(details, 'source')
    const comparisonHash = navigation.getComparisonHash(idFromF6, sourceFromF6)
    const selection = request.readComparisonSelection(comparisonHash)
    assert.equal(selection.planId, planId)
    assert.equal(selection.source, source)
    const target = request.resolveComparisonTarget(selection, mode, research.planId, 'fallback')
    assert.equal(target.blocked, false)
    assert.equal(target.research, source === 'research')
    assert.equal(target.planId, source === 'research' ? '' : planId)
    assert.equal(request.resolveComparisonTarget(selection, mode === 'api' ? 'mock' : 'api',
      research.planId, 'fallback').blocked, true)
  }
  const wrongResearch = request.readComparisonSelection(navigation.getComparisonHash('another-plan', 'research'))
  assert.equal(request.resolveComparisonTarget(wrongResearch, 'mock', research.planId, plan.id).blocked, true)
})

test('F7 ignores late detail and baseline responses and distinguishes API failure from missing data', async () => {
  let resolveDetail
  const lateDetail = new Promise((resolve) => { resolveDetail = resolve })
  const firstController = new AbortController()
  let baselineCalls = 0
  const detailPending = request.loadComparisonPlan({
    getPlanDetail: () => lateDetail,
    getPlanComparisonBaselines: async () => { baselineCalls++; return baseline },
  }, plan.id, firstController.signal)
  firstController.abort()
  resolveDetail(plan)
  await assert.rejects(detailPending, { name: 'AbortError' })
  assert.equal(baselineCalls, 0)

  let resolveBaseline
  const lateBaseline = new Promise((resolve) => { resolveBaseline = resolve })
  const secondController = new AbortController()
  const baselinePending = request.loadComparisonPlan({
    getPlanDetail: async () => plan,
    getPlanComparisonBaselines: () => lateBaseline,
  }, plan.id, secondController.signal)
  await Promise.resolve()
  secondController.abort()
  const newer = await request.loadComparisonPlan({
    getPlanDetail: async () => ({ ...plan, id: 'new' }),
    getPlanComparisonBaselines: async () => null,
  }, 'new', new AbortController().signal)
  resolveBaseline(baseline)
  assert.equal(newer.detail.id, 'new')
  await assert.rejects(baselinePending, { name: 'AbortError' })
  await assert.rejects(request.loadComparisonPlan({
    getPlanDetail: async () => ({ ...plan, id: 'wrong' }),
    getPlanComparisonBaselines: async () => baseline,
  }, plan.id, new AbortController().signal), { kind: 'response' })
  const outage = await request.loadComparisonPlan({
    getPlanDetail: async () => plan,
    getPlanComparisonBaselines: async () => { throw Error('Offline') },
  }, plan.id, new AbortController().signal)
  assert.equal(outage.baselineResponse, null)
  assert.equal(outage.apiBaselineNotImplemented, false)
  assert.equal(outage.apiBaselineNotice, 'Offline')
})

test('F7 chart renders unavailable data without a bar and handles genuine zero', () => {
  const available = renderToStaticMarkup(createElement(ComparisonCharts, { bundle: comparison() }))
  const researchOnly = renderToStaticMarkup(
    createElement(ComparisonCharts, { bundle: comparison(null, research) }),
  )
  const zero = renderToStaticMarkup(createElement(ComparisonCharts, {
    bundle: comparison(withTruck({ totalCostVnd: '0', totalCo2eKg: '0' })),
  }))
  assert.equal((available.match(/<rect\b/g) ?? []).length, 6)
  assert.equal((researchOnly.match(/<rect\b/g) ?? []).length, 2)
  assert.equal((zero.match(/<rect\b/g) ?? []).length, 4)
  assert.match(zero, /\b0 VND\b/)
  assert.doesNotMatch(zero, /(?:NaN|Infinity)%/)
})

test('F7 preserves verified All-Truck reference for Mock infeasible plan 5004', async () => {
  const { MOCK_PLAN_DETAIL_RESPONSES } = await server.ssrLoadModule('/src/data/mockPlanningFixtures.ts')
  const { MOCK_F7_COMPARISONS } = await server.ssrLoadModule('/src/data/mockComparisonFixtures.ts')
  const plan5004 = MOCK_PLAN_DETAIL_RESPONSES.infeasible_shape
  const bundle5004 = buildF6PlanBundle(plan5004, [], 'mock_ui_shape_only')
  const view5004 = comparison(MOCK_F7_COMPARISONS[plan5004.id], bundle5004)
  assert.equal(view5004.stateKind, 'optimal_infeasible')
  assert.equal(view5004.optimal.availability, 'infeasible')
  assert.equal(view5004.allTruck.availability, 'available')
  assert.equal(view5004.allTruck.totalCostVnd, '18350000')
  assert.equal(view5004.allTruck.totalCo2eKg, '360.000')
  assert.equal(view5004.heuristic.availability, 'missing_baseline')
})
