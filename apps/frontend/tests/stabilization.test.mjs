import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { createServer } from 'vite'

let vite
const load = (path) => vite.ssrLoadModule(`/src/${path}`)

before(async () => {
  vite = await createServer({
    configFile: false,
    envDir: false,
    appType: 'custom',
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  })
})

after(async () => {
  await vite?.close()
})

// AUD-01 — the browser only enables Backend writes when the server says so.
test('AUD-01: capability parsing fails closed on anything but explicit true', async () => {
  const { parseServerCapabilities, CLOSED_CAPABILITIES } = await load('api/capabilities.ts')
  assert.deepEqual(parseServerCapabilities(null), CLOSED_CAPABILITIES)
  assert.deepEqual(parseServerCapabilities('yes'), CLOSED_CAPABILITIES)
  const parsed = parseServerCapabilities({
    catalogWrites: 'true',
    planCreate: 1,
    eirResearchRead: true,
    authentication: 'none',
  })
  assert.equal(parsed.catalogWrites, false)
  assert.equal(parsed.planCreate, false)
  assert.equal(parsed.eirResearchRead, true)
  assert.equal(parseServerCapabilities({ catalogWrites: true }).catalogWrites, true)
})

test('AUD-01: Backend write access is closed while loading, on error and when the server is read-only', async () => {
  const { resolveCatalogWriteAccess } = await load('context/writeAccess.ts')
  const { CLOSED_CAPABILITIES } = await load('api/capabilities.ts')
  for (const state of [
    { kind: 'loading' },
    { kind: 'error' },
    { kind: 'ready', capabilities: CLOSED_CAPABILITIES },
  ]) {
    const access = resolveCatalogWriteAccess('api', state)
    assert.equal(access.canWrite, false)
    assert.match(access.reason, /khóa|chỉ đọc|Đang kiểm tra/)
  }
  assert.deepEqual(
    resolveCatalogWriteAccess('api', {
      kind: 'ready',
      capabilities: { ...CLOSED_CAPABILITIES, catalogWrites: true },
    }),
    { canWrite: true, reason: null },
  )
  // Mock mode only touches the in-browser simulation store.
  assert.equal(resolveCatalogWriteAccess('mock', { kind: 'error' }).canWrite, true)
})

test('AUD-01: a server 403 write refusal is explained in Vietnamese without leaking internals', async () => {
  const { ApiClientError, formatApiError } = await load('api/client.ts')
  const original = globalThis.fetch
  const hadWindow = 'window' in globalThis
  if (!hadWindow) globalThis.window = globalThis
  globalThis.fetch = async () =>
    new Response(
      JSON.stringify({ statusCode: 403, code: 'CATALOG_WRITES_DISABLED', message: 'Catalogue and shipment writes are disabled' }),
      { status: 403, headers: { 'Content-Type': 'application/json' } },
    )
  try {
    const { apiPost } = await load('api/client.ts')
    await assert.rejects(apiPost('/shipments', {}), (error) => {
      assert.ok(error instanceof ApiClientError)
      assert.equal(error.statusCode, 403)
      assert.equal(error.code, 'CATALOG_WRITES_DISABLED')
      const formatted = formatApiError(error)
      assert.match(formatted.message, /chế độ chỉ đọc/)
      assert.doesNotMatch(formatted.message, /Catalogue|disabled/)
      return true
    })
  } finally {
    globalThis.fetch = original
    if (!hadWindow) delete globalThis.window
  }
})
