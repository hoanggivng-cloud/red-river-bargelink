import assert from 'node:assert/strict'
import { before, after, test } from 'node:test'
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
after(async () => vite.close())
test('M5.1 upload and review require separate permissions and explicit session capability', async () => {
  const { sessionEirAccess } = await vite.ssrLoadModule(
    '/src/context/eirSessionAccess.ts',
  )
  const caps = {
    kind: 'ready',
    capabilities: { authentication: 'session', eirSessionWorkflow: true },
  }
  const state = (permissions) => ({
    kind: 'authenticated',
    busy: false,
    csrfToken: 'synthetic-token',
    session: {
      kind: 'authenticated',
      userId: 'synthetic-user',
      permissions,
      expiresAt: new Date(Date.now() + 3600000).toISOString(),
      idleExpiresAt: new Date(Date.now() + 1800000).toISOString(),
    },
  })
  assert.deepEqual(sessionEirAccess(caps, state(['eir:read', 'eir:upload'])), {
    canRead: true,
    canUpload: true,
    hasReview: false,
  })
  assert.deepEqual(sessionEirAccess(caps, state(['eir:read', 'eir:review'])), {
    canRead: true,
    canUpload: false,
    hasReview: true,
  })
  for (const auth of [
    { kind: 'anonymous' },
    state([]),
    { ...state(['eir:review']), csrfToken: null },
    { ...state(['eir:review']), busy: true },
  ])
    assert.equal(sessionEirAccess(caps, auth).hasReview, false)
  for (const capabilities of [
    { kind: 'loading' },
    { kind: 'error' },
    {
      kind: 'ready',
      capabilities: { eirBrowserMutations: true, authentication: 'session' },
    },
    {
      kind: 'ready',
      capabilities: { eirSessionWorkflow: true, authentication: 'none' },
    },
  ])
    assert.equal(
      sessionEirAccess(capabilities, state(['eir:upload', 'eir:review']))
        .canUpload,
      false,
    )
})
test('M5.1 snapshot adapter rejects absent evidence and keeps exact displayed snapshot', async () => {
  const { sessionSnapshot } = await vite.ssrLoadModule('/src/api/eirSession.ts')
  assert.throws(() => sessionSnapshot({ snapshot: null }))
  for(const snapshot of [{latestAttemptNumber:0,reviewRevision:0,snapshotHash:'a'.repeat(64)},{latestAttemptNumber:1,reviewRevision:-1,snapshotHash:'a'.repeat(64)},{latestAttemptNumber:1,reviewRevision:0,snapshotHash:'invalid'}])assert.throws(()=>sessionSnapshot({snapshot}))
  assert.deepEqual(
    sessionSnapshot({
      snapshot: {
        latestAttemptNumber: 3,
        reviewRevision: 2,
        snapshotHash: 'a'.repeat(64),
      },
    }),
    {
      expectedAttemptNumber: 3,
      expectedRevision: 2,
      expectedSnapshotHash: 'a'.repeat(64),
    },
  )
})
test('M5.1 session EIR workspace only uses CSS classes that the TV6 styles define', async () => {
  const { readFile } = await import('node:fs/promises')
  const read = (path) => readFile(new URL(path, import.meta.url), 'utf8')
  const source = await read('../src/components/eir/SessionEirWorkspace.tsx')
  const css = (
    await Promise.all(
      [
        '../src/App.css',
        '../src/components/eir/sessionEirWorkspace.css',
        '../src/components/eir/eirAuditTimeline.css',
      ].map(read),
    )
  ).join('\n')
  const designPrefix =
    /^(?:eir-|session-eir|btn|f4-|form-|field-|feedback-banner|checkbox-field|cell-|detail-|page-stack|action-row)/
  const staticClasses = [...source.matchAll(/className="([^"]+)"/g)].flatMap(
    (m) => m[1].split(/\s+/),
  )
  // Dynamic classes must come from complete string literals (no templates),
  // so every class name the component can render appears in the source.
  assert.ok(!/className=\{`/.test(source), 'template class names are not checked')
  const literalClasses = [...source.matchAll(/'([a-z0-9_ -]+)'/g)]
    .flatMap((m) => m[1].split(/\s+/))
    .filter((name) => designPrefix.test(name))
  const classes = new Set([...staticClasses, ...literalClasses].filter(Boolean))
  assert.ok(classes.size > 30)
  for (const name of [
    'eir-field-card--review',
    'eir-status-dot--empty',
    'eir-queue-item--active',
  ])
    assert.ok(classes.has(name), name)
  const missing = [...classes].filter(
    (name) =>
      !new RegExp(`\\.${name.replace(/[-_]/g, '\\$&')}(?![\\w-])`).test(css),
  )
  assert.deepEqual(missing, [])
})

test('F3 session and TV6 EIR workspaces share one three-card layout', async () => {
  const { readFile } = await import('node:fs/promises')
  const read = (path) => readFile(new URL(path, import.meta.url), 'utf8')
  const session = await read('../src/components/eir/SessionEirWorkspace.tsx')
  const tv6 = await read('../src/components/eir/EirWorkspace.tsx')
  for (const marker of [
    'title="1. Tiếp nhận chứng từ EIR &amp; chạy OCR"',
    'title="2. Xem trước chứng từ gốc"',
    'title="3. Kết quả đọc OCR, đối soát &amp; xác nhận (F3)"',
    'className="eir-intake-grid"',
    'className="eir-queue-list"',
    'className="eir-demo-grid"',
    'className="eir-form-grid"',
    'className="eir-actions-bar"',
    "from './eirPresentation'",
    '<EirAuditTimeline events=',
  ]) {
    assert.ok(session.includes(marker), `session workspace: ${marker}`)
    assert.ok(tv6.includes(marker), `TV6 workspace: ${marker}`)
  }
  // The session workspace keeps its own Backend-session workflow.
  for (const call of [
    'uploadSessionEir(file, key, acknowledged)',
    'validateSessionEir(',
    'confirmSessionEir(detail, draft)',
    'rejectSessionEir(detail, reason)',
    'sessionEirAccess(capabilities, auth)',
  ])
    assert.ok(session.includes(call), call)
  assert.ok(!/dataService\./.test(session))
})

test('F3 integrity: upload sends a per-file Idempotency-Key and the duplicate flag only on acknowledgement', async () => {
  const { uploadSessionEir, newIdempotencyKey } = await vite.ssrLoadModule(
    '/src/api/eirSession.ts',
  )
  const calls = []
  const originalFetch = globalThis.fetch
  globalThis.window ??= globalThis
  globalThis.window.setTimeout ??= setTimeout
  globalThis.window.clearTimeout ??= clearTimeout
  globalThis.fetch = async (url, init) => {
    calls.push({ url, init })
    return new Response(JSON.stringify({ document: { id: 'x' } }), {
      status: 201,
      headers: { 'Content-Type': 'application/json' },
    })
  }
  try {
    const key = newIdempotencyKey()
    assert.match(key, /^eir-[0-9a-f-]{36}$/)
    assert.notEqual(key, newIdempotencyKey())
    const file = new File([new Uint8Array([1, 2, 3])], 'synthetic.pdf', {
      type: 'application/pdf',
    })
    await uploadSessionEir(file, key)
    await uploadSessionEir(file, key, true)
    assert.equal(calls.length, 2)
    for (const call of calls) {
      assert.match(String(call.url), /\/eirs\/session\/documents$/)
      assert.equal(call.init.headers['Idempotency-Key'], key)
    }
    assert.equal(calls[0].init.body.get('duplicateAcknowledged'), null)
    assert.equal(calls[1].init.body.get('duplicateAcknowledged'), 'true')
    assert.equal(calls[0].init.body.get('dataLabel'), 'synthetic')
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('F3 integrity: browser SHA-256 of the original matches the document digest', async () => {
  const { sha256Hex } = await vite.ssrLoadModule('/src/api/eirSession.ts')
  const bytes = new TextEncoder().encode('synthetic EIR')
  assert.equal(
    await sha256Hex(new Blob([bytes])),
    (await import('node:crypto'))
      .createHash('sha256')
      .update(bytes)
      .digest('hex'),
  )
})

test('F3 integrity: reviewer must open a stored original before confirming, and the preview never trusts a mismatched digest', async () => {
  const { readFile } = await import('node:fs/promises')
  const read = (path) => readFile(new URL(path, import.meta.url), 'utf8')
  const workspace = await read('../src/components/eir/SessionEirWorkspace.tsx')
  const preview = await read(
    '../src/components/eir/SessionEirOriginalPreview.tsx',
  )
  const css = await read('../src/components/eir/sessionEirWorkspace.css')
  assert.match(workspace, /originalRequired = detail\?\.original\?\.available === true/)
  assert.match(workspace, /!originalInspected \|\|/)
  assert.match(workspace, /e\.code === 'EIR_DUPLICATE_CONTENT'/)
  assert.match(preview, /digest !== detail\.document\.sha256/)
  assert.match(preview, /URL\.revokeObjectURL/)
  assert.ok(!/dangerouslySetInnerHTML/.test(preview))
  for (const name of [
    ...preview.matchAll(/className="([^"]+)"/g),
    ...workspace.matchAll(/className="(session-eir__[^"]+)"/g),
  ].flatMap((m) => m[1].split(/\s+/)).filter((n) => n.startsWith('session-eir__')))
    assert.match(css, new RegExp(`\\.${name}(?![\\w-])`), name)
})
test('F10 session statistics read the PostgreSQL endpoint and never mix the local-demo store', async () => {
  const fs = await import('node:fs/promises')
  const panel = await fs.readFile(new URL('../src/components/eir/SessionEirTravelTimePanel.tsx', import.meta.url), 'utf8')
  assert.match(panel, /eirSessionWorkflow === true/)
  assert.match(panel, /hasSessionPermission\('eir:read', auth\)/)
  assert.doesNotMatch(panel, /eirs\/local-demo/)
  const original = globalThis.fetch
  const urls = []
  globalThis.fetch = async (url) => {
    urls.push(String(url))
    return new Response(JSON.stringify({ counts: {}, exclusions: [], response: null }), { status: 200, headers: { 'Content-Type': 'application/json' } })
  }
  try {
    const { fetchSessionTravelTimes } = await vite.ssrLoadModule('/src/api/eirSession.ts')
    await fetchSessionTravelTimes(3)
  } finally {
    globalThis.fetch = original
  }
  assert.equal(urls.length, 1)
  assert.match(urls[0], /\/eirs\/session\/statistics\/travel-times\?minSamples=3$/)
})
