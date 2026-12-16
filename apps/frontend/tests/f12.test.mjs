import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'

let vite
let f12
let getBaseControlResearchBundle
let base
let fixtures
let buildComparison
let readGreenPlan
let hybridPreview
let hybridEvidence
let researchCompare
let perTeu
let getHybridResearchPreview
let loadHybridAllocationEvidence

before(async () => {
  vite = await createServer({
    configFile: false,
    envDir: false,
    appType: 'custom',
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  })
  const load = (name) => vite.ssrLoadModule(`/src/${name}`)
  f12 = await load('utils/whatIf.ts')
  ;({ getBaseControlResearchBundle } = await load('data/baseControlResearchAdapter.ts'))
  ;({ MOCK_PLAN_DETAIL_RESPONSES: fixtures } = await load('data/mockPlanningFixtures.ts'))
  ;({ buildF7ComparisonBundle: buildComparison } = await load('utils/comparisonHelpers.ts'))
  ;({ readGreenPlan } = await load('utils/greenDashboard.ts'))
  ;({ getHybridResearchPreview } = await load('data/hybridResearchPreview.ts'))
  ;({ loadHybridAllocationEvidence } = await load('data/hybridAllocationEvidence.ts'))
  ;({ compareResearchScenarios: researchCompare, perTeu } = await load('utils/whatIfResearchComparison.ts'))
  base = getBaseControlResearchBundle().bundle
  hybridPreview = getHybridResearchPreview()
  hybridEvidence = await loadHybridAllocationEvidence(hybridPreview)
})

after(async () => {
  await vite?.close()
})

test('F12 offers all six prescribed scenario groups, exact levels and distinct units', () => {
  assert.deepEqual(f12.WHAT_IF_SCENARIOS.map(({ id, unit, levels }) => [id, unit, levels]), [
    ['fuel', 'percent', [-20, -10, 10, 20]],
    ['port-infrastructure', 'percent', [-50, -100]],
    ['road-tolls', 'percent', [10, 20]],
    ['handling', 'percent', [-20, -40]],
    ['barge-frequency', 'factor', [1.5, 2]],
    ['berth-priority', 'percent', [-25, -50]],
  ])
  for (const scenario of f12.WHAT_IF_SCENARIOS) {
    for (const level of scenario.levels) {
      const validated = f12.validateWhatIfDraft({ scenarioId: scenario.id, level: String(level) })
      assert.equal(validated.kind, 'ready')
      assert.equal(validated.level, level)
    }
  }
  assert.equal(f12.formatWhatIfLevel(1.5, 'factor'), '×1,5')
  assert.equal(f12.formatWhatIfLevel(20, 'percent'), '+20%')
  assert.equal(f12.formatWhatIfLevel(-100, 'percent'), '−100%')
})

test('F12 rejects out-of-range and combined choices and resets the level when a group changes', () => {
  const draft = { scenarioId: 'fuel', level: '-20' }
  const switched = f12.changeWhatIfDraft(draft, { type: 'scenario', value: 'barge-frequency' })
  assert.equal(f12.validateWhatIfDraft(switched).kind, 'missingLevel')
  for (const bad of [
    { scenarioId: 'fuel,handling', level: '-20' },
    { scenarioId: 'fuel', level: '30' },
    { scenarioId: 'fuel', level: '1e1' },
    { scenarioId: 'barge-frequency', level: '20' },
    { scenarioId: 'fuel', level: 'NaN' },
    { scenarioId: 'port-infrastructure', level: 'Infinity' },
  ]) assert.equal(f12.validateWhatIfDraft(bad).kind, 'invalid')
  assert.deepEqual(f12.changeWhatIfDraft(draft, { type: 'reset' }), { scenarioId: '', level: '' })
  assert.deepEqual(draft, { scenarioId: 'fuel', level: '-20' })
})

test('F12 never auto-selects a reference and binds selected Plan ID to its data source', () => {
  assert.equal(f12.resolveWhatIfReference('#/what-if', 'api', base.planId).kind, 'unselected')
  const researchHash = f12.getWhatIfReferenceHash({ planId: base.planId, source: 'research' })
  assert.deepEqual(f12.resolveWhatIfReference(researchHash, 'mock', base.planId), { kind: 'research', planId: base.planId, source: 'research' })
  assert.equal(f12.resolveWhatIfReference(researchHash, 'api', base.planId).kind, 'blocked')
  assert.equal(f12.resolveWhatIfReference('#/what-if?source=research&planId=wrong', 'mock', base.planId).kind, 'blocked')
  assert.equal(f12.resolveWhatIfReference('#/what-if?source=mock&planId=some-id', 'api', base.planId).kind, 'blocked')
  assert.equal(f12.resolveWhatIfReference('#/what-if?planId=unknown-source', 'mock', base.planId).kind, 'blocked')
  const mockHash = f12.getWhatIfReferenceHash({ planId: fixtures.succeeded_shape.id, source: 'mock' })
  const nextHash = f12.getWhatIfReferenceHash({ planId: fixtures.feasible_time_limit_shape.id, source: 'mock' })
  assert.notEqual(f12.resolveWhatIfReference(mockHash, 'mock', base.planId).planId, f12.resolveWhatIfReference(nextHash, 'mock', base.planId).planId)
})

