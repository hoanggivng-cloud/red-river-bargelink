import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import { createServer } from 'vite'

const apiBaseUrl = process.env.BARGELINK_RESEARCH_PLANNING_LIVE_API_URL

// Node fetch does not add the browser Origin header. Supply it explicitly only
// for these opt-in isolated HTTP tests; the production browser adds its own.
function installResearchOrigin() {
  const original = globalThis.fetch
  globalThis.fetch = (url, options = {}) => {
    const headers = new Headers(options.headers)
    headers.set('Origin', process.env.BARGELINK_RESEARCH_PLANNING_LIVE_ORIGIN ?? 'http://127.0.0.1:5173')
    return original(url, { ...options, headers })
  }
  return () => { globalThis.fetch = original }
}

test('saved API links and explicit source selection survive reload without mock substitution', async () => {
  const vite = await createServer({ configFile: false, root: process.cwd(), envDir: false,
    appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } })
  try {
    const { resolveDataMode } = await vite.ssrLoadModule('/src/context/dataModeSession.ts')
    assert.equal(resolveDataMode('mock', '#/results?planId=123&source=api', 'mock'), 'api')
    assert.equal(resolveDataMode('mock', '#/overview', 'api'), 'api')
    assert.equal(resolveDataMode('api', '#/results?source=mock', 'api'), 'mock')
    assert.equal(resolveDataMode('api', '#/overview', 'invalid'), 'api')
  } finally { await vite.close() }
})

test('F4 checks only one DB lot and trip and keeps unresolved fees missing', {
  skip: !apiBaseUrl,
}, async () => {
  const restoreFetch = installResearchOrigin()
  const vite = await createServer({ configFile: false, root: process.cwd(), envDir: false, appType: 'custom',
    define: { 'import.meta.env.VITE_API_BASE_URL': JSON.stringify(apiBaseUrl) },
    server: { middlewareMode: true, hmr: false, ws: false, watch: null } })
  try {
    globalThis.window = { setTimeout, clearTimeout }
    const api = await vite.ssrLoadModule('/src/api/researchPlanning.ts')
    const scenarios = await api.listImportedScenarios()
    const scenario = scenarios.find((s) => s.id === 'HYB_MEDIUM_WET_R3')
    const options = await api.listBreakevenOptions({ scenarioId: scenario.id, shipmentId: scenario.shipments[0].id, betaBps: 1000 })
    for (const trip of options.trips.filter((t) => t.selectable)) {
      const reply = await api.checkResearchBreakeven({ scenarioId: scenario.id, shipmentId: scenario.shipments[0].id, tripId: trip.id, betaBps: 1000 })
      assert.equal(reply.shipmentId, scenario.shipments[0].id)
      assert.equal(reply.tripId, trip.id)
      assert.equal(reply.result.status, 'INSUFFICIENT_DATA')
      assert.equal(reply.result.recommendation, null)
      assert.equal(reply.result.road_cost_vnd, null)
      assert.equal(reply.result.multimodal_cost_vnd, null)
      assert.ok(reply.result.missing_inputs.some((field) => field.includes('TOLL')))
      assert.ok(reply.result.missing_inputs.some((field) => field.includes('INFRA')))
      assert.equal(reply.comparison.scope, 'PINNED_RESEARCH_MODEL_ONLY')
      assert.match(reply.comparison.roadCostVnd, /^\d+$/)
      if (!trip.fullCharter) assert.equal(reply.comparison.fixedTripCostVnd, '0')
      else { assert.equal(reply.comparison.fixedTripCostVnd, '109200000'); assert.equal(reply.comparison.allocatedFixedCostVnd, null); assert.equal(reply.comparison.multimodalCostVnd, null) }
      console.log(JSON.stringify({ f4Trip: trip.code, status: reply.result.status, missing: reply.result.missing_inputs, comparison: reply.comparison }))
    }
    const foreign = scenarios.find((s) => s.id !== scenario.id).trips[0].id
    await assert.rejects(api.checkResearchBreakeven({ scenarioId: scenario.id, shipmentId: scenario.shipments[0].id, tripId: foreign, betaBps: 1000 }), (e) => e.statusCode === 400)
  } finally { restoreFetch(); await vite.close() }
})

