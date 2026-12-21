import assert from 'node:assert/strict'
import { before, after, test } from 'node:test'
import { createServer } from 'vite'
let vite, resolve
before(async () => {
  vite = await createServer({
    configFile: false,
    envDir: false,
    appType: 'custom',
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  })
  resolve = (await vite.ssrLoadModule('/src/context/businessAccess.ts'))
    .resolveBusinessAccess
})
after(async () => {
  await vite.close()
})
const auth = (permissions = []) => ({
  kind: 'authenticated',
  busy: false,
  csrfToken: 'csrf-memory',
  session: {
    kind: 'authenticated',
    roles: ['PLANNER'],
    permissions,
    expiresAt: new Date(Date.now() + 100000).toISOString(),
    idleExpiresAt: new Date(Date.now() + 10000).toISOString(),
  },
})
const caps = {
  kind: 'ready',
  capabilities: { authentication: 'session', catalogWrites: true },
}
test('authenticated read-only role is identified even while capability is unavailable', () => {
  for (const c of [
    caps,
    { kind: 'error' },
    { kind: 'loading' },
    { kind: 'ready', capabilities: { catalogWrites: false } },
  ]) {
    const r = resolve('shipmentWrite', 'api', c, auth(['shipment:read']))
    assert.equal(r.canWrite, false)
    assert.equal(r.blockedBy, 'role')
    assert.match(r.reason, /Vai trò hiện tại được phép tra cứu/)
    assert.doesNotMatch(r.reason, /chưa được xác nhận/)
  }
})
test('expired, anonymous, and lost-CSRF sessions offer recovery instead of role denial', () => {
  for (const a of [
    { kind: 'expired', session: null },
    { kind: 'anonymous', session: null },
    { ...auth(['shipment:write']), csrfToken: null },
    {
      ...auth(['shipment:write']),
      session: {
        ...auth().session,
        permissions: ['shipment:write'],
        expiresAt: '2000-01-01T00:00:00Z',
      },
    },
  ]) {
    const r = resolve('shipmentWrite', 'api', caps, a)
    assert.equal(r.canWrite, false)
    assert.equal(r.blockedBy, 'session')
    assert.match(r.reason, /phiên|Phiên/)
    assert.doesNotMatch(r.reason, /Vai trò hiện tại/)
  }
})
test('permitted but disabled capability does not blame role or enable writes', () => {
  const a = auth(['shipment:write'])
  const r = resolve(
    'shipmentWrite',
    'api',
    {
      kind: 'ready',
      capabilities: { authentication: 'session', catalogWrites: false },
    },
    a,
  )
  assert.equal(r.canWrite, false)
  assert.equal(r.blockedBy, 'capability')
  assert.match(r.reason, /Vai trò có quyền thao tác/)
  assert.equal(resolve('shipmentWrite', 'api', caps, a).canWrite, true)
})