test('F12 loads an existing plan read-only and rejects mismatched source or detail identity', async () => {
  const fixture = structuredClone(fixtures.succeeded_shape)
  const before = structuredClone(fixture)
  const calls = []
  const service = { mode: 'mock', getPlanDetail: async (id) => { calls.push(id); return fixture } }
  const signal = new AbortController().signal
  const loaded = await f12.loadWhatIfReference(service, { planId: fixture.id, source: 'mock' }, signal)
  assert.equal(loaded.planId, fixture.id)
  assert.equal(loaded.dataOrigin, 'mock_ui_shape_only')
  assert.deepEqual(fixture, before)
  await assert.rejects(f12.loadWhatIfReference(service, { planId: fixture.id, source: 'api' }, signal), /Nguồn của kế hoạch/)
  assert.deepEqual(calls, [fixture.id])
  await assert.rejects(f12.loadWhatIfReference(service, { planId: 'different-plan', source: 'mock' }, signal), /không khớp kế hoạch tham chiếu/)
  const wrongSnapshot = { ...service, getPlanDetail: async () => ({ ...fixture, outputSnapshot: { plan_id: 'different-plan' } }) }
  await assert.rejects(f12.loadWhatIfReference(wrongSnapshot, { planId: fixture.id, source: 'mock' }, signal), /Snapshot đã lưu thuộc một kế hoạch khác/)
})

test('F12 discards a late reference response after a selection is canceled', async () => {
  const oldPlan = fixtures.succeeded_shape
  const selectedPlan = fixtures.feasible_time_limit_shape
  let completeOld
  const oldReply = new Promise((resolve) => { completeOld = resolve })
  const mock = { mode: 'mock', getPlanDetail: (id) => id === oldPlan.id ? oldReply : Promise.resolve(selectedPlan) }
  const aborted = new AbortController()
  const loadingOld = f12.loadWhatIfReference(mock, { planId: oldPlan.id, source: 'mock' }, aborted.signal)
  aborted.abort()
  const next = await f12.loadWhatIfReference(mock, { planId: selectedPlan.id, source: 'mock' }, new AbortController().signal)
  completeOld(oldPlan)
  await assert.rejects(loadingOld, { name: 'AbortError' })
  assert.equal(next.planId, selectedPlan.id)
})

test('F12 preserves read-only baseline zero, null and eligibility without deriving a scenario value', async () => {
  const fixture = { ...fixtures.succeeded_shape, totalCostVnd: '0', totalCo2eKg: null }
  const service = { mode: 'mock', getPlanDetail: async () => fixture }
  const plan = await f12.loadWhatIfReference(service, { planId: fixture.id, source: 'mock' }, new AbortController().signal)
  const model = readGreenPlan(plan, buildComparison({ f6Bundle: plan, baselineResponse: null }))
  assert.equal(model.totalCostVnd, '0')
  assert.equal(model.co2eKg, null)
  assert.equal(model.intensity, null)
  assert.ok(!('scenarioResult' in model))
  for (const status of ['queued', 'running', 'infeasible', 'timed_out', 'failed']) assert.equal(f12.isWhatIfReferenceStatus(status), false)
  for (const status of ['succeeded', 'feasible']) assert.equal(f12.isWhatIfReferenceStatus(status), true)
})

