import { createHash } from 'node:crypto';
import type { Client } from 'pg';
import {
  assertMigrationDatabase,
  parseManifest,
  type MigrationManifest,
} from './role-migration';

/** Offline owner authorization is checked by the release operator, not authenticated by JSON. */
export interface RoleDeploymentPermit {
  version: 'rbac-v3-deployment.v1';
  purpose: 'acceptance-5196' | 'disposable-rehearsal';
  sourceSha: string;
  manifestDigest: string;
  target: {
    host: string;
    port: number;
    database: string;
    databaseOid: string;
    systemIdentifier: string;
    serverAddress: string;
    serverPort: number;
    serverMajor: number;
  };
  approval: {
    status: 'APPROVED';
    owner: string;
    reference: string;
    approvedAt: string;
    expiresAt: string;
  };
  backup: { reference: string; restoreEvidence: string; restoredAt: string };
  accounts: Array<{
    userId: string;
    status: 'APPROVED';
    owner: string;
    reference: string;
    approvedAt: string;
  }>;
}
function requireValue(value: unknown): asserts value {
  if (!value) throw new Error('Deployment permit rejected');
}
function text(value: unknown) {
  return typeof value === 'string' && value.trim().length > 0;
}
function past(value: unknown, now: number) {
  return (
    typeof value === 'string' &&
    Number.isFinite(Date.parse(value)) &&
    Date.parse(value) <= now
  );
}
export function manifestDigest(manifest: MigrationManifest) {
  return createHash('sha256').update(JSON.stringify(manifest)).digest('hex');
}
export function validateRoleDeployment(
  raw: unknown,
  manifestRaw: unknown,
  url: string,
  sourceSha: string,
  confirmation: string | undefined,
  now = Date.now(),
): RoleDeploymentPermit {
  const p = raw as RoleDeploymentPermit;
  const m = parseManifest(manifestRaw);
  const u = new URL(url);
  requireValue(p && p.version === 'rbac-v3-deployment.v1');
  requireValue(
    p.purpose === 'acceptance-5196' || p.purpose === 'disposable-rehearsal',
  );
  requireValue(/^[a-f0-9]{40}$/.test(p.sourceSha) && p.sourceSha === sourceSha);
  requireValue(
    /^[a-f0-9]{64}$/.test(p.manifestDigest) &&
      p.manifestDigest === manifestDigest(m),
  );
  requireValue(
    p.approval?.status === 'APPROVED' &&
      text(p.approval.owner) &&
      text(p.approval.reference),
  );
  requireValue(
    past(p.approval.approvedAt, now) && Date.parse(p.approval.expiresAt) > now,
  );
  requireValue(
    Date.parse(p.approval.expiresAt) - Date.parse(p.approval.approvedAt) <=
      86400000,
  );
  requireValue(
    text(p.backup?.reference) &&
      text(p.backup.restoreEvidence) &&
      past(p.backup.restoredAt, now),
  );
  requireValue(p.target && p.target.host === '127.0.0.1');
  requireValue(
    ['postgres:', 'postgresql:'].includes(u.protocol) &&
      u.hostname === p.target.host,
  );
  requireValue(
    !u.search &&
      !u.hash &&
      Number(u.port) === p.target.port &&
      decodeURIComponent(u.pathname.slice(1)) === p.target.database,
  );
  requireValue(
    Number.isInteger(p.target.port) &&
      p.target.port > 1024 &&
      p.target.port <= 65535,
  );
  requireValue(
    /^\d+$/.test(p.target.databaseOid) &&
      /^\d{10,20}$/.test(p.target.systemIdentifier),
  );
  requireValue(
    text(p.target.serverAddress) &&
      p.target.serverPort === 5432 &&
      p.target.serverMajor >= 16,
  );
  if (p.purpose === 'acceptance-5196') {
    requireValue(
      p.target.port === 55449 &&
        p.target.database === 'bargelink_tv2_live_main_latest_test',
    );
    requireValue(confirmation === 'EXECUTE_SEPARATELY_APPROVED_5196_CUTOVER');
  } else {
    assertMigrationDatabase(url);
    requireValue(!p.target.database.startsWith('bargelink_tv2_live_'));
    requireValue(confirmation === 'DISPOSABLE_REHEARSAL_ONLY');
  }
  requireValue(
    Array.isArray(p.accounts) && p.accounts.length === m.entries.length,
  );
  requireValue(
    new Set(p.accounts.map((a) => a.userId)).size === p.accounts.length,
  );
  for (const entry of m.entries) {
    const a = p.accounts.find((a) => a.userId === entry.userId);
    requireValue(
      a?.status === 'APPROVED' &&
        a.owner === entry.approval.owner &&
        a.reference === entry.approval.reference &&
        a.approvedAt === entry.approval.approvedAt,
    );
  }
  return p;
}
/** Runs on the SAME connection/transaction as the mapping, before any mutation. */
export async function verifyRoleDeploymentTarget(
  db: Client,
  p: RoleDeploymentPermit,
) {
  const row = (
    await db.query<{
      database: string;
      oid: string;
      system: string;
      address: string;
      port: number;
      version: number;
    }>(`SELECT current_database() AS database, (SELECT oid::text FROM pg_database WHERE datname=current_database()) AS oid,
      (SELECT system_identifier::text FROM pg_control_system()) AS system,
      inet_server_addr()::text AS address, inet_server_port() AS port,
      current_setting('server_version_num')::int AS version`)
  ).rows[0];
  requireValue(
    row.database === p.target.database &&
      row.oid === p.target.databaseOid &&
      row.system === p.target.systemIdentifier,
  );
  requireValue(
    row.address === p.target.serverAddress &&
      row.port === p.target.serverPort &&
      Math.floor(row.version / 10000) === p.target.serverMajor,
  );
  // Maintenance is independently checked; no web application connection may remain.
  const peers = (
    await db.query<{
      n: number;
    }>(`SELECT count(*)::int AS n FROM pg_stat_activity
    WHERE datname=current_database() AND pid<>pg_backend_pid() AND backend_type='client backend'`)
  ).rows[0].n;
  requireValue(peers === 0);
}
