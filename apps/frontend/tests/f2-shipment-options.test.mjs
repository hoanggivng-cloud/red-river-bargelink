import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'

let vite
let DataModeContext
let ShipmentFormModal

before(async () => {
  globalThis.window = { setTimeout, clearTimeout }
  vite = await createServer({
    configFile: false,
    envDir: false,
    appType: 'custom',
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  })
  ;({ DataModeContext } = await vite.ssrLoadModule('/src/context/dataModeStore.ts'))
  ;({ ShipmentFormModal } = await vite.ssrLoadModule('/src/components/shipments/ShipmentFormModal.tsx'))
})

after(async () => {
  await vite?.close()
  delete globalThis.window
})

function location(id, code, { isActive = false, tv2Provenance = null } = {}) {
  return {
    id,
    code,
    name: `${code} location`,
    nodeType: code === 'PORT' ? 'seaport' : 'industrial_cluster',
    province: null,
    address: null,
    longitude: 106.1,
    latitude: 21.1,
    isActive,
    dataLabel: 'synthetic',
    sourceName: 'f2-shipment-options-test',
    sourceUrl: null,
    sourceRetrievedAt: null,
    tv2Provenance,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
  }
}

function render(locations, editing = null) {
  return renderToStaticMarkup(createElement(
    DataModeContext.Provider,
    { value: { dataMode: 'api', dataService: { createShipment: async () => ({}) } } },
    createElement(ShipmentFormModal, {
      open: true,
      editing,
      locations,
      locationsError: null,
      onClose() {},
      onSaved() {},
    }),
  ))
}

test('F2 accepts synthetic non-TV2 nodes and excludes unverified TV2 locations', () => {
  const markup = render([
    location('id-kcn', 'SYNTHETIC-ORIGIN', { isActive: false }),
    location('id-port', 'SYNTHETIC-DESTINATION', { isActive: true }),
    location('id-research', 'TV2-PENDING', {
      isActive: true,
      tv2Provenance: {
        sourceRecordId: 'TV2-PENDING',
        verificationStatus: 'PENDING',
        fieldVerified: false,
        logisticsReady: false,
      },
    }),
  ])
  const selects = [...markup.matchAll(/<select[^>]*>([\s\S]*?)<\/select>/g)]
    .slice(0, 2)
    .map(([, content]) => content)

  assert.equal(selects.length, 2)
  for (const content of selects) {
    assert.match(content, /value="id-kcn"/)
    assert.match(content, /value="id-port"/)
    assert.doesNotMatch(content, /value="id-research"/)
  }
  assert.match(selects[0], /SYNTHETIC-ORIGIN · SYNTHETIC-ORIGIN location/)
  assert.match(selects[1], /SYNTHETIC-DESTINATION · SYNTHETIC-DESTINATION location/)
  assert.doesNotMatch(markup, /disabled=""[^>]*>Tạo lô hàng/)
})

test('F2 disables shipment creation when no eligible locations exist', () => {
  const markup = render([location('id-research', 'TV2-PENDING', {
    isActive: true,
    tv2Provenance: {
      sourceRecordId: 'TV2-PENDING',
      verificationStatus: 'PENDING',
      fieldVerified: false,
      logisticsReady: false,
    },
  })])
  const selects = [...markup.matchAll(/<select[^>]*>([\s\S]*?)<\/select>/g)]
    .slice(0, 2)
    .map(([, content]) =>
      [...content.matchAll(/<option\b([^>]*)>/g)]
        .slice(1)
        .filter(([, attributes]) => !attributes.includes('disabled')).length,
    )

  assert.deepEqual(selects, [0, 0])
  assert.match(markup, /Chưa có địa điểm đủ điều kiện vận hành/)
  assert.match(markup, /disabled=""[^>]*>Tạo lô hàng/)
})


test('F2 explains excluded counts and accepts TV2 only with the existing verified readiness contract',()=>{
 const provenance={verificationStatus:'VERIFIED',fieldVerified:true,logisticsReady:true}
 const markup=render([location('one','ONE',{tv2Provenance:provenance}),location('two','TWO'),location('bad','BAD',{tv2Provenance:{...provenance,logisticsReady:false}})])
 assert.match(markup,/value="one"/);assert.doesNotMatch(markup,/value="bad"/)
 assert.match(markup,/Chỉ hiển thị địa điểm đủ điều kiện vận hành/);assert.match(markup,/1 địa điểm chưa đủ điều kiện/)
})
test('F2 edit preserves missing legacy location references as disabled view-only values without remapping',()=>{
 const origin=location('legacy-origin','LEGACY-O'),destination=location('legacy-destination','LEGACY-D')
 const markup=render([location('one','ONE'),location('two','TWO')],{referenceCode:'Legacy synthetic',originNodeId:origin.id,destinationNodeId:destination.id,originNode:origin,destinationNode:destination,containers20ft:1,containers40ft:0,readyAt:'2026-12-20T00:00:00Z',cutoffAt:'2026-12-21T00:00:00Z',dataLabel:'synthetic',sourceName:'synthetic fixture',sourceUrl:null,sourceRetrievedAt:null})
 assert.match(markup,/<option value="legacy-origin" disabled="" selected="">/)
 assert.match(markup,/<option value="legacy-destination" disabled="" selected="">/)
 assert.match(markup,/không tự thay thế/)
})
test('F2 one eligible location keeps save disabled and calls for two distinct endpoints',()=>{
 const markup=render([location('one','ONE')]);assert.match(markup,/2 địa điểm đủ điều kiện vận hành khác nhau/);assert.match(markup,/disabled=""[^>]*>Tạo lô hàng/)
})