test('F12 route shows all configuration groups, a disabled run and intact BASE CONTROL values', async () => {
  const { WhatIfPage } = await vite.ssrLoadModule('/src/pages/WhatIfPage.tsx')
  const { DataModeContext } = await vite.ssrLoadModule('/src/context/dataModeStore.ts')
  const referenceHash = f12.getWhatIfReferenceHash({ planId: base.planId, source: 'research' })
  const before = structuredClone(base)
  globalThis.window = { location: { hash: referenceHash } }
  const render = (dataMode) => renderToStaticMarkup(createElement(
    DataModeContext.Provider, { value: { dataMode, mockVersion: 0, mockSimulation: 'normal' } }, createElement(WhatIfPage),
  ))
  try {
    const research = render('mock')
    for (const scenario of f12.WHAT_IF_SCENARIOS) assert.ok(research.includes(`value="${scenario.id}"`))
    assert.match(research, /disabled="" aria-describedby="what-if-run-status">Chạy kịch bản What-if/)
    assert.match(research, /logistics_ready=false · Validator 0 vi phạm/)
    assert.match(research, /152\.556\.800 VND/)
    assert.match(research, /3\.000 kgCO₂e/)
    assert.match(research, /39,47%/)
    assert.match(research, /Chưa có kết quả/)
    assert.match(research, /Đối chiếu kịch bản nghiên cứu/)
    assert.match(research, /không phải kết quả chạy What-if mới hoặc bằng chứng tác động nhân quả/)
    for (const scenario of hybridPreview.scenarios) assert.ok(research.includes(`value="${scenario.scenarioId}"`))
    assert.doesNotMatch(research, /<svg[^>]*role="img"|Infinity|NaN/)

    const api = render('api')
    assert.match(api, /Đường dẫn kế hoạch không khớp nguồn/)
    assert.doesNotMatch(api, /152\.556\.800|BASE CONTROL · Nghiên cứu TV1/)
    window.location.hash = '#/what-if'
    const cleared = render('mock')
    assert.match(cleared, /Chưa chọn kế hoạch tham chiếu/)
    assert.doesNotMatch(cleared, /152\.556\.800|39,47%/)
    assert.deepEqual(getBaseControlResearchBundle().bundle, before)
  } finally {
    delete globalThis.window
  }
})

test('F12 compares selectable scenarios and independent modes only from verified offline evidence', () => {
  assert.deepEqual(hybridPreview.counts, { total: 30, admitted: 19, rejected: 11 })
  const a = hybridPreview.scenarios.find((row) => row.admission.status === 'ADMITTED')
  const b = hybridPreview.scenarios.find((row) => row.admission.status === 'ADMITTED' && row.teu !== a.teu)
  const actual = researchCompare(hybridPreview, hybridEvidence, a.scenarioId, 'cheapest', b.scenarioId, 'green')
  const aResult = hybridEvidence.scenarios.find((row) => row.scenarioId === a.scenarioId).modes.cheapest
  const bResult = hybridEvidence.scenarios.find((row) => row.scenarioId === b.scenarioId).modes.green
  assert.equal(actual.costDeltaVnd, (BigInt(bResult.totalCostVnd) - BigInt(aResult.totalCostVnd)).toString())
  const costDeltaBig = BigInt(actual.costDeltaVnd)
  assert.equal(actual.costAbsoluteDifferenceVnd, String(costDeltaBig < 0n ? -costDeltaBig : costDeltaBig))
  assert.equal(actual.co2eDeltaKg, (BigInt(bResult.totalCo2eKg) - BigInt(aResult.totalCo2eKg)).toString())
  const co2eDeltaBig = BigInt(actual.co2eDeltaKg)
  assert.equal(actual.co2eAbsoluteDifferenceKg, String(co2eDeltaBig < 0n ? -co2eDeltaBig : co2eDeltaBig))
  assert.equal(actual.shipmentTotalsDiffer, a.shipmentCount !== b.shipmentCount)
  assert.equal(actual.teuTotalsDiffer, true)
  assert.ok(perTeu(aResult.totalCostVnd, a.teu))
  assert.equal(perTeu('100', 0), null)
})

test('F12 rejected and missing allocation evidence never produce fabricated comparison results', () => {
  const admitted = hybridPreview.scenarios.find((row) => row.admission.status === 'ADMITTED')
  const rejected = hybridPreview.scenarios.find((row) => row.admission.status === 'REJECTED')
  const rejectedSide = researchCompare(hybridPreview, hybridEvidence, rejected.scenarioId, 'cheapest', admitted.scenarioId, 'balanced')
  assert.match(rejectedSide.a.unavailableReason, /REJECTED|admission/i)
  assert.equal(rejectedSide.a.allocation, null)
  assert.equal(rejectedSide.costDeltaVnd, null)

  const missing = structuredClone(hybridEvidence)
  missing.scenarios = missing.scenarios.filter((row) => row.scenarioId !== admitted.scenarioId)
  const unavailable = researchCompare(hybridPreview, missing, admitted.scenarioId, 'cheapest', admitted.scenarioId, 'green')
  assert.match(unavailable.a.unavailableReason, /Không có phân bổ đã xác minh/)
  assert.equal(unavailable.costDeltaVnd, null)

  const corrupted = structuredClone(hybridEvidence)
  corrupted.scenarios.find((row) => row.scenarioId === admitted.scenarioId).modes.green.totalCostVnd = 'tampered'
  const invalid = researchCompare(hybridPreview, corrupted, admitted.scenarioId, 'green', admitted.scenarioId, 'cheapest')
  assert.match(invalid.a.unavailableReason, /thiếu hoặc không hợp lệ/)
  assert.equal(invalid.costDeltaVnd, null)
})
