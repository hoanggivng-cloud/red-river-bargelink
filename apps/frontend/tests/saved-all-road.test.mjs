import assert from 'node:assert/strict'
import { before, after, test } from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'

let vite, view, UnifiedComparison
before(async () => {
  vite = await createServer({ configFile: false, envDir: false, appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } })
  ;({ savedAllRoadView: view } = await vite.ssrLoadModule('/src/utils/savedAllRoadView.ts'))
  ;({ UnifiedComparison } = await vite.ssrLoadModule('/src/components/comparison/UnifiedComparison.tsx'))
})
after(async () => { await vite?.close() })

// Synthetic display fixtures only, never operational data or fallback prices.
function fixture(cost = '800', violations = []) {
  const road = { assignments: [{ shipment_id: 'L1', option: 'ROAD', trip_id: null, assignment_cost_vnd: '1000', co2e_kg: '100' }],
    metrics: { total_cost_vnd: '1000', total_co2e_kg: '100' }, verification: { violations } }
  const milp = { status: 'OPTIMAL', plan: { ...road, metrics: { total_cost_vnd: cost, total_co2e_kg: '40' }, verification: { violations: [] } } }
  const detail = { id: 'SYN_PLAN', totalCostVnd: cost, totalCo2eKg: '40', objectiveMode: 'cheapest',
    inputSnapshot: { scenarioId: 'SYN_SCENARIO', inputHash: 'SYN_INPUT', f5Input: { model: { shipments: [{ id: 'L1', n20: 1, n40: 0 }], trips: [] } } }, outputSnapshot: { result: milp } }
  const response = { status: 'AVAILABLE', planId: detail.id, snapshotSha256: 'SYN_SNAPSHOT', calculatorVersion: 'saved-all-road.v1',
    result: { plan_id: detail.id, snapshot_sha256: 'SYN_SNAPSHOT', input_sha256: 'SYN_INPUT', calculator_version: 'saved-all-road.v1',
      comparison: { cost_model_id: 'LEGACY', all_road: road, heuristic_status: 'NOT_IMPLEMENTED', delta: { vnd: String(1000n - BigInt(cost)), percent: String((1000 - Number(cost)) / 10), co2e_kg: '60', co2e_percent: '60' } } } }
  return { detail, response }
}
for (const cost of ['800', '1200']) test(`LEGACY comparison retains exact saved values and signed delta for MILP=${cost}`, () => {
  const { detail, response } = fixture(cost)
  const value = view(response, detail), html = renderToStaticMarkup(createElement(UnifiedComparison, { view: value }))
  assert.equal(value.rows[0].cost, '1000')
  assert.equal(value.rows[1].cost, cost)
  assert.equal(value.delta.vnd, String(1000n - BigInt(cost)))
  assert.match(value.costLabel, /Hybrid gốc/)
  assert.match(html, /ALL_ROAD/)
  assert.doesNotMatch(html, /Chưa lưu đối chứng/)
})
test('R7 reference remains visible with saved violation and delta', () => {
  const { detail, response } = fixture('800', ['R7: emissions exceeded'])
  const value = view(response, detail)
  assert.equal(value.rows[0].referenceInvalid, true)
  assert.equal(value.rows[0].cost, '1000')
  assert.equal(value.delta.vnd, '200')
  assert.match(renderToStaticMarkup(createElement(UnifiedComparison, { view: value })), /không phải so sánh hai phương án đều hợp lệ/)
})
test('foreign identity, snapshot, version, input and MILP totals never render a comparison', () => {
  for (const mutate of [
    r => { r.planId = 'OTHER' }, r => { r.result.plan_id = 'OTHER' }, r => { r.result.input_sha256 = 'OTHER' },
    r => { r.result.snapshot_sha256 = 'OTHER' }, r => { r.calculatorVersion = 'OTHER' },
    r => { r.status = 'MISSING_DATA' },
    r => { r.result.comparison.cost_model_id = 'OTHER_MODEL' },
  ]) {
    const { detail, response } = fixture(); mutate(response); assert.throws(() => view(response, detail))
  }
  const { detail, response } = fixture(); detail.totalCostVnd = '1'; assert.throws(() => view(response, detail))
})
