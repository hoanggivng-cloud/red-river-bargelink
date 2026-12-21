import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { after, before, test } from 'node:test'
import { createServer } from 'vite'

// F6 map V2 (GIS redesign): the visual rules must keep provenance truthful (solid road
// = OSM road geometry, barge = OSM river GIS reference that is not a verified channel,
// missing waterway links left undrawn), keep legend and strokes in step, and
// leave every segment's geometry and figures untouched.

let vite
let style
let waterway
let researchNodes
let baseNetwork
let baseMapModel

const read = (rel) => readFileSync(new URL(rel, import.meta.url), 'utf8')
const componentSource = read('../src/components/results/CorridorLeafletMap.tsx')
const resultsPageSource = read('../src/pages/ResultsPage.tsx')
const fullRouteSource = read('../src/utils/f6FullRouteMap.ts')
const waterwaySource = read('../src/data/f6WaterwayReference.ts')
const appCss = read('../src/App.css')

function haversineKm(a, b) {
  const toRad = (v) => (v * Math.PI) / 180
  const dLat = toRad(b[0] - a[0])
  const dLng = toRad(b[1] - a[1])
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a[0])) * Math.cos(toRad(b[0])) * Math.sin(dLng / 2) ** 2
  return 2 * 6371.0088 * Math.asin(Math.sqrt(h))
}

const nodeLatLng = (code) => {
  const node = researchNodes.find((n) => n.code === code)
  assert.ok(node, `research node ${code}`)
  return [node.latitude, node.longitude]
}

before(async () => {
  globalThis.window = { setTimeout, clearTimeout }
  vite = await createServer({
    configFile: false,
    envDir: false,
    appType: 'custom',
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  })
  const [styleMod, waterwayMod, baseMod, resultsMod, fullMapMod, nodesMod] = await Promise.all([
    vite.ssrLoadModule('/src/components/results/f6MapStyle.ts'),
    vite.ssrLoadModule('/src/data/f6WaterwayReference.ts'),
    vite.ssrLoadModule('/src/data/baseControlResearchAdapter.ts'),
    vite.ssrLoadModule('/src/utils/resultsViewHelpers.ts'),
    vite.ssrLoadModule('/src/utils/f6FullRouteMap.ts'),
    vite.ssrLoadModule('/src/data/researchNodes.ts'),
  ])
  style = styleMod
  waterway = waterwayMod.F6_WATERWAY_REFERENCE
  researchNodes = nodesMod.TV2_RESEARCH_NODES
  const { bundle } = baseMod.getBaseControlResearchBundle()
  baseMapModel = resultsMod.buildF6MapModel(bundle, researchNodes)
  baseNetwork = fullMapMod.buildF6FullRouteNetwork(bundle, baseMapModel)
})

after(async () => {
  await vite?.close()
  delete globalThis.window
})

test('BASE CONTROL network keeps its 15 segments (11 OSM, 4 illustrative) and 12 points', () => {
  assert.equal(baseMapModel.nodes.length, 12)
  assert.equal(baseNetwork.segments.length, 15)
  assert.equal(baseNetwork.segments.filter((s) => s.geometryKind === 'osm_verified').length, 11)
  assert.equal(baseNetwork.segments.filter((s) => s.geometryKind === 'schematic').length, 4)
})

test('mode categories: direct road, feeder road, gate-berth transfer, waterway barge', () => {
  for (const seg of baseNetwork.segments) {
    const category = style.getSegmentCategory(seg)
    if (seg.segmentKind === 'road_direct') assert.equal(category, 'road_direct')
    if (seg.segmentKind === 'road_feeder') assert.equal(category, 'road_feeder')
    if (seg.segmentKind === 'icd_transfer' || seg.segmentKind === 'port_transfer') assert.equal(category, 'transfer')
    if (seg.segmentKind === 'barge_waterway') assert.equal(category, 'barge')
  }
})

test('approved palette: navy direct road, amber feeder, teal barge, gray transfer; medium weights', () => {
  const s = style.ROUTE_CATEGORY_STYLE
  assert.equal(s.road_direct.color, '#1E3A8A')
  assert.equal(s.road_feeder.color, '#D97706')
  assert.equal(s.barge.color, '#0D9488')
  assert.equal(s.transfer.color, '#64748B')
  assert.equal(new Set(Object.values(s).map((v) => v.color)).size, 4)
  assert.equal(s.road_direct.baseWeight, 3)
  assert.equal(s.road_feeder.baseWeight, 3)
  assert.equal(s.barge.baseWeight, 4)
  assert.equal(s.transfer.baseWeight, 2.5)
  // Colour is never the only cue: roads solid, barge dashed, transfer dotted.
  assert.equal(s.road_direct.dash, undefined)
  assert.equal(s.road_feeder.dash, undefined)
  assert.equal(s.barge.dash, '12 10')
  assert.equal(s.barge.schematicDash, s.barge.dash)
  assert.notEqual(s.transfer.dash, s.barge.dash)
  assert.ok(componentSource.includes('const FOCUS_WEIGHT_BOOST = 1.5'))
})

