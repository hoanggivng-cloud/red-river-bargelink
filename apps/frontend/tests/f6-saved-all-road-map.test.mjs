import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { createServer } from 'vite'

let vite, buildReference, buildBundle, buildNetwork, results, style
before(async () => {
  globalThis.window = { setTimeout, clearTimeout }
  vite = await createServer({ configFile: false, envDir: false, appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } })
  ;({ buildF6SavedAllRoad: buildReference } = await vite.ssrLoadModule('/src/utils/f6SavedAllRoad.ts'))
  ;({ buildF6PlanBundle: buildBundle } = await vite.ssrLoadModule('/src/utils/planningHelpers.ts'))
  ;({ buildF6FullRouteNetwork: buildNetwork } = await vite.ssrLoadModule('/src/utils/f6FullRouteMap.ts'))
  results = await vite.ssrLoadModule('/src/utils/resultsViewHelpers.ts')
  style = await vite.ssrLoadModule('/src/components/results/f6MapStyle.ts')
})
after(async () => {
  await vite?.close()
  delete globalThis.window
})

function fixture() {
  const shipmentId = 'ba241bd7-2403-4aee-b176-966fc9c67a4d'
  const comparison = { metrics: { total_cost_vnd: '1000', total_co2e_kg: '100' }, verification: { violations: [] },
    assignments: [{ shipment_id: 'TEST_LOT', option: 'ROAD', trip_id: null, assignment_cost_vnd: '1000', co2e_kg: '100' }] }
  const plan = { id: 'SYN_MAP', totalCostVnd: '800', totalCo2eKg: '40', objectiveMode: 'cheapest',
    inputSnapshot: { scenarioId: 'SYN_MAP', inputHash: 'INPUT', uuidBindings: { shipments: { TEST_LOT: shipmentId } },
      f5Input: { model: { shipments: [{ id: 'TEST_LOT', n20: 1, n40: 0 }], trips: [] } } },
    outputSnapshot: { result: { status: 'OPTIMAL', plan: { ...comparison, metrics: { total_cost_vnd: '800', total_co2e_kg: '40' } } } } }
  const cache = { planId: plan.id, status: 'AVAILABLE', snapshotSha256: 'SNAP', calculatorVersion: 'saved-all-road.v1',
    result: { plan_id: plan.id, snapshot_sha256: 'SNAP', input_sha256: 'INPUT', calculator_version: 'saved-all-road.v1',
      comparison: { cost_model_id: 'LEGACY', all_road: comparison, heuristic_status: 'NOT_IMPLEMENTED', delta: null } } }
  const milp = { planId: plan.id, totalCostVnd: '800', totalCo2eKg: '40',
    allocations: [{ shipmentId, shipmentMatchSource: 'plan_input_snapshot', mode: 'barge', costVnd: '800',
      bargeTripId: 'TRIP', teuTotal: 1, containerCount: 1 }] }
  return { plan, cache, milp }
}

test('cached ALL_ROAD replaces allocations and totals in a separate view with immutable source', () => {
  const { plan, cache, milp } = fixture()
  const saved = structuredClone(milp)
  const reference = buildReference(cache, plan, milp)
  assert.deepEqual(milp, saved)
  assert.equal(reference.totalCostVnd, '1000')
  assert.equal(reference.totalCo2eKg, '100')
  assert.deepEqual(reference.allocations.map(a => [a.mode, a.costVnd, a.co2eKg, a.bargeTripId, a.teuTotal, a.containerCount]),
    [['truck', '1000', '100', null, 1, 1]])
})

