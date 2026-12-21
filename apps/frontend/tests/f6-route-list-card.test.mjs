import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'

let vite, Card, waterway
before(async () => {
  globalThis.window = { setTimeout, clearTimeout }
  vite = await createServer({ configFile: false, envDir: false, appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false, watch: null } })
  ;({ F6RouteListCard: Card } = await vite.ssrLoadModule('/src/components/results/F6RouteListCard.tsx'))
  ;({ F6_WATERWAY_REFERENCE: waterway } = await vite.ssrLoadModule('/src/data/f6WaterwayReference.ts'))
})
after(async () => { await vite?.close(); delete globalThis.window })

const road = {
  id: 'direct', mode: 'road', segmentKind: 'road_direct', geometryKind: 'osm_verified', distanceKm: 92,
  fromCode: 'KCN001', toCode: 'PORT001_GATE', tripLabel: null, lotCount: 2, containerCount: 4, teuTotal: 7,
}
const render = segment => renderToStaticMarkup(createElement(Card, { segment, onSelect() {} }))

test('a route card renders mode and OSM distance, full endpoints, and counts in that order', () => {
  const html = render(road)
  assert.match(html, /<button type="button"/)
  assert.match(html, /f6-route-list-card__method">Xe tải<.*f6-route-list-card__geometry"[^>]*>92 km OSM<.*f6-route-list-card__endpoints">KCN001 → PORT001_GATE<.*f6-route-list-card__counts">2 lô · 4 container · 7 TEU</)
  assert.match(render({ ...road, distanceKm: null, containerCount: null, teuTotal: null }), />Đường bộ OSM<.*2 lô · — container · — TEU/)
})

test('waterway references, missing geometry and transfer are distinguished; trip codes stay available', () => {
  const tripLabel = 'HYB_LOW_DRY_R1_J1'
  const river = {
    ...road, mode: 'barge', segmentKind: 'barge_waterway', geometryKind: 'schematic',
    fromCode: waterway.fromCode, toCode: waterway.toCode, tripLabel,
    positions: [waterway.river.coordinates[0], waterway.river.coordinates.at(-1)],
  }
  const html = render(river)
  assert.match(html, /title="Chuyến HYB_LOW_DRY_R1_J1"/)
  assert.match(html, />Sà lan · J1<.*>Tham chiếu GIS</)
  assert.doesNotMatch(html, />[^<]*HYB_LOW_DRY_R1_J1/)
  assert.match(render({ ...river, tripLabel: 'HYB_LOW_DRY_R1_J2' }), />Sà lan · J2</)
  assert.match(render({ ...river, positions: [] }), />Thiếu hình học</)
  assert.match(render({ ...river, segmentKind: 'port_transfer', fromCode: 'PORT001_BERTH', toCode: 'PORT001_GATE' }), />Trung chuyển<.*>Minh họa</)
})

const evidence = process.env.BARGELINK_F6_CARDS_EVIDENCE
test('render the existing MILP and ALL_ROAD route cards from the saved plan and cache', { skip: !evidence }, async () => {
  const read = file => JSON.parse(readFileSync(join(evidence, file), 'utf8'))
  const { buildF6PlanBundle } = await vite.ssrLoadModule('/src/utils/planningHelpers.ts')
  const { buildF6SavedAllRoad } = await vite.ssrLoadModule('/src/utils/f6SavedAllRoad.ts')
  const { buildF6MapModel } = await vite.ssrLoadModule('/src/utils/resultsViewHelpers.ts')
  const { buildF6FullRouteNetwork } = await vite.ssrLoadModule('/src/utils/f6FullRouteMap.ts')
  const plan = read('plan.json')
  const locations = read('locations.json').data
  const milp = buildF6PlanBundle(plan, [], 'real_read_api')
  const reference = buildF6SavedAllRoad(read('cache.json'), plan, milp)
  const cards = (bundle, osmOnly) =>
    buildF6FullRouteNetwork(bundle, buildF6MapModel(bundle, locations), osmOnly).segments
  const milpCards = cards(milp, false).map(render)
  const referenceCards = cards(reference, true).map(render)
  assert.match(milpCards.join(''), />Sà lan · J1</)
  assert.match(milpCards.join(''), />Sà lan · J2</)
  assert.match(milpCards.join(''), />Trung chuyển<.*>Minh họa</)
  assert.equal(referenceCards.length, 6)
  assert.ok(referenceCards.every(html => />Xe tải<.*km OSM<.*→ PORT001_GATE</.test(html)))
  writeFileSync(process.env.BARGELINK_F6_CARDS_OUTPUT, JSON.stringify({ milpCards, referenceCards }))
})