test('selected DB research lots are solved, persisted, replayed and read by F6', {
  skip: !apiBaseUrl,
}, async () => {
  const restoreFetch = installResearchOrigin()
  const vite = await createServer({
    configFile: false, root: process.cwd(), envDir: false, appType: 'custom',
    define: { 'import.meta.env.VITE_API_BASE_URL': JSON.stringify(apiBaseUrl) },
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  })
  const summary = []
  try {
    globalThis.window = { setTimeout, clearTimeout }
    const api = await vite.ssrLoadModule('/src/api/researchPlanning.ts')
    const plans = await vite.ssrLoadModule('/src/api/plans.ts')
    const helpers = await vite.ssrLoadModule('/src/utils/planningHelpers.ts')
    const scenarios = await api.listImportedScenarios()
    assert.equal(scenarios.length, 30)
    assert.equal(scenarios.reduce((n, s) => n + s.shipments.length, 0), 671)
    const scenario = scenarios.find((s) => s.id === 'HYB_MEDIUM_WET_R3')
    assert.equal(scenario.shipments.length, 26)
    let lastBody
    for (const mode of ['cheapest', 'balanced', 'green']) {
      const body = { scenarioId: scenario.id, shipmentIds: scenario.shipments.map((s) => s.id),
        mode, betaBps: 1000, idempotencyKey: randomUUID(),
        ...(mode === 'balanced' ? { epsilonKgco2e: scenario.parameters.epsilon_kgco2e } : {}),
        ...(mode === 'green' ? { deltaVnd: scenario.parameters.delta_vnd } : {}) }
      const detail = await api.createResearchPlan(body)
      assert.equal(detail.status, 'succeeded')
      assert.equal(detail.assignments.length, 26)
      assert.equal(detail.inputSnapshot.logisticsReady, false)
      assert.equal(detail.inputSnapshot.data_status, 'synthetic')
      assert.equal(detail.outputSnapshot.result.plan.verification.violations.length, 0)
      const read = await plans.getPlanDetail(detail.id)
      assert.deepEqual(read, detail)
      const allocations = await plans.listPlanAllocations(detail.id, { limit: 100 })
      assert.equal(allocations.meta.total, 26)
      const bundle = helpers.buildF6PlanBundle(read, [], 'real_read_api')
      assert.equal(bundle.allocations.length, 26)
      assert.equal(bundle.domainDataStatus, 'synthetic')
      assert.ok(bundle.allocations.every((a) => a.shipmentMatchSource === 'plan_input_snapshot'))
      assert.equal(bundle.allocations.reduce((n, a) => n + a.teuTotal, 0), 87)
      const replay = await api.createResearchPlan(body)
      assert.equal(replay.id, detail.id)
      assert.equal(replay.assignments.length, 26)
      if (mode === 'cheapest') assert.equal(detail.totalCostVnd, '287041000')
      summary.push({ mode, planId: detail.id, cost: detail.totalCostVnd, co2: detail.totalCo2eKg })
      lastBody = body
    }
    await assert.rejects(api.createResearchPlan({ ...lastBody, betaBps: 999 }), (e) => e.statusCode === 409)
    const subset = await api.createResearchPlan({ scenarioId: scenario.id,
      shipmentIds: scenario.shipments.slice(0, 3).map((s) => s.id), mode: 'cheapest', betaBps: 1000, idempotencyKey: randomUUID() })
    assert.equal(subset.status, 'succeeded')
    assert.equal(subset.assignments.length, 3)
    const infeasible = await api.createResearchPlan({ scenarioId: scenario.id,
      shipmentIds: scenario.shipments.map((s) => s.id), mode: 'balanced', betaBps: 1000,
      epsilonKgco2e: 0, idempotencyKey: randomUUID() })
    assert.equal(infeasible.status, 'infeasible')
    assert.equal(infeasible.assignments.length, 0)
    const foreign = scenarios.find((s) => s.id !== scenario.id).shipments[0].id
    await assert.rejects(api.createResearchPlan({ scenarioId: scenario.id,
      shipmentIds: [foreign], mode: 'cheapest', betaBps: 1000, idempotencyKey: randomUUID() }), (e) => e.statusCode === 400)
    console.log(JSON.stringify({ liveResearchPlans: summary, subsetPlan: subset.id, infeasiblePlan: infeasible.id }))
  } finally { restoreFetch(); await vite.close() }
})