test('unavailable, mismatched, duplicate or incomplete saved cache never substitutes values', () => {
  for (const mutate of [
    c => { c.status = 'NOT_COMPUTED' }, c => { c.status = 'DISABLED' }, c => { c.status = 'MISSING_DATA' },
    c => { c.result.input_sha256 = 'FOREIGN' },
    c => { c.result.comparison.all_road.assignments[0].shipment_id = 'UNBOUND' },
    c => { c.result.comparison.all_road.assignments.push(c.result.comparison.all_road.assignments[0]) },
    c => { delete c.result.comparison.all_road.assignments[0].co2e_kg },
    c => { c.result.comparison.all_road.metrics.total_cost_vnd = '1' },
  ]) {
    const { cache, plan, milp } = fixture()
    mutate(cache)
    assert.throws(() => buildReference(cache, plan, milp))
  }
})

test('when OSM geometry is missing the lot remains counted and no schematic route is drawn in the comparison', () => {
  const { cache, plan, milp } = fixture()
  const reference = buildReference(cache, plan, milp)
  const { allocations } = reference
  allocations[0].allocationId = 'A1'
  const node = code => ({ code, name: code, latitude: 21, longitude: 106 })
  const mapModel = { nodes: [node('UNMAPPED'), node('PORT001_GATE')],
    endpointsByAllocationId: new Map([['A1', { originCode: 'UNMAPPED', truckDestCode: 'PORT001_GATE' }]]) }
  const network = buildNetwork(reference, mapModel, true)
  assert.equal(network.roadLots, 1)
  assert.equal(network.segments.length, 0)
  assert.match(network.missingGeometryNotes[0], /UNMAPPED → PORT001_GATE/)
  assert.equal(buildNetwork(reference, mapModel).segments[0].geometryKind, 'schematic')
})

const evidence = process.env.BARGELINK_F6_COMPARISON_EVIDENCE
test('real saved 5197 snapshot resolves 11 cached ALL_ROAD lots into six solid navy OSM routes', { skip: !evidence }, () => {
  const read = name => JSON.parse(readFileSync(join(evidence, name), 'utf8'))
  const plan = read('plan.json')
  const locations = read('locations.json').data
  const milp = buildBundle(plan, [], 'real_read_api')
  const reference = buildReference(read('cache.json'), plan, milp)
  const build = (bundle, osmOnly) => {
    const map = results.buildF6MapModel(bundle, locations)
    return { map, network: buildNetwork(bundle, map, osmOnly), kpis: results.computeF6PlanKpis(bundle) }
  }
  const a = build(milp, false)
  const b = build(reference, true)
  assert.deepEqual([a.kpis.roadCount, a.kpis.bargeCount, a.kpis.totalCostVnd, Number(a.kpis.totalCo2eKg)], [0, 11, '125034200', 3248])
  assert.deepEqual([b.kpis.roadCount, b.kpis.bargeCount, b.kpis.containerCount, b.kpis.teuTotal, b.kpis.totalCostVnd, Number(b.kpis.totalCo2eKg)], [11, 0, 26, 39, '169899600', 5644])
  assert.equal(b.network.segments.length, 6)
  assert.equal(b.network.missingGeometryNotes.length, 0)
  for (const segment of b.network.segments) {
    assert.equal(segment.toCode, 'PORT001_GATE')
    assert.equal(segment.segmentKind, 'road_direct')
    assert.equal(segment.geometryKind, 'osm_verified')
    assert.equal(style.getSegmentDashArray(segment), undefined)
    assert.equal(style.ROUTE_CATEGORY_STYLE[style.getSegmentCategory(segment)].color, '#1E3A8A')
  }
  const geometry = ({ map, network, kpis }) => ({
    kpis, nodes: map.nodes.filter(node => node.linkedShipmentIds.length),
    routes: network.segments.map(segment => ({
      category: style.getSegmentCategory(segment),
      dash: style.getSegmentDashArray(segment),
      points: segment.segmentKind === 'barge_waterway'
        ? style.resolveWaterwayDisplayPieces(segment)?.flatMap(piece => piece.coordinates)
        : segment.positions,
    })),
  })
  writeFileSync(join(evidence, 'validated-map-models.json'), JSON.stringify({ milp: geometry(a), allRoad: geometry(b) }))
})
