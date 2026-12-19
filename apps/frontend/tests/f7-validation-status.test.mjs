import assert from 'node:assert/strict'
import { before, after, test } from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'

let vite, savedAllRoadView, tlcComparisonView, UnifiedComparison
before(async () => {
  vite = await createServer({ configFile: false, envDir: false, appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } })
  ;({ savedAllRoadView } = await vite.ssrLoadModule('/src/utils/savedAllRoadView.ts'))
  ;({ tlcComparisonView } = await vite.ssrLoadModule('/src/components/comparison/tlcComparisonView.ts'))
  ;({ UnifiedComparison } = await vite.ssrLoadModule('/src/components/comparison/UnifiedComparison.tsx'))
})
after(async () => { await vite?.close() })

const clear = 'Validator không ghi nhận vi phạm trong phạm vi đang áp dụng.'
const unknown = 'Chưa đủ dữ liệu xác nhận kiểm định.'
const noLocks = 'R6: Không áp dụng (không có lô khóa).'
const noCap = 'R7: Chưa đánh giá (giới hạn CO2e không được bật).'
const activeCap = 'R7: Giới hạn CO2e đang được bật trong kết quả đã lưu.'
const html = value => renderToStaticMarkup(createElement(UnifiedComparison, { view: value }))

// Synthetic presentation fixture only: no calculation, live data or certification.
function fixture() {
  const milp = { assignments: [{ shipment_id: 'SYN_L1', option: 'ROAD', trip_id: null }, { shipment_id: 'SYN_L2', option: 'MULTIMODAL', trip_id: 'SYN_J1' }], metrics: { total_cost_vnd: '800', total_co2e_kg: '40' }, verification: { violations: [] } }
  const road = { assignments: milp.assignments.map(a => ({ ...a, option: 'ROAD', trip_id: null })), metrics: { total_cost_vnd: '1000', total_co2e_kg: '100' }, verification: { violations: [] } }
  const model = { shipments: [{ id: 'SYN_L1', n20: 2, n40: 0 }, { id: 'SYN_L2', n20: 0, n40: 3 }], trips: [{ id: 'SYN_J1', chartered: false }], locks: [], emission_cap_kgco2e: 100 }
  const detail = { id: 'SYN_PLAN', objectiveMode: 'cheapest', emissionLimitKg: null, totalCostVnd: '800', totalCo2eKg: '40', inputSnapshot: { snapshotVersion: 'research-planning.v1', scenarioId: 'SYN_SCENARIO', inputHash: 'SYN_INPUT', request: { mode: 'cheapest' }, f5Input: { model } }, outputSnapshot: { result: { status: 'OPTIMAL', mode: 'cheapest', parameters: { epsilon_kgco2e: null }, plan: milp } } }
  const response = { status: 'AVAILABLE', planId: detail.id, snapshotSha256: 'SYN_SNAPSHOT', calculatorVersion: 'saved-all-road.v1', result: { plan_id: detail.id, snapshot_sha256: 'SYN_SNAPSHOT', input_sha256: 'SYN_INPUT', calculator_version: 'saved-all-road.v1', comparison: { cost_model_id: 'LEGACY', all_road: road, heuristic_status: 'NOT_IMPLEMENTED', delta: { vnd: '200', percent: '20', co2e_kg: '60', co2e_percent: '60' } } } }
  return { detail, response, road, milp, model }
}
function balanced(f, cap) {
  f.detail.objectiveMode = 'balanced'
  f.detail.emissionLimitKg = String(cap)
  f.detail.inputSnapshot.request = { mode: 'balanced', epsilonKgco2e: cap }
  f.detail.outputSnapshot.result.mode = 'balanced'
  f.detail.outputSnapshot.result.parameters.epsilon_kgco2e = cap
}

