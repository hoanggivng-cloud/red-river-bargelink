import assert from 'node:assert/strict'
import { before, after, test } from 'node:test'
import { readFileSync } from 'node:fs'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'
let vite
before(async () => {
  vite = await createServer({
    configFile: false,
    envDir: false,
    appType: 'custom',
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  })
})
after(async () => {
  await vite.close()
})
const snapshot = {
  sourceAttemptNumber: 3,
  expectedRevision: 0,
  expectedSnapshotHash: 'a'.repeat(64),
}
const detail = () => ({
  document: {
    id: '00000000-0000-4000-8000-000000000001',
    status: 'pending',
    dataLabel: 'synthetic',
    sha256: 'a'.repeat(64),
    originalFilename: 'synthetic.pdf',
    confirmedFields: null,
  },
  attempts: [
    {
      attemptNumber: 3,
      ocrResult: JSON.parse(
        readFileSync(
          new URL(
            '../../../services/ocr/contract/examples/extract-response.pdf-text-valid.json',
            import.meta.url,
          ),
        ),
      ),
    },
  ],
  snapshot: {
    latestAttemptNumber: 3,
    reviewRevision: 0,
    snapshotHash: 'a'.repeat(64),
  },
  audit: [],
})
test('local demo fails closed and actual F3 controls reflect capability', async () => {
  const { canUseEirLocalDemo } = await vite.ssrLoadModule(
    '/src/utils/eirLocalDemoAccess.ts',
  )
  const { DataModeContext } = await vite.ssrLoadModule(
    '/src/context/dataModeStore.ts',
  )
  const { EirWorkspace } = await vite.ssrLoadModule(
    '/src/components/eir/EirWorkspace.tsx',
  )
  for (const state of [
    undefined,
    { kind: 'loading' },
    { kind: 'error' },
    { kind: 'ready', capabilities: {} },
    { kind: 'ready', capabilities: { eirBrowserMutations: true } },
  ]) {
    assert.equal(canUseEirLocalDemo(state), false)
    const html = renderToStaticMarkup(
      createElement(
        DataModeContext.Provider,
        { value: { dataMode: 'api', capabilities: state } },
        createElement(EirWorkspace),
      ),
    )
    assert.match(html, /<fieldset[^>]*disabled/)
    assert.match(html, /Chưa được phép tải lên hoặc review EIR/)
  }
  const html = renderToStaticMarkup(
    createElement(
      DataModeContext.Provider,
      {
        value: {
          dataMode: 'api',
          capabilities: { kind: 'ready', capabilities: { eirLocalDemo: true } },
        },
      },
      createElement(EirWorkspace),
    ),
  )
  assert.match(html, /<fieldset[^>]*disabled/) // M3/M5 remains closed even if local-demo reads exist.
  assert.doesNotMatch(html, /<option value="real"|<option value="estimated"/)
  assert.match(html, /synthetic/)
})
test('adapter sends exact displayed snapshot for confirm and reject', async () => {
  const api = await vite.ssrLoadModule('/src/api/eir.ts'),
    data = detail(),
    item = api.mapBackendDemoDetailToDocumentItem(data)
  assert.deepEqual(item.reviewSnapshot, snapshot)
  const original = globalThis.fetch
  globalThis.window = { setTimeout, clearTimeout }
  const requests = []
  globalThis.fetch = async (url, options) => {
    requests.push(JSON.parse(options.body))
    return new Response(JSON.stringify(data), { status: 200 })
  }
  try {
    await api.confirmLiveEirDocument(item.id, item.reviewSnapshot, [])
    await api.rejectLiveEirDocument(
      item.id,
      'synthetic rejection',
      item.reviewSnapshot,
    )
    for (const request of requests)
      for (const key of Object.keys(snapshot))
        assert.equal(request[key], snapshot[key])
    const { apiDataService } = await vite.ssrLoadModule(
      '/src/services/apiDataService.ts',
    )
    await assert.rejects(
      apiDataService.decideEirRecord(item.id, 1, 'confirmed', {}),
      /Thiếu phiên bản/,
    )
    assert.equal(requests.length, 2)
  } finally {
    globalThis.fetch = original
    delete globalThis.window
  }
})
test('F3 audit timeline renders metadata and unverified actor', async () => {
  const { EirAuditTimeline } = await vite.ssrLoadModule(
    '/src/components/eir/EirAuditTimeline.tsx',
  )
  const html = renderToStaticMarkup(
    createElement(EirAuditTimeline, {
      events: [
        {
          eventType: 'rejected',
          occurredAt: '2026-12-14T10:00:00Z',
          revision: 1,
          resultingStatus: 'rejected',
          sourceAttemptNumber: 3,
          actorVerification: 'unverified',
          actorSource: 'local_demo',
          reason: 'Sai container',
        },
      ],
    }),
  ).replaceAll('<!-- -->', '')
  for (const text of [
    'Đã từ chối',
    'pending → rejected',
    'Phiên bản review: 1',
    'OCR lần: 3',
    'Người thao tác: Chưa xác minh',
    'local_demo',
    'Sai container',
    '17:00',
  ])
    assert.ok(html.includes(text), text)
  assert.doesNotMatch(html, /Người thao tác: Đã xác minh/)
  assert.match(
    renderToStaticMarkup(createElement(EirAuditTimeline, { events: [] })),
    /Chưa có sự kiện/,
  )
})
test('400/401/403/404/409/500 cannot return a successful decision', async () => {
  const api = await vite.ssrLoadModule('/src/api/eir.ts'),
    { formatApiError } = await vite.ssrLoadModule('/src/api/client.ts')
  const original = globalThis.fetch
  globalThis.window = { setTimeout, clearTimeout }
  try {
    for (const status of [400, 401, 403, 404, 409, 500]) {
      globalThis.fetch = async () =>
        new Response(
          JSON.stringify({ statusCode: status, message: 'synthetic refusal' }),
          { status },
        )
      await assert.rejects(
        api.rejectLiveEirDocument('test', 'reason', snapshot),
        (error) => {
          assert.equal(error.statusCode, status)
          assert.ok(formatApiError(error).message)
          return true
        },
      )
    }
  } finally {
    globalThis.fetch = original
    delete globalThis.window
  }
})


test('M5 verified audit requires session source and never promotes synthetic provenance', async () => {
  const { EirAuditTimeline } = await vite.ssrLoadModule('/src/components/eir/EirAuditTimeline.tsx')
  const base = { eventType: 'confirmed', occurredAt: '2026-12-15T08:00:00Z', revision: 1, resultingStatus: 'confirmed', sourceAttemptNumber: 1, reason: null, actorVerification: 'verified' }
  const render = source => renderToStaticMarkup(createElement(EirAuditTimeline, { events: [{...base, actorSource: source}] })).replaceAll('<!-- -->', '')
  assert.match(render('session'), /Đã xác minh bởi Backend/)
  assert.match(render('session'), /15:00/)
  assert.match(render('session'), /không xác minh dữ liệu synthetic/)
  assert.doesNotMatch(render('local_demo'), /Người thao tác: Đã xác minh/)
  assert.doesNotMatch(render(undefined), /Người thao tác: Đã xác minh/)
})
