import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { after, before, test } from 'node:test'
import { createServer } from 'vite'

let vite
let results
let fullRouteMap
let nodeEvidence

before(async () => {
  globalThis.window = { setTimeout, clearTimeout }
  vite = await createServer({
    configFile: false,
    envDir: false,
    appType: 'custom',
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  })
  const [resultsMod, fullMapMod, nodesMod] = await Promise.all([
    vite.ssrLoadModule('/src/utils/resultsViewHelpers.ts'),
    vite.ssrLoadModule('/src/utils/f6FullRouteMap.ts'),
    vite.ssrLoadModule('/src/data/researchNodes.ts'),
  ])
  results = resultsMod
  fullRouteMap = fullMapMod
  nodeEvidence = nodesMod.TV2_RESEARCH_NODES
})

after(async () => {
  await vite?.close()
  delete globalThis.window
})

test('F6 Full Route Map renders all 26 lots (8 ROAD + 18 MULTIMODAL on J1/J2) of HYB_MEDIUM_WET_R3 with real OSM road geometry and dashed schematic barge/transfer legs', () => {
  const hybridEvidence = JSON.parse(
    readFileSync(new URL('../src/data/research/hybrid/hybrid-allocation-evidence.v1.json', import.meta.url), 'utf8'),
  )
  const sc = hybridEvidence.scenarios.find((s) => s.scenario_id === 'HYB_MEDIUM_WET_R3')
  assert.ok(sc, 'HYB_MEDIUM_WET_R3 must exist in hybrid-allocation-evidence.v1.json')

  const f5Input = JSON.parse(
    readFileSync(new URL('../../../data/research/hybrid-scenarios-v1-2026-12-11/scenarios/HYB_MEDIUM_WET_R3/f5_input.json', import.meta.url), 'utf8'),
  )

  const shipmentsById = new Map(f5Input.model.shipments.map((s) => [s.id, s]))
  const tripsById = new Map(f5Input.model.trips.map((t) => [t.id, t]))
  const cheapest = sc.modes.cheapest
  assert.equal(cheapest.assignments.length, 26)

  const allocations = cheapest.assignments.map((a, idx) => {
    const sh = shipmentsById.get(a.shipment_id)
    const tr = a.trip_id ? tripsById.get(a.trip_id) : null
    const containerCount = (sh?.n20 ?? 0) + (sh?.n40 ?? 0)
    const teu = (sh?.n20 ?? 0) + (sh?.n40 ?? 0) * 2
    return {
      allocationId: `alloc-${idx + 1}`,
      planId: 'plan-hyb-medium-wet-r3',
      shipmentId: a.shipment_id,
      shipmentReferenceCode: a.shipment_id,
      mode: a.option === 'ROAD' ? 'truck' : 'barge',
      bargeTripId: a.trip_id ?? null,
      originNode: { id: sh.park, code: sh.park, name: sh.park },
      intermediateNode: a.option === 'MULTIMODAL' ? { id: 'ICD001', code: 'ICD001', name: 'ICD Quế Võ' } : null,
      destinationNode: { id: sh.terminal, code: sh.terminal, name: sh.terminal },
      bargeTripSummary: tr
        ? {
            id: tr.id,
            code: tr.id,
            originNode: { id: tr.icd, code: tr.icd, name: tr.icd },
            destinationNode: { id: tr.terminal, code: tr.terminal, name: tr.terminal },
            departureAt: tr.departure_at,
            arrivalAt: tr.arrival_at,
            capacityTeu: tr.capacity_teu,
          }
        : null,
      containerCount,
      containers20ft: sh?.n20 ?? 0,
      containers40ft: sh?.n40 ?? 0,
      teuTotal: teu,
      costVnd: a.total_vnd !== undefined ? String(a.total_vnd) : null,
      co2eKg: a.co2_kg !== undefined ? String(a.co2_kg) : null,
      missProbability: null,
      readyAt: sh?.ready_at ?? null,
      cutoffAt: sh?.cutoff_at ?? null,
      routeId: null,
    }
  })

  const bundle = {
    planId: 'plan-hyb-medium-wet-r3',
    dataOrigin: 'research_base_control',
    allocations,
    shipments: [],
  }

  const mapModel = results.buildF6MapModel(bundle, nodeEvidence)
  const net = fullRouteMap.buildF6FullRouteNetwork(bundle, mapModel)

  // 1-3. Check 26 lots = 8 ROAD (19 cont / 38 TEU) + 18 MULTIMODAL (34 cont / 49 TEU), 2 barge trips
  assert.equal(net.totalLots, 26)
  assert.equal(net.totalContainers, 53)
  assert.equal(net.totalTeu, 87)
  assert.equal(net.roadLots, 8)
  assert.equal(net.roadContainers, 19)
  assert.equal(net.roadTeu, 38)
  assert.equal(net.multimodalLots, 18)
  assert.equal(net.multimodalContainers, 34)
  assert.equal(net.multimodalTeu, 49)
  assert.equal(net.bargeTripCount, 2)

  const roadDirectSegs = net.segments.filter((s) => s.segmentKind === 'road_direct')
  const roadFeederSegs = net.segments.filter((s) => s.segmentKind === 'road_feeder')
  const icdTransferSegs = net.segments.filter((s) => s.segmentKind === 'icd_transfer')
  const waterwaySegs = net.segments.filter((s) => s.segmentKind === 'barge_waterway')
  const portTransferSegs = net.segments.filter((s) => s.segmentKind === 'port_transfer')

  assert.equal(roadDirectSegs.reduce((sum, s) => sum + s.lotCount, 0), 8)
  assert.equal(roadFeederSegs.reduce((sum, s) => sum + s.lotCount, 0), 18)
  assert.equal(icdTransferSegs.reduce((sum, s) => sum + s.lotCount, 0), 18)
  assert.equal(waterwaySegs.reduce((sum, s) => sum + s.lotCount, 0), 18)
  assert.equal(portTransferSegs.reduce((sum, s) => sum + s.lotCount, 0), 18)

  // 4. Single shared waterway corridor containing both J1 and J2 trips
  assert.equal(waterwaySegs.length, 1)
  assert.equal(waterwaySegs[0].tripIds.length, 2)
  assert.equal(fullRouteMap.formatSegmentTitle(waterwaySegs[0]), 'Sà lan: ICD Quế Võ → TC-HICT')

  // 5 & 7. No unused segments & unique aggregated segment IDs
  for (const seg of net.segments) {
    assert.ok(seg.lotCount >= 1, `Segment ${seg.id} must have >= 1 lot`)
  }
  assert.equal(new Set(net.segments.map((s) => s.id)).size, net.segments.length)

  // 10. OSM geometry label & schematic waterway/transfer labels
  for (const seg of [...roadDirectSegs, ...roadFeederSegs]) {
    assert.equal(seg.geometryKind, 'osm_verified', `Expected OSM geometry for ${seg.id}`)
    assert.equal(seg.geometryLabel, 'Hình học đường bộ OSM – chưa xác minh thực địa')
    assert.ok(seg.positions.length > 2, `Expected multi-point OSM polyline for ${seg.id}`)
    assert.ok(seg.distanceKm > 0)
  }
  assert.equal(waterwaySegs[0].geometryKind, 'schematic')
  assert.equal(waterwaySegs[0].geometryLabel, 'Tuyến sà lan minh họa – chưa xác minh hình học đường thủy')
  for (const seg of [...icdTransferSegs, ...portTransferSegs]) {
    assert.equal(seg.geometryKind, 'schematic')
    assert.equal(seg.geometryLabel, 'Tuyến minh họa – chưa có hình học thực tế')
  }

  // Filter by individual trip J1/J2 works on the shared waterway corridor and feeder legs
  const firstTripId = waterwaySegs[0].tripIds[0]
  assert.equal(
    fullRouteMap.isSegmentHighlighted(waterwaySegs[0], { kind: 'trip', tripId: firstTripId }, null, null),
    true,
  )

  // 6. Selecting 1 multimodal shipment highlights all 4 legs
  const sampleMulti = allocations.find((a) => a.mode === 'barge')
  const highlightedMulti = net.segments.filter((s) =>
    fullRouteMap.isSegmentHighlighted(s, { kind: 'all' }, sampleMulti.shipmentId, null),
  )
  assert.equal(highlightedMulti.length, 4)

  // Selecting 1 road shipment highlights 1 direct leg
  const sampleRoad = allocations.find((a) => a.mode === 'truck')
  const highlightedRoad = net.segments.filter((s) =>
    fullRouteMap.isSegmentHighlighted(s, { kind: 'all' }, sampleRoad.shipmentId, null),
  )
  assert.equal(highlightedRoad.length, 1)
})
