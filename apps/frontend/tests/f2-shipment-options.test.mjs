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

function render(locations) {
  return renderToStaticMarkup(createElement(
    DataModeContext.Provider,
    { value: { dataMode: 'api', dataService: { createShipment: async () => ({}) } } },
    createElement(ShipmentFormModal, {
      open: true,
      editing: null,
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
    assert.match(content, /<option value="id-research" disabled="">TV2-PENDING/)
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
  assert.match(markup, /Cần tối thiểu 2 địa điểm đủ điều kiện/)
  assert.match(markup, /disabled=""[^>]*>Tạo lô hàng/)
})
