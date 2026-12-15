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
    'uploadSessionEir(file)',
    'validateSessionEir(',
    'confirmSessionEir(detail, draft)',
    'rejectSessionEir(detail, reason)',
    'sessionEirAccess(capabilities, auth)',
  ])
    assert.ok(session.includes(call), call)
  assert.ok(!/dataService\./.test(session))
})
