import { randomUUID } from 'node:crypto';
import { assertMigrationDatabase, parseManifest } from './role-migration';
import {
  isBusinessRole,
  permissionsFor,
  ROLE_PERMISSIONS,
} from './auth.permissions';
describe('RBAC v3 explicit single-role boundary and manifest', () => {
  const manifest = () => ({
    version: 'rbac-v3-mapping.v1',
    runId: randomUUID(),
    entries: [
      {
        userId: randomUUID(),
        expected: {
          roles: ['CATALOG_EDITOR'],
          active: true,
          authVersion: 1,
          rbacVersion: 'f14-mvp-rbac.v2',
        },
        targetRole: 'ADMIN',
        approval: {
          owner: 'synthetic owner',
          reference: 'synthetic decision only',
          approvedAt: '2026-12-16T00:00:00Z',
        },
      },
    ],
  });
  it('has exactly three runtime roles, reserved capabilities are not admin bypasses', () => {
    expect(Object.keys(ROLE_PERMISSIONS)).toEqual([
      'ADMIN',
      'PLANNER',
      'VIEWER',
    ]);
    expect(permissionsFor(['ADMIN'])).toContain('catalog:write');
    expect(permissionsFor(['ADMIN'])).not.toContain('shipment:write');
    expect(permissionsFor(['ADMIN'])).not.toContain('eir:review');
    expect(permissionsFor(['PLANNER'])).toContain('eir:review');
    expect(permissionsFor(['VIEWER'])).not.toContain('eir:read');
  });
  it.each([
    undefined,
    null,
    [],
    ['ADMIN', 'PLANNER'],
    ['ADMIN', 'ADMIN'],
    ['OCR_UPLOADER'],
    ['EIR_REVIEWER'],
    ['CATALOG_EDITOR'],
    ['SHIPMENT_EDITOR'],
    ['ROOT'],
    ['VIEWER', 'ROOT'],
  ])('rejects invalid role configuration %j without a 500', (roles) => {
    expect(isBusinessRole(roles)).toBe(false);
    expect(permissionsFor(roles)).toEqual([]);
  });
  it('requires an explicit target and owner reference', () => {
    expect(parseManifest(manifest()).entries[0].targetRole).toBe('ADMIN');
    const m = manifest();
    m.entries[0].approval.reference = '';
    expect(() => parseManifest(m)).toThrow();
  });
  it('allows explicit quarantine, never a default promotion', () => {
    const m = {
      ...manifest(),
      entries: [{ ...manifest().entries[0], targetRole: null }],
    };
    expect(parseManifest(m).entries[0].targetRole).toBeNull();
  });
  it('rejects duplicate users and unknown target roles', () => {
    const m = manifest();
    m.entries.push(m.entries[0]);
    expect(() => parseManifest(m)).toThrow();
    const bad = manifest();
    bad.entries[0].targetRole = 'ROOT';
    expect(() => parseManifest(bad)).toThrow();
  });
  it.each(['55433', '55434', '55439', '55442', '55447', '55449', '55460'])(
    'refuses existing accepted/demo DB port %s',
    (p) =>
      expect(() =>
        assertMigrationDatabase(
          'postgresql://u:p@127.0.0.1:' + p + '/demo_test',
        ),
      ).toThrow(),
  );
  it('allows only an independently provisioned loopback test database', () => {
    expect(() =>
      assertMigrationDatabase('postgresql://u:p@127.0.0.1:55451/rbac_test'),
    ).not.toThrow();
    expect(() =>
      assertMigrationDatabase('postgresql://u:p@example.com:55451/rbac_test'),
    ).toThrow();
  });
});
