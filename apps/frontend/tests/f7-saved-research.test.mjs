import assert from 'node:assert/strict'
import { before, after, test } from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'

let vite, buildF6, buildF7, request, sameScope, view, UnifiedComparison
before(async () => {
  vite = await createServer({ configFile: false, envDir: false, appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } })
  const load = p => vite.ssrLoadModule('/src/' + p)
  ;({ buildF6PlanBundle: buildF6 } = await load('utils/planningHelpers.ts'))
  ;({ buildF7ComparisonBundle: buildF7 } = await load('utils/comparisonHelpers.ts'))
  request = await load('utils/comparisonPlanRequest.ts')
  sameScope = request.sameSavedShipmentScope
  ;({ comparisonBundleView: view } = await load('components/comparison/comparisonPresentation.ts'))
  ;({ UnifiedComparison } = await load('components/comparison/UnifiedComparison.tsx'))
})
after(async () => { await vite?.close() })

// Synthetic regression fixture only. No runtime fallback, database write or solver claim.
function fixture() {
  const shipmentId = '10000000-0000-4000-8000-000000000001'
  return {
    id: '10000000-0000-4000-8000-000000000002', status: 'succeeded', objectiveMode: 'cheapest',
    riskBeta: '0.1', emissionLimitKg: null, totalCostVnd: '800', totalCo2eKg: '40',
    windowStart: '2027-01-01T00:00:00Z', windowEnd: '2027-01-08T00:00:00Z',
    solverVersion: 'research-planning.v1/SCIP',
    inputSnapshot: { snapshotVersion: 'research-planning.v1', scenarioId: 'SYN_SCENARIO', inputHash: 'SYN_HASH',
      costAlignment: null, f5Input: { scenario_id: 'SYN_SCENARIO', data_status: 'synthetic',
        model: { shipments: [{ id: 'L1', n20: 1, n40: 0, park: 'SYN_KCN', terminal: 'SYN_PORT' }], trips: [] } },
      uuidBindings: { shipments: { L1: shipmentId }, trips: {} } },
    outputSnapshot: { scenario_id: 'SYN_SCENARIO', input_sha256: 'SYN_HASH', solve_status: 'OPTIMAL',
      result: { status: 'OPTIMAL', plan: { assignments: [{ shipment_id: 'L1', option: 'ROAD', trip_id: null }],
        metrics: { total_cost_vnd: '800', total_co2e_kg: '40' }, verification: { violations: [] } } } },
    assignments: [{ shipmentId, mode: 'truck', bargeTripId: null, costVnd: '800', co2eKg: '40', missProbability: null }],
  }
}
const comparison = p => buildF7({ f6Bundle: buildF6(p, [], 'real_read_api'), baselineResponse: null })

test('saved LEGACY validator is displayed without inventing ALL_ROAD or savings', () => {
  const bundle = comparison(fixture())
  assert.equal(bundle.optimal.validatorViolationsCount, 0)
  assert.equal(bundle.allTruck.totalCostVnd, null)
  assert.equal(bundle.costVsAllTruck.deltaVnd, null)
  const html = renderToStaticMarkup(createElement(UnifiedComparison, { view: view(bundle) }))
  assert.match(html, /Validator không ghi nhận vi phạm trong phạm vi đang áp dụng\./)
  assert.match(html, /Chưa lưu đối chứng/)
  assert.match(html, /800/)
  assert.match(html, />ALL_ROAD<\/text>/)
})

test('saved violations are retained, never converted to a validator pass', () => {
  const p = fixture(); p.outputSnapshot.result.plan.verification.violations = ['R7: emissions exceeded']
  assert.equal(comparison(p).optimal.validatorViolationsCount, 1)
})

for (const [name, mutate] of [
  ['foreign hash', p => { p.outputSnapshot.input_sha256 = 'OTHER' }],
  ['foreign scenario', p => { p.outputSnapshot.scenario_id = 'OTHER' }],
  ['foreign plan', p => { p.outputSnapshot.plan_id = 'OTHER' }],
  ['mismatched total', p => { p.totalCostVnd = '801' }],
  ['mismatched allocations', p => { p.assignments[0].mode = 'barge' }],
  ['missing validator', p => { delete p.outputSnapshot.result.plan.verification }],
  ['malformed violation', p => { p.outputSnapshot.result.plan.verification.violations = [null] }],
]) test('validator remains unknown for ' + name, () => {
  const p = fixture(); mutate(p)
  assert.equal(comparison(p).optimal.validatorViolationsCount, null)
})

test('research plans skip the unimplemented generic baseline API and keep selected identity', async () => {
  const p = fixture(); let calls = 0
  const service = { getPlanDetail: async () => p, getPlanComparisonBaselines: async () => { calls++; throw Error('must not call') } }
  const legacy = await request.loadComparisonPlan(service, p.id, new AbortController().signal)
  assert.match(legacy.apiBaselineNotice, /chưa lưu đối chứng ALL_ROAD/)
  assert.equal(legacy.detail.id, p.id)
  p.inputSnapshot.costAlignment = { modelId: 'SYN_TLC' }
  const tlc = await request.loadComparisonPlan(service, p.id, new AbortController().signal)
  assert.equal(tlc.apiBaselineNotice, null)
  assert.equal(request.savedResearchCostKind(p), 'tlc')
  assert.equal(calls, 0)
})

test('TLC navigation only offers identical scenario and shipment cohort', () => {
  const a = fixture(), b = fixture()
  b.id = 'OTHER_PLAN'
  assert.equal(sameScope(a, b), true)
  b.inputSnapshot.scenarioId = 'OTHER_SCENARIO'; assert.equal(sameScope(a, b), false)
  b.inputSnapshot.scenarioId = a.inputSnapshot.scenarioId
  b.assignments[0].shipmentId = 'OTHER_SHIPMENT'; assert.equal(sameScope(a, b), false)
  b.assignments = []; assert.equal(sameScope(a, b), false)
})
