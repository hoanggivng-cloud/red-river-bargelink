import assert from 'node:assert/strict'
import { before, after, test } from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'

let vite, view, Results, totals, toBps, assertSelection, probabilityLabel
before(async () => {
  vite = await createServer({ configFile: false, envDir: false, appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } })
  const module = await vite.ssrLoadModule('/src/components/planning/f5PlanPresentation.ts')
  view = module.transportPlanView; totals = module.allocationTotals; toBps = module.riskPercentToBps; assertSelection = module.assertRequestedSelection; probabilityLabel = module.probabilityLabel
  ;({ F5TransportResults: Results } = await vite.ssrLoadModule('/src/components/planning/F5TransportResults.tsx'))
})
after(async () => { await vite?.close() })

// Explicit synthetic presentation fixture; never used by the Backend workflow.
function fixture() {
  const shipments = [['A', 1, 0], ['B', 0, 1], ['C', 1, 1], ['D', 1, 0]].map(([id, n20, n40]) => ({ id, n20, n40, park: 'KCN_TEST', terminal: 'PORT_TEST' }))
  const trips = ['J1', 'J2'].map(id => ({ id, capacity_teu: 10, chartered: false, icd: 'ICD_TEST', terminal: 'PORT_TEST', departure_at: '2027-07-05T00:00:00Z', arrival_at: '2027-07-06T00:00:00Z' }))
  const choices = shipments.map((s, i) => ({ shipment_id: s.id, option: i ? 'MULTIMODAL' : 'ROAD', trip_id: i ? i === 3 ? 'J2' : 'J1' : null }))
  const plan = { assignments: choices, metrics: { total_cost_vnd: '800', total_co2e_kg: '40' }, verification: { violations: [], trip_loads: { J1: { teu: 5 }, J2: { teu: 1 } } } }
  return { id: 'PLAN_TEST', status: 'succeeded', objectiveMode: 'cheapest', inputSnapshot: { scenarioId: 'SCENARIO_TEST', f5Input: { scenario_id: 'SCENARIO_TEST', model: { shipments, trips } }, uuidBindings: { shipments: { A: 'uuid-A', B: 'uuid-B', C: 'uuid-C', D: 'uuid-D' }, trips: { J1: 'uuid-J1', J2: 'uuid-J2' } } }, outputSnapshot: { result: { status: 'OPTIMAL', plan }, cost_comparison: { all_road: { ...plan, metrics: { total_cost_vnd: '1000', total_co2e_kg: '100' }, verification: { violations: ['R7: emissions exceeded'] } }, delta: { vnd: '200', percent: '20' } } }, assignments: choices.map(c => ({ shipmentId: 'uuid-' + c.shipment_id, mode: c.option === 'ROAD' ? 'truck' : 'barge', bargeTripId: c.trip_id ? 'uuid-' + c.trip_id : null, missProbability: c.trip_id ? '0.0725' : null })) }
}
test('stored UUID allocations partition lots, containers and TEU and group by actual trip', () => {
  const v = view(fixture())
  assert.deepEqual(v.totals, { lots: 4, containers: 5, teu: 7 })
  assert.deepEqual(v.road, { lots: 1, containers: 1, teu: 1 })
  assert.deepEqual(v.multimodal, { lots: 3, containers: 4, teu: 6 })
  assert.equal(v.trips.length, 2)
  assert.equal(totals(v.rows.filter(r => r.trip?.id === 'J1')).teu, 5)
})
for (const [name, mutate] of [
  ['duplicate persisted lot', p => { p.assignments[1] = p.assignments[0] }],
  ['missing allocation', p => { p.assignments.pop() }],
  ['foreign UUID', p => { p.assignments[1].shipmentId = 'other' }],
  ['wrong trip', p => { p.assignments[1].bargeTripId = 'uuid-J2' }],
  ['mixed scenario', p => { p.inputSnapshot.scenarioId = 'foreign' }],
  ['wrong checked trip load', p => { p.outputSnapshot.result.plan.verification.trip_loads.J1.teu = 99 }],
]) test('rejects ' + name, () => { const p = fixture(); mutate(p); assert.throws(() => view(p)) })
test('same-scenario response cannot replace the requested shipment cohort', () => {
  const p = fixture(); assertSelection(p, 'SCENARIO_TEST', p.assignments.map(a => a.shipmentId))
  assert.throws(() => assertSelection(p, 'SCENARIO_TEST', ['uuid-A']))
})
test('legacy has no fabricated ALL_ROAD, savings, or validator pass', () => {
  const p = fixture(); delete p.outputSnapshot.cost_comparison; delete p.outputSnapshot.result.plan.verification
  const v = view(p); assert.equal(v.baseline, null); assert.equal(v.delta, null); assert.equal(v.validation, null)
  const html = renderToStaticMarkup(createElement(Results, { plan: p }))
  assert.match(html, /Chưa có từ máy chủ/); assert.doesNotMatch(html, /f5-cost-columns/)
})
test('TLC reference violation stays visible; rows do not invent ROAD arrival or allocation reason', () => {
  const html = renderToStaticMarkup(createElement(Results, { plan: fixture() }))
  assert.match(html, /phương án tham chiếu không khả thi/); assert.match(html, /f5-cost-columns/)
  assert.match(html, /Máy chủ chưa cung cấp/); assert.match(html, /7,25%/)
  assert.match(html, /Số lô phân bổ, không phải số xe/)
})
test('infeasible result shows lifecycle without invented allocations or KPIs', () => {
  const p = fixture(); p.status = 'infeasible'; p.assignments = []; p.outputSnapshot.result = { status: 'INFEASIBLE', plan: null }
  assert.equal(view(p).totals, null)
  const html = renderToStaticMarkup(createElement(Results, { plan: p }))
  assert.match(html, /Chưa có phân bổ khả thi/); assert.doesNotMatch(html, /f5-kpis/)
})
test('risk percentage converts exactly without rounding or bps confusion', () => {
  assert.equal(toBps('7.25'), 725); assert.equal(toBps('7,25'), 725); assert.equal(toBps('0'), 0); assert.equal(toBps('100.00'), 10000)
  for (const value of ['', '-1', '100.01', '0.001', 'NaN']) assert.equal(toBps(value), null)
  assert.equal(probabilityLabel('0.0725'), '7,25%'); assert.equal(probabilityLabel('0'), '0%')
  for (const value of [null, '', ' ', 'NaN', '-1', '2']) assert.equal(probabilityLabel(value), 'Máy chủ chưa cung cấp')
})