test('solid stroke only for OSM road geometry; barge and transfer lines are never solid', () => {
  for (const seg of baseNetwork.segments) {
    const dash = style.getSegmentDashArray(seg)
    const category = style.getSegmentCategory(seg)
    if (seg.geometryKind === 'osm_verified' && (category === 'road_direct' || category === 'road_feeder')) {
      assert.equal(dash, undefined, `${seg.id} is an OSM road and must be solid`)
    } else {
      assert.ok(dash, `${seg.id} must be dashed`)
    }
  }
  const road = baseNetwork.segments.find((s) => s.segmentKind === 'road_direct')
  assert.ok(style.getSegmentDashArray({ ...road, geometryKind: 'schematic' }), 'schematic road keeps a dash')
  const barge = baseNetwork.segments.find((s) => s.segmentKind === 'barge_waterway')
  assert.ok(style.getSegmentDashArray({ ...barge, geometryKind: 'osm_verified' }), 'barge stays dashed')
})

test('shared waterway: one visible stroke and matching white casing; motion only on direction markers', () => {
  const draw = componentSource.slice(
    componentSource.indexOf('for (const group of drawnRoutes)'),
    componentSource.indexOf('function addRouteHitTarget'),
  )
  assert.match(componentSource, /if \(group\) \{\s*group\.push\(route\)/)
  assert.match(draw, /const isActive = group\.some\(isActiveSegment\)/)
  assert.equal([...draw.matchAll(/L\.polyline\(points, \{\s*\.\.\.pathOptions,/g)].length, 2)
  assert.match(draw, /lineCap: 'round',[\s\S]*?smoothFactor: 0,[\s\S]*?noClip: true,[\s\S]*?dashArray,/)
  assert.match(draw, /animate: isFocused && isAnimationEnabled && !isAnimationPaused/)
  assert.doesNotMatch(componentSource, /ROUTE_HIGHLIGHT_PANE|f6-route-light-flow/)
  assert.doesNotMatch(appCss, /f6RouteLightFlow/)
})

test('waterway reference: provenance and unverified status are recorded with the geometry', () => {
  assert.equal(waterway.status, 'GIS_REFERENCE_UNVERIFIED')
  assert.equal(waterway.fromCode, 'ICD001_BERTH')
  assert.equal(waterway.toCode, 'PORT001_BERTH')
  assert.equal(waterway.source.name, 'OpenStreetMap')
  assert.equal(waterway.source.license, 'ODbL 1.0')
  assert.match(waterway.source.attribution, /OpenStreetMap contributors/)
  assert.match(waterway.source.osmBaseTimestamp, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/)
  assert.match(waterway.source.rawResponseSha256, /^[0-9a-f]{64}$/)
  assert.match(waterwaySource, /NOT a verified navigable channel/)
  assert.match(waterwaySource, /NOT an operational\s+\* distance/)
  // No route length is exposed as a distance field; QA lengths are labelled as such.
  assert.equal('distanceKm' in waterway, false)
})

// PORT001_BERTH as stored in the backend locations table (TV2 DATA-18C), which differs from
// the frontend research node by about 1.4 km. The map must follow whichever the plan uses.
const DB_PORT_BERTH = [20.802075, 106.905131]

test('waterway reference: the OSM river line runs downstream from near the ICD berth', () => {
  const river = waterway.river.coordinates
  assert.equal(river.length, 314)
  assert.equal(waterway.river.osmStartNodeId, 642160555)
  assert.equal(waterway.river.osmEndNodeId, 1336524970)
  assert.ok(haversineKm(river[0], nodeLatLng('ICD001_BERTH')) < 0.25, 'river starts within 0.25 km of the ICD berth')
  // The far end is south-east of the start; berths are not stored in the reference.
  assert.ok(river[river.length - 1][0] < river[0][0] && river[river.length - 1][1] > river[0][1])
  assert.equal('pieces' in waterway, false)
})

test('waterway reference: [lat, lng] order, inside the corridor, no gaps in the OSM river line', () => {
  const river = waterway.river.coordinates
  for (const [lat, lng] of river) {
    assert.ok(lat > 20.6 && lat < 21.3, `latitude ${lat}`)
    assert.ok(lng > 106.1 && lng < 107.1, `longitude ${lng}`)
  }
  let length = 0
  let maxStep = 0
  for (let i = 1; i < river.length; i += 1) {
    const step = haversineKm(river[i - 1], river[i])
    assert.ok(step > 0, `duplicate vertex at ${i}`)
    length += step
    maxStep = Math.max(maxStep, step)
  }
  assert.ok(maxStep <= 2, `largest vertex step ${maxStep.toFixed(3)} km`)
  assert.ok(Math.abs(length - waterway.qa.osmRiverLengthKm) < 0.05)
  assert.ok(Math.abs(maxStep - waterway.qa.maxVertexSpacingKm) < 0.005)
})

test('waterway reference: named runs tile the river and use only OSM names on the corridor', () => {
  const river = waterway.river.coordinates
  const runs = waterway.namedRuns
  assert.equal(runs[0].fromIndex, 0)
  assert.equal(runs[runs.length - 1].toIndex, river.length - 1)
  for (let i = 1; i < runs.length; i += 1) assert.equal(runs[i].fromIndex, runs[i - 1].toIndex)
  const allowed = new Set(['Sông Đuống', 'Sông Thái Bình', 'Sông Kinh Thầy', 'Sông Cấm', 'Sông Bạch Đằng', null])
  for (const run of runs) {
    assert.ok(allowed.has(run.name), `unexpected name ${run.name}`)
    assert.ok(run.osmWayIds.length > 0 && run.osmWayIds.every((id) => Number.isInteger(id) && id > 0))
  }
  assert.deepEqual(
    [...new Set(runs.map((r) => r.name).filter(Boolean))],
    ['Sông Đuống', 'Sông Thái Bình', 'Sông Kinh Thầy', 'Sông Cấm', 'Sông Bạch Đằng'],
  )
  // OSM has no way named Sông Hàn here; the reference must not invent one.
  assert.ok(!runs.some((r) => r.name === 'Sông Hàn'))
})

test('waterway display leaves missing berth connections undrawn', () => {
  const barge = baseNetwork.segments.find((s) => s.segmentKind === 'barge_waterway')
  for (const end of [barge.positions.at(-1), DB_PORT_BERTH]) {
    const segment = { ...barge, positions: [barge.positions[0], end] }
    const pieces = style.resolveWaterwayDisplayPieces(segment)
    assert.deepEqual(pieces.map((piece) => piece.kind), ['osm_river'])
    assert.deepEqual(pieces[0].coordinates, waterway.river.coordinates)
    assert.notEqual(pieces[0].coordinates, waterway.river.coordinates)
    assert.notDeepEqual(pieces[0].coordinates.at(-1), end)
  }
})

test('the OSM river is used only for the matching barge leg; otherwise no waterway line is available', () => {
  const barges = baseNetwork.segments.filter((s) => s.segmentKind === 'barge_waterway')
  assert.equal(barges.length, 2)
  for (const seg of barges) assert.ok(style.resolveWaterwayDisplayPieces(seg))
  for (const seg of baseNetwork.segments.filter((s) => s.segmentKind !== 'barge_waterway')) {
    assert.equal(style.resolveWaterwayDisplayPieces(seg), null)
  }
  const barge = barges[0]
  const icdMoved = { ...barge, positions: [[21.125, 106.258879], barge.positions[1]] }
  assert.equal(style.resolveWaterwayDisplayPieces(icdMoved), null, 'ICD berth ~1 km away from the river')
  const portFar = { ...barge, positions: [barge.positions[0], [20.70, 107.05]] }
  assert.equal(style.resolveWaterwayDisplayPieces(portFar), null, 'port berth beyond the connector limit')
  assert.equal(style.resolveWaterwayDisplayPieces({ ...barge, toCode: 'PORT002_BERTH' }), null)
  assert.equal(style.resolveWaterwayDisplayPieces({ ...barge, geometryKind: 'osm_verified' }), null)
  assert.match(style.describeSegmentGeometry(barge), /chưa xác minh luồng/)
  assert.match(style.describeSegmentGeometry(portFar), /Chưa có hình học/)
})

test('distance, cost and emissions never read the display geometry', () => {
  assert.doesNotMatch(fullRouteSource, /f6WaterwayReference/)
  const importers = [componentSource, resultsPageSource].filter((src) => src.includes('f6WaterwayReference'))
  assert.equal(importers.length, 0, 'only f6MapStyle reads the reference')
  const barge = baseNetwork.segments.find((s) => s.segmentKind === 'barge_waterway')
  assert.equal(barge.positions.length, 2, 'the segment keeps its own two endpoints')
})

test('legend lists exactly the route styles present', () => {
  const rows = style.buildLegendRouteItems(baseNetwork.segments)
  assert.deepEqual(rows.map((r) => r.key), ['road_direct:osm', 'road_feeder:osm', 'barge:gis', 'transfer'])
  const byKey = Object.fromEntries(rows.map((r) => [r.key, r]))
  assert.equal(byKey['road_direct:osm'].dashed, false)
  assert.equal(byKey['road_feeder:osm'].dashed, false)
  assert.equal(byKey['barge:gis'].dashed, true)
  // Without a matching river reference the legend omits its swatch.
  const barge = baseNetwork.segments.find((s) => s.segmentKind === 'barge_waterway')
  const portFar = { ...barge, positions: [barge.positions[0], [20.70, 107.05]] }
  assert.deepEqual(style.buildLegendRouteItems([portFar]).map((r) => r.key), [])
})

test('river labels: one per named river on the drawn line, placed on an OSM vertex', () => {
  const river = waterway.river.coordinates
  const anchors = style.buildRiverLabelAnchors()
  assert.deepEqual(anchors.map((a) => a.name), ['Sông Đuống', 'Sông Thái Bình', 'Sông Kinh Thầy', 'Sông Cấm'])
  for (const a of anchors) assert.ok(river.some((p) => p[0] === a.position[0] && p[1] === a.position[1]))
})

test('style helpers never mutate segment geometry, figures or the reference', () => {
  const json = (v) => JSON.stringify(v, (_k, x) => (typeof x === 'bigint' ? x.toString() : x))
  const before = json(baseNetwork.segments)
  const ref = json(waterway)
  for (const seg of baseNetwork.segments) {
    style.getSegmentCategory(seg)
    style.getSegmentDashArray(seg)
    style.describeSegmentGeometry(seg)
    style.describeSegmentMode(seg)
    style.resolveWaterwayDisplayPieces(seg)
  }
  style.buildLegendRouteItems(baseNetwork.segments)
  style.buildRiverLabelAnchors()
  assert.equal(json(baseNetwork.segments), before)
  assert.equal(json(waterway), ref)
  assert.doesNotMatch(componentSource, /\.positions\s*(=[^=]|\.push|\.splice|\.sort)/)
  assert.doesNotMatch(componentSource, /\.coordinates\s*(=[^=]|\.push|\.splice|\.sort|\.reverse)/)
})

test('points: compact KCN navy, ICD teal, port amber-brown; berths drawn as rings', () => {
  const n = style.LIGHT_NODE_STYLE
  assert.equal(n.kcn.color, '#1E3A8A')
  assert.equal(n.icd_gate.color, n.icd_berth.color)
  assert.equal(n.port_gate.color, n.port_berth.color)
  assert.equal(n.icd_gate.color, '#0F766E')
  assert.equal(n.port_gate.color, '#B45309')
  assert.equal(n.icd_berth.shape, 'ring')
  assert.equal(n.port_berth.shape, 'ring')
  assert.equal(n.icd_gate.shape, 'solid')
  assert.ok(componentSource.includes("setAttribute('aria-label', `${MAP_NODE_ROLE_META[node.role].label}: ${node.name} (${node.code})`)"))
})

test('basemap: the same OSM tiles and attribution; the GIS look is a filter on the tile pane only', () => {
  assert.ok(componentSource.includes("'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png'"))
  assert.ok(componentSource.includes('&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'))
  // CARTO raster tiles now need an API key (checked 2026-12-21): no unkeyed CARTO URL may ship.
  assert.doesNotMatch(componentSource, /basemaps\.cartocdn\.com/)
  const rules = [...appCss.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({ sel: m[1].trim(), body: m[2] }))
  for (const { sel, body } of rules) {
    if (!/f6-leaflet-(stage|canvas)|f6-map-shell/.test(sel)) continue
    if (/(^|[\s;])filter\s*:/.test(body) && !/filter\s*:\s*none/.test(body)) {
      assert.match(sel, /leaflet-tile-pane/, `filter outside the tile pane: ${sel}`)
    }
    if (/(^|[\s;])opacity\s*:/.test(body)) {
      assert.match(sel, /leaflet-tile-pane/, `opacity outside the tile pane: ${sel}`)
    }
  }
  const gis = rules.find((r) => r.sel.endsWith('.f6-leaflet-stage--gis .leaflet-tile-pane'))
  assert.ok(gis, 'plan map has its own tile-pane rule')
  // Colour is reduced, not removed, so water stays blue and vegetation green.
  const saturation = Number(/saturate\(([\d.]+)\)/.exec(gis.body)?.[1])
  assert.ok(saturation >= 0.4 && saturation < 1, `saturate ${saturation}`)
  assert.ok(componentSource.includes("isCatalog ? '' : ' f6-leaflet-stage--gis'"))
  assert.doesNotMatch(appCss, /leaflet-control-attribution[^{]*\{[^}]*(display\s*:\s*none|visibility\s*:\s*hidden)/)
})

test('no truck or barge illustrations remain on the map', () => {
  for (const name of [
    'buildIsometricTruckSvg',
    'buildIsometricBargeSvg',
    'computeVehicleTransform',
    'createVehicleDivIcon',
    'VEHICLES_PANE',
    'f6-vehicle-marker',
    'Xe đầu kéo',
  ]) {
    assert.ok(!componentSource.includes(name), `component still references ${name}`)
  }
  assert.doesNotMatch(componentSource, /requestAnimationFrame\(tick\)/)
  for (const cls of ['f6-vehicle-marker-wrapper', 'f6-veh-rotator', 'f6-barge-wake']) {
    assert.ok(!appCss.includes(cls), `App.css still styles ${cls}`)
  }
})

test('small direction chevrons are re-placed in screen space after every zoom', () => {
  assert.ok(componentSource.includes('function computeArrowPlacements('))
  assert.ok(componentSource.includes('renderArrows(map, arrowTracksRef.current)'))
  assert.match(componentSource, /iconSize: \[12, 12\]/)
})

test('toolbar keeps every action; icon-only buttons carry an accessible name and tooltip', () => {
  for (const label of ['Vừa khung', 'Căn lô đang chọn', 'Animation: Bật', 'Animation: Tắt', 'Tạm dừng', 'Tiếp tục', 'Mở rộng bản đồ', 'Thu gọn bản đồ', 'Toàn màn hình', 'Thoát toàn màn hình']) {
    assert.ok(componentSource.includes(label), `missing control label ${label}`)
  }
  const iconButtons = [...componentSource.matchAll(/<button[\s\S]*?f6-map-tool--icon[\s\S]*?>/g)].map((m) => m[0])
  assert.equal(iconButtons.length, 2)
  for (const tag of iconButtons) {
    assert.match(tag, /aria-label=/)
    assert.match(tag, /title=/)
  }
  // The GIS-reference disclaimer stays visible next to the map.
  assert.match(componentSource, /if \(sharedKey\) visibleGisEndpoint = points\.at\(-1\)/)
  assert.match(componentSource, /L\.marker\(visibleGisEndpoint, \{/)
  assert.ok(componentSource.includes('Đoạn cuối từ điểm đánh dấu đến bến TC-HICT chưa có hình học xác minh.'))
  assert.ok(componentSource.includes('chưa được xác minh là luồng vận tải'))
  assert.ok(componentSource.includes('không thay đổi quãng đường, chi phí hay phát thải'))
  assert.ok(componentSource.includes('không phải vị trí GPS'))
})

test('legend is one horizontal bar on the plan map; the F1 catalog keeps its own legend', () => {
  assert.ok(componentSource.includes("className={`f6-map-legend${isCatalog ? '' : ' f6-map-legend--bar'}`}"))
  assert.ok(componentSource.includes('className="f6-map-legend__items"'))
  const bar = [...appCss.matchAll(/\.f6-map-legend--bar\[open\]\s*\{([^}]*)\}/g)].map((m) => m[1]).join('')
  assert.match(bar, /display:\s*flex/)
  assert.match(bar, /flex-wrap:\s*wrap/)
})

test('lot timeline lists leg 4 (berth → port gate) when the plan network has it', () => {
  assert.ok(resultsPageSource.includes('Chặng 4 · Bến sà lan → Cổng cảng (Minh họa)'))
  assert.match(resultsPageSource, /seg\.segmentKind === 'port_transfer' &&\s*seg\.shipmentIds\.includes\(selectedAllocation\.shipmentId\)/)
  // Each barge lot in the network has all four legs, so the map and the timeline agree.
  const bargeShipments = new Set(baseNetwork.segments.filter((s) => s.segmentKind === 'barge_waterway').flatMap((s) => s.shipmentIds))
  for (const id of bargeShipments) {
    const kinds = baseNetwork.segments.filter((s) => s.shipmentIds.includes(id)).map((s) => s.segmentKind).sort()
    assert.deepEqual(kinds, ['barge_waterway', 'icd_transfer', 'port_transfer', 'road_feeder'])
  }
})
