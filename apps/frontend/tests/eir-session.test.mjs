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
  const source = await readFile(
    new URL('../src/components/eir/SessionEirWorkspace.tsx', import.meta.url),
    'utf8',
  )
  const css = (
    await Promise.all(
      ['../src/App.css', '../src/components/eir/sessionEirWorkspace.css'].map(
        (path) => readFile(new URL(path, import.meta.url), 'utf8'),
      ),
    )
  ).join('\n')
  const classes = new Set(
    [...source.matchAll(/className="([^"]+)"/g)].flatMap((m) =>
      m[1].split(/\s+/).filter(Boolean),
    ),
  )
  assert.ok(classes.size > 10)
  assert.ok(!/className=\{/.test(source), 'dynamic classes are not checked')
  const missing = [...classes].filter(
    (name) =>
      !new RegExp(`\\.${name.replace(/[-_]/g, '\\$&')}(?![\\w-])`).test(css),
  )
  assert.deepEqual(missing, [])
})
