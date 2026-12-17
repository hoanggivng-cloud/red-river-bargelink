import { randomUUID } from 'node:crypto';
import {
  manifestDigest,
  validateRoleDeployment,
  verifyRoleDeploymentTarget,
  type RoleDeploymentPermit,
} from './acceptance-role-deployment';
import {
  assertMigrationDatabase,
  type MigrationManifest,
} from './role-migration';
import type { Client } from 'pg';
const now = Date.now();
function fixture() {
  const approval = {
    owner: 'Synthetic test owner',
    reference: 'TEST ONLY; not an acceptance approval',
    approvedAt: new Date(now - 1000).toISOString(),
  };
  const manifest: MigrationManifest = {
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
        approval,
      },
    ],
  };
  const permit: RoleDeploymentPermit = {
    version: 'rbac-v3-deployment.v1',
    purpose: 'disposable-rehearsal',
    sourceSha: 'a'.repeat(40),
    manifestDigest: manifestDigest(manifest),
    target: {
      host: '127.0.0.1',
      port: 55619,
      database: 'role_deployment_test',
      databaseOid: '12345',
      systemIdentifier: '1234567890123456789',
      serverAddress: '172.17.0.2',
      serverPort: 5432,
      serverMajor: 16,
    },
    approval: {
      ...approval,
      status: 'APPROVED',
      expiresAt: new Date(now + 60000).toISOString(),
    },
    backup: {
      reference: 'Synthetic backup',
      restoreEvidence: 'Synthetic restore proof',
      restoredAt: approval.approvedAt,
    },
    accounts: manifest.entries.map((e) => ({
      userId: e.userId,
      status: 'APPROVED',
      ...approval,
    })),
  };
  return { permit, manifest };
}
describe('Explicit acceptance role deployment boundary', () => {
  const url =
    'postgresql://fixture:fixture@127.0.0.1:55619/role_deployment_test';
  const check = (
    p: unknown,
    m: unknown,
    connection = url,
    confirmation = 'DISPOSABLE_REHEARSAL_ONLY',
  ) =>
    validateRoleDeployment(p, m, connection, 'a'.repeat(40), confirmation, now);
  it('accepts a fully pinned synthetic rehearsal permit', () => {
    const f = fixture();
    expect(check(f.permit, f.manifest)).toBe(f.permit);
  });
  it.each([
    'host',
    'port',
    'database',
    'databaseOid',
    'systemIdentifier',
  ] as const)('fails closed on invalid target %s', (field) => {
    const f = fixture();
    (f.permit.target as unknown as Record<string, unknown>)[field] =
      field === 'port' ? 55449 : 'unexpected';
    expect(() => check(f.permit, f.manifest)).toThrow();
  });
  it.each([
    'approval',
    'backup',
    'accounts',
    'manifestDigest',
    'sourceSha',
  ] as const)('rejects incomplete %s', (key) => {
    const f = fixture();
    delete (f.permit as unknown as Record<string, unknown>)[key];
    expect(() => check(f.permit, f.manifest)).toThrow();
  });
  it('rejects PENDING, expired and changed per-user approval', () => {
    const f = fixture();
    f.permit.accounts[0].status = 'PENDING' as 'APPROVED';
    expect(() => check(f.permit, f.manifest)).toThrow();
    f.permit.accounts[0].status = 'APPROVED';
    f.permit.approval.expiresAt = new Date(now - 1).toISOString();
    expect(() => check(f.permit, f.manifest)).toThrow();
    f.permit.approval.expiresAt = new Date(now + 1000).toISOString();
    f.permit.accounts[0].reference = 'different';
    expect(() => check(f.permit, f.manifest)).toThrow();
  });
  it('requires separate explicit 5196 authorization, never changing the original CLI guard', () => {
    const f = fixture();
    f.permit.purpose = 'acceptance-5196';
    f.permit.target.port = 55449;
    f.permit.target.database = 'bargelink_tv2_live_main_latest_test';
    const accepted =
      'postgresql://fixture:fixture@127.0.0.1:55449/bargelink_tv2_live_main_latest_test';
    expect(() => assertMigrationDatabase(accepted)).toThrow();
    expect(() => check(f.permit, f.manifest, accepted)).toThrow();
    expect(
      check(
        f.permit,
        f.manifest,
        accepted,
        'EXECUTE_SEPARATELY_APPROVED_5196_CUTOVER',
      ),
    ).toBe(f.permit);
  });
  it('rejects URL query overrides and preserved databases disguised as rehearsal', () => {
    const f = fixture();
    expect(() =>
      check(f.permit, f.manifest, url + '?host=localhost'),
    ).toThrow();
    f.permit.target.database = 'bargelink_tv2_live_fake_test';
    expect(() =>
      check(
        f.permit,
        f.manifest,
        url.replace('role_deployment_test', f.permit.target.database),
      ),
    ).toThrow();
  });
  it('requires actual server identity and no competing DB clients', async () => {
    const { permit } = fixture();
    const row = {
      database: permit.target.database,
      oid: permit.target.databaseOid,
      system: permit.target.systemIdentifier,
      address: permit.target.serverAddress,
      port: 5432,
      version: 160000,
    };
    const query = jest
      .fn()
      .mockResolvedValueOnce({ rows: [{ ...row, system: 'wrong-cluster' }] });
    await expect(
      verifyRoleDeploymentTarget({ query } as unknown as Client, permit),
    ).rejects.toThrow();
    query
      .mockResolvedValueOnce({ rows: [row] })
      .mockResolvedValueOnce({ rows: [{ n: 1 }] });
    await expect(
      verifyRoleDeploymentTarget({ query } as unknown as Client, permit),
    ).rejects.toThrow();
    query
      .mockResolvedValueOnce({ rows: [row] })
      .mockResolvedValueOnce({ rows: [{ n: 0 }] });
    await expect(
      verifyRoleDeploymentTarget({ query } as unknown as Client, permit),
    ).resolves.toBeUndefined();
  });
});
