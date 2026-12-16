import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { after, before, test } from 'node:test'
import { createServer } from 'vite'

let vite
let results
let fullRouteMap
let nodeEvidence
let isoVehicles

before(async () => {
  globalThis.window = { setTimeout, clearTimeout }
  vite = await createServer({
    configFile: false,
    envDir: false,
    appType: 'custom',
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  })
  const [resultsMod, fullMapMod, nodesMod, vehMod] = await Promise.all([
    vite.ssrLoadModule('/src/utils/resultsViewHelpers.ts'),
    vite.ssrLoadModule('/src/utils/f6FullRouteMap.ts'),
    vite.ssrLoadModule('/src/data/researchNodes.ts'),
    vite.ssrLoadModule('/src/components/results/IsometricVehicles.ts'),
  ])
  results = resultsMod
  fullRouteMap = fullMapMod
  nodeEvidence = nodesMod.TV2_RESEARCH_NODES
  isoVehicles = vehMod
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

  // 1-3. Check 26 lots = 8 ROAD + 18 MULTIMODAL
  assert.equal(net.totalLots, 26)
  assert.equal(net.roadLots, 8)
  assert.equal(net.multimodalLots, 18)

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

  // 4. Barge trips mapped (J1/J2)
  const tripIdsOnWaterway = new Set(waterwaySegs.map((s) => s.tripId))
  assert.ok(tripIdsOnWaterway.size >= 1)

  // 5 & 7. No unused segments & unique aggregated segment IDs
  for (const seg of net.segments) {
    assert.ok(seg.lotCount >= 1, `Segment ${seg.id} must have >= 1 lot`)
  }
  assert.equal(new Set(net.segments.map((s) => s.id)).size, net.segments.length)

  // 10. Real OSM geometry for roads vs schematic for waterway/transfers
  for (const seg of [...roadDirectSegs, ...roadFeederSegs]) {
    assert.equal(seg.geometryKind, 'osm_verified', `Expected OSM geometry for ${seg.id}`)
    assert.ok(seg.positions.length > 2, `Expected multi-point OSM polyline for ${seg.id}`)
    assert.ok(seg.distanceKm > 0)
  }
  for (const seg of [...icdTransferSegs, ...waterwaySegs, ...portTransferSegs]) {
    assert.equal(seg.geometryKind, 'schematic')
    assert.match(seg.geometryLabel, /Tuyến minh họa/)
  }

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

  // Selecting multiple multimodal lots sharing a waterway leg keeps shared segment active while any related lot remains selected
  const multiLots = allocations.filter((a) => a.mode === 'barge' && a.bargeTripId === sampleMulti.bargeTripId)
  if (multiLots.length >= 2) {
    const lotA = multiLots[0].shipmentId
    const lotB = multiLots[1].shipmentId
    const sharedWaterway = net.segments.find(
      (s) => s.segmentKind === 'barge_waterway' && s.shipmentIds.includes(lotA) && s.shipmentIds.includes(lotB),
    )
    assert.ok(sharedWaterway, 'Expected a shared waterway segment across lots on the same trip')
    assert.equal(
      fullRouteMap.isSegmentHighlighted(sharedWaterway, { kind: 'none' }, [lotA, lotB], null),
      true,
    )
    assert.equal(
      fullRouteMap.isSegmentHighlighted(sharedWaterway, { kind: 'none' }, [lotB], null),
      true,
    )
    assert.equal(
      fullRouteMap.isSegmentHighlighted(sharedWaterway, { kind: 'none' }, [], null),
      false,
    )
  }
})

test('F6 Isometric 3D vehicles render sculpted perspective polygons and stay upright on Westbound headings', () => {
  const truckEast = isoVehicles.buildIsometricTruckSvg(52, false, 20)
  const truckWest = isoVehicles.buildIsometricTruckSvg(52, true, 160)
  assert.match(truckEast, /<polygon/)
  assert.match(truckEast, /#2563eb/)
  assert.match(truckEast, /#f8fafc/)
  assert.match(truckEast, /rotate\(20\.0deg\)/)
  assert.match(truckWest, /rotate\(160\.0deg\) scaleY\(-1\)/)

  const barge = isoVehicles.buildIsometricBargeSvg(60, false, -140)
  assert.match(barge, /#0f294a/)
  assert.match(barge, /#ea580c/)
  assert.match(barge, /#2563eb/)
  assert.match(barge, /rotate\(-140\.0deg\) scaleY\(-1\)/)
})

test('F6 samples the selected route leg with its map projection', () => {
  const route = [[10, 20], [10, 21], [12, 21]]
  let sampledLeg
  const projectedPosition = [11.1, 21]
  const sample = isoVehicles.samplePolylineAtProgress(route, 0.65, (from, to, fraction) => {
    sampledLeg = { from, to, fraction }
    return projectedPosition
  })

  assert.deepEqual(sampledLeg.from, route[1])
  assert.deepEqual(sampledLeg.to, route[2])
  assert.ok(sampledLeg.fraction > 0 && sampledLeg.fraction < 1)
  assert.deepEqual(sample.latLng, projectedPosition)
  assert.deepEqual(isoVehicles.samplePolylineAtProgress(route, 0).latLng, route[0])
  assert.deepEqual(isoVehicles.samplePolylineAtProgress(route, 1).latLng, route[2])
})
