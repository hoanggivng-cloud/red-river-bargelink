import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'

let vite
let mock
let apiDataService
let buildF6PlanBundle
let getBaseControlResearchBundle
let DataModeContext
let PlanningAllocations

before(async () => {
  globalThis.window = { setTimeout, clearTimeout }
  vite = await createServer({
    configFile: false,
    envDir: false,
    appType: 'custom',
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  })
  const load = (file) => vite.ssrLoadModule(`/src/${file}`)
  mock = await load('services/mockDataService.ts')
  ;({ apiDataService } = await load('services/apiDataService.ts'))
  ;({ buildF6PlanBundle } = await load('utils/planningHelpers.ts'))
  ;({ getBaseControlResearchBundle } = await load('data/baseControlResearchAdapter.ts'))
  ;({ DataModeContext } = await load('context/dataModeStore.ts'))
  ;({ PlanningAllocations } = await load('components/planning/PlanningAllocations.tsx'))
})

after(async () => {
  await vite?.close()
  delete globalThis.window
})

function draftFor(planId) {
  return { planId, lockedAllocationIds: [] }
}

async function loadMockBundle(scenario = 'succeeded_shape') {
  const plan = await mock.mockDataService.loadMockPlanScenario(scenario)
  return buildF6PlanBundle(plan, [], 'mock_ui_shape_only')
}

function renderAllocations(bundle, dataMode, dataService) {
  return renderToStaticMarkup(createElement(
    DataModeContext.Provider,
    { value: { dataMode, dataService } },
    createElement(PlanningAllocations, { bundle }),
  ))
}

test('F8 drafts lock and unlock the assigned truck and exact barge trip without modifying the plan', async () => {
  const service = mock.mockDataService
  const bundle = await loadMockBundle()
  const [barge, truck] = bundle.allocations
  assert.equal(barge.mode, 'barge')
  assert.ok(barge.bargeTripId)
  assert.equal(truck.mode, 'truck')
  assert.equal(truck.bargeTripId, null)
  const resultBefore = await service.getPlanDetail(bundle.planId)
  const initial = draftFor(bundle.planId)
  const lockBarge = await service.updateMockAllocationLocks({ draft: initial, allocation: barge, locked: true })
  assert.deepEqual(initial.lockedAllocationIds, [])
  assert.deepEqual(lockBarge.lockedAllocationIds, [barge.allocationId])
  const lockBoth = await service.updateMockAllocationLocks({ draft: lockBarge, allocation: truck, locked: true })
  assert.deepEqual(lockBoth.lockedAllocationIds, [barge.allocationId, truck.allocationId])
  const repeated = await service.updateMockAllocationLocks({ draft: lockBoth, allocation: truck, locked: true })
  assert.deepEqual(repeated, lockBoth)
  const unlockBarge = await service.updateMockAllocationLocks({ draft: lockBoth, allocation: barge, locked: false })
  const clear = await service.updateMockAllocationLocks({ draft: unlockBarge, allocation: truck, locked: false })
  assert.deepEqual(unlockBarge.lockedAllocationIds, [truck.allocationId])
  assert.deepEqual(clear, initial)
  assert.deepEqual(await service.getPlanDetail(bundle.planId), resultBefore)
})

test('F8 rejects mismatched plan, shipment, allocation and trip, including the same shipment on another plan', async () => {
  const service = mock.mockDataService
  const a = await loadMockBundle()
  const b = await loadMockBundle('feasible_time_limit_shape')
  const [barge] = a.allocations
  const [truck] = b.allocations
  assert.equal(barge.shipmentId, truck.shipmentId)
  assert.notEqual(a.planId, b.planId)
  const lockedA = await service.updateMockAllocationLocks({ draft: draftFor(a.planId), allocation: barge, locked: true })
  for (const change of [
    { draft: lockedA, allocation: truck },
    { draft: draftFor(b.planId), allocation: { ...barge, planId: b.planId } },
    { draft: draftFor(a.planId), allocation: { ...barge, shipmentId: 'missing' } },
    { draft: draftFor(a.planId), allocation: { ...barge, bargeTripId: null } },
    { draft: draftFor(a.planId), allocation: { ...barge, mode: 'truck', bargeTripId: null } },
    { draft: { ...lockedA, planId: b.planId }, allocation: truck },
  ]) {
    await assert.rejects(service.updateMockAllocationLocks({ ...change, locked: true }), { statusCode: 400 })
  }
  const lockedB = await service.updateMockAllocationLocks({ draft: draftFor(b.planId), allocation: truck, locked: true })
  assert.deepEqual(lockedB, { planId: b.planId, lockedAllocationIds: [truck.allocationId] })
  assert.match(renderAllocations(b, 'mock', service), /Đã khóa 0 phân bổ/)
})