test('explicit empty lists use scoped wording, not universal R1-R7 certification', () => {
  const f = fixture(), view = savedAllRoadView(f.response, f.detail), output = html(view)
  for (const row of view.rows) {
    assert.equal(row.hasValidationEvidence, true)
    assert.equal(row.validation, clear)
    assert.equal(row.constraints, clear)
  }
  assert.match(output, /Validator trả danh sách vi phạm rỗng trong phạm vi đang áp dụng/)
  for (const text of ['Đạt kiểm tra', 'Đáp ứng R1–R7', 'Không có mã lỗi được cung cấp']) assert.ok(!output.includes(text))
})
test('R7 violations keep original codes, infeasible-reference warning and metrics', () => {
  const f = fixture(); balanced(f, 50); f.road.verification.violations = ['R7: emissions exceeded']
  const view = savedAllRoadView(f.response, f.detail), output = html(view)
  assert.equal(view.rows[0].validation, '1 vi phạm')
  assert.equal(view.rows[0].referenceInvalid, true)
  assert.equal(view.rows[0].constraints, 'Không đáp ứng giới hạn phát thải (R7)')
  assert.match(output, /R7: emissions exceeded/)
  assert.match(output, /không phải so sánh hai phương án đều hợp lệ/)
  assert.equal(view.rows[0].cost, '1000')
  assert.equal(view.delta.vnd, '200')
})
for (const kind of ['missing', 'null', 'missing object', 'malformed array']) test(`${kind} violations are unknown without borrowing MILP evidence`, () => {
  const f = fixture()
  if (kind === 'missing') delete f.road.verification.violations
  else if (kind === 'null') f.road.verification.violations = null
  else if (kind === 'missing object') delete f.road.verification
  else f.road.verification.violations = [null]
  const view = savedAllRoadView(f.response, f.detail), output = html(view)
  assert.equal(view.rows[0].hasValidationEvidence, false)
  assert.equal(view.rows[0].validation, unknown)
  assert.equal(view.rows[0].constraints, unknown)
  assert.equal(view.rows[1].validation, clear)
  assert.match(output, /ALL_ROAD\).*Mã lỗi kiểm tra gốc: Chưa đủ dữ liệu xác nhận kiểm định\./)
})
test('R6 empty locks render an explicit non-applicability note on both alternatives', () => {
  const f = fixture(), view = savedAllRoadView(f.response, f.detail)
  for (const row of view.rows) assert.ok(row.validationNotes.includes(noLocks))
  assert.match(html(view), /R6: Không áp dụng \(không có lô khóa\)\./)
})
test('a partially malformed list never hides a supplied violation code', () => {
  const f = fixture(); f.road.verification.violations = ['R7: emissions exceeded', null]
  const view = savedAllRoadView(f.response, f.detail)
  assert.equal(view.rows[0].hasValidationEvidence, false)
  assert.equal(view.rows[0].validation, '1 vi phạm')
  assert.equal(view.rows[0].referenceInvalid, true)
  assert.match(html(view), /R7: emissions exceeded/)
})
test('active R6 locks retain independent MILP failure and do not display the no-lock note', () => {
  const f = fixture(); f.model.locks = [{ shipment: 'SYN_L2', option: 'ROAD' }]; f.milp.verification.violations = ['R6: lock violated']
  const view = savedAllRoadView(f.response, f.detail)
  assert.equal(view.rows[0].validation, clear)
  assert.equal(view.rows[1].validation, '1 vi phạm')
  for (const row of view.rows) assert.ok(!row.validationNotes.includes(noLocks))
  assert.match(html(view), /R6: lock violated/)
})
test('cheapest R7 stays disabled despite a legacy cap equal to ROAD emissions', () => {
  const f = fixture(), view = savedAllRoadView(f.response, f.detail)
  for (const row of view.rows) assert.ok(row.validationNotes.includes(noCap))
  assert.match(html(view), /R7: Chưa đánh giá \(giới hạn CO2e không được bật\)\./)
})
for (const cap of [0, 200]) test(`balanced explicit cap ${cap} is enabled without a per-rule PASS claim`, () => {
  const f = fixture(); balanced(f, cap)
  for (const row of savedAllRoadView(f.response, f.detail).rows) {
    assert.ok(row.validationNotes.includes(activeCap))
    assert.ok(!row.validationNotes.includes(noCap))
    assert.ok(!row.validationNotes.some(note => note.includes('PASS')))
  }
})
test('missing or inconsistent effective-cap context never falls back to legacy cap or emissions', () => {
  for (const mutate of [
    f => { delete f.detail.outputSnapshot.result.parameters.epsilon_kgco2e },
    f => { delete f.detail.outputSnapshot.result.parameters },
    f => { delete f.detail.inputSnapshot.request },
    f => { delete f.detail.emissionLimitKg },
    f => { f.detail.inputSnapshot.request.mode = 'balanced' },
    f => { f.detail.outputSnapshot.result.mode = 'green' },
    f => { f.detail.emissionLimitKg = '100' },
  ]) {
    const f = fixture(); mutate(f)
    for (const row of savedAllRoadView(f.response, f.detail).rows) assert.ok(!row.validationNotes.some(note => note.startsWith('R7:')))
  }
})
test('unknown version or absent locks never becomes a no-lock assertion', () => {
  for (const mutate of [f => { f.detail.inputSnapshot.snapshotVersion = 'unknown' }, f => { delete f.model.locks }, f => { f.model.locks = null }]) {
    const f = fixture(); mutate(f)
    for (const row of savedAllRoadView(f.response, f.detail).rows) assert.ok(!row.validationNotes.includes(noLocks))
  }
})
test('foreign plan, scenario or input hash cannot supply R6/R7 applicability notes', () => {
  for (const mutate of [f => { f.detail.id = 'OTHER' }, f => { f.detail.inputSnapshot.scenarioId = 'OTHER' }, f => { f.detail.inputSnapshot.inputHash = 'OTHER' }]) {
    const f = fixture()
    const data = { planId: f.detail.id, scenarioId: f.detail.inputSnapshot.scenarioId, inputHash: f.detail.inputSnapshot.inputHash, counts: { lots: 2, containers: 5, teu: 8 }, comparison: f.response.result.comparison, milp: f.detail.outputSnapshot.result }
    mutate(f)
    for (const row of tlcComparisonView(data, f.detail).rows) assert.deepEqual(row.validationNotes, [])
  }
})
test('balanced cap requires matching effective parameters, request and stored plan limit', () => {
  for (const mutate of [f => { f.detail.inputSnapshot.request.epsilonKgco2e = 199 }, f => { f.detail.emissionLimitKg = null }, f => { f.detail.outputSnapshot.result.parameters.epsilon_kgco2e = null }]) {
    const f = fixture(); balanced(f, 200); mutate(f)
    for (const row of savedAllRoadView(f.response, f.detail).rows) assert.ok(!row.validationNotes.some(note => note.startsWith('R7:')))
  }
})
test('explicit violations take precedence over contradictory inactive-rule notes', () => {
  const f = fixture(); f.road.verification.violations = ['R6: lock violated', 'R7: emissions exceeded']
  const view = savedAllRoadView(f.response, f.detail)
  assert.equal(view.rows[0].validation, '2 vi phạm')
  assert.deepEqual(view.rows[0].validationNotes, [])
  assert.ok(view.rows[1].validationNotes.includes(noLocks))
  assert.ok(view.rows[1].validationNotes.includes(noCap))
})
test('saved ALL_ROAD mapping leaves source, totals, delta and allocation counts unchanged', () => {
  const f = fixture(), before = structuredClone(f), view = savedAllRoadView(f.response, f.detail)
  assert.deepEqual(f, before)
  assert.deepEqual(view.rows.map(row => [row.cost, row.co2]), [['1000', '100'], ['800', '40']])
  assert.deepEqual(view.delta, { vnd: '200', percent: '20' })
  assert.deepEqual(view.rows[1].splits.teu, { road: 2, multimodal: 6 })
  assert.equal(view.costLabel, 'Tổng chi phí Hybrid gốc')
})