test('F8 reports mock failures and supports cancellation during a plan switch', async () => {
  const service = mock.mockDataService
  const bundle = await loadMockBundle()
  const change = { draft: draftFor(bundle.planId), allocation: bundle.allocations[0], locked: true }
  try {
    mock.setMockSimulationBehavior('error')
    await assert.rejects(service.updateMockAllocationLocks(change), { statusCode: 500 })
    mock.setMockSimulationBehavior('slow')
    const controller = new AbortController()
    const pending = service.updateMockAllocationLocks(change, controller.signal)
    controller.abort()
    await assert.rejects(pending, { name: 'AbortError' })
    assert.deepEqual(change.draft.lockedAllocationIds, [])
  } finally {
    mock.setMockSimulationBehavior('normal')
  }
})

test('F8 offers a labeled Mock selection and leaves re-optimization unavailable', async () => {
  const bundle = await loadMockBundle()
  const html = renderAllocations(bundle, 'mock', mock.mockDataService)
    assert.match(html, /Bản nháp mô phỏng/)
  assert.equal((html.match(/type="checkbox"/g) ?? []).length, 2)
  assert.match(html, /Chưa khóa/)
  assert.match(html, /<button[^>]* disabled="">Tối ưu lại<\/button>/)
  const noTrip = { ...bundle.allocations[0], bargeTripId: null }
  const incomplete = renderAllocations({ ...bundle, allocations: [noTrip] }, 'mock', mock.mockDataService)
  assert.doesNotMatch(incomplete, /type="checkbox"/)
  assert.match(incomplete, /Chưa có mã chuyến sà lan/)
})

test('F8 has no editable controls for infeasible or pending Mock plans', async () => {
  const service = mock.mockDataService
  const [existing] = (await loadMockBundle()).allocations
  for (const scenario of ['infeasible_shape', 'queued_to_running']) {
    const bundle = await loadMockBundle(scenario)
    const html = renderAllocations(bundle, 'mock', service)
    assert.doesNotMatch(html, /type="checkbox"/)
    assert.match(html, /chưa có phân bổ khả thi/)
    await assert.rejects(service.updateMockAllocationLocks({
      draft: draftFor(bundle.planId), allocation: { ...existing, planId: bundle.planId }, locked: true,
    }), { statusCode: 409 })
  }
})

test('F8 API mode does not fall back or dispatch a request and BASE CONTROL stays read-only', async () => {
  const mockBundle = await loadMockBundle()
  const research = getBaseControlResearchBundle().bundle
  const before = structuredClone(research)
  const fetch = globalThis.fetch
  let requests = 0
  globalThis.fetch = () => { requests += 1; throw new Error('Unexpected network request') }
  try {
    assert.doesNotMatch(renderAllocations(mockBundle, 'api', apiDataService), /type="checkbox"/)
    const apiHtml = renderAllocations({ ...mockBundle, dataOrigin: 'real_read_api' }, 'api', apiDataService)
    assert.match(apiHtml, /Khóa phân bổ và chạy tối ưu lại chưa khả dụng/)
    assert.doesNotMatch(apiHtml, /type="checkbox"/)
    const researchHtml = renderAllocations(research, 'mock', mock.mockDataService)
    assert.match(researchHtml, /BASE CONTROL chỉ dùng để đối chiếu/)
    assert.doesNotMatch(researchHtml, /type="checkbox"/)
    await assert.rejects(apiDataService.updateMockAllocationLocks(), { code: 'F8_API_NOT_IMPLEMENTED' })
    await assert.rejects(mock.mockDataService.updateMockAllocationLocks({
      draft: draftFor(research.planId), allocation: research.allocations[0], locked: true,
    }), { statusCode: 404 })
    assert.equal(requests, 0)
    assert.deepEqual(getBaseControlResearchBundle().bundle, before)
  } finally {
    globalThis.fetch = fetch
  }
})
