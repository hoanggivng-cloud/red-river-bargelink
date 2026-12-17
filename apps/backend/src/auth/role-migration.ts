import { createHash } from 'node:crypto';
import type { Client } from 'pg';
import {
  isBusinessRole,
  PERMISSION_VERSION,
  type BusinessRole,
} from './auth.permissions';
export interface Mapping {
  userId: string;
  expected: {
    roles: string[];
    active: boolean;
    authVersion: number;
    rbacVersion: string;
  };
  targetRole: BusinessRole | null;
  approval: { owner: string; reference: string; approvedAt: string };
}
export interface MigrationManifest {
  version: 'rbac-v3-mapping.v1';
  runId: string;
  entries: Mapping[];
}
const uuid =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const legacy = new Set([
  'ADMIN',
  'PLANNER',
  'VIEWER',
  'OCR_UPLOADER',
  'EIR_REVIEWER',
  'CATALOG_EDITOR',
  'SHIPMENT_EDITOR',
]);
export function parseManifest(raw: unknown): MigrationManifest {
  const x = raw as MigrationManifest;
  if (
    !x ||
    x.version !== 'rbac-v3-mapping.v1' ||
    !uuid.test(x.runId) ||
    !Array.isArray(x.entries) ||
    !x.entries.length ||
    x.entries.length > 10000
  )
    throw new Error('Invalid migration manifest');
  const seen = new Set<string>();
  for (const m of x.entries) {
    const e = m.expected,
      a = m.approval;
    if (
      !uuid.test(m.userId) ||
      seen.has(m.userId) ||
      !e ||
      !Array.isArray(e.roles) ||
      !e.roles.length ||
      new Set(e.roles).size !== e.roles.length ||
      e.roles.some((r) => !legacy.has(r)) ||
      typeof e.active !== 'boolean' ||
      !Number.isSafeInteger(e.authVersion) ||
      e.authVersion < 1 ||
      !['f14-mvp-rbac.v2', PERMISSION_VERSION].includes(e.rbacVersion) ||
      (m.targetRole !== null && !isBusinessRole([m.targetRole])) ||
      !a ||
      !a.owner?.trim() ||
      !a.reference?.trim() ||
      !Number.isFinite(Date.parse(a.approvedAt)) ||
      Date.parse(a.approvedAt) > Date.now()
    )
      throw new Error('Missing explicit approval or invalid user mapping');
    seen.add(m.userId);
  }
  return x;
}
export function assertMigrationDatabase(url: string) {
  const u = new URL(url);
  if (
    !['postgres:', 'postgresql:'].includes(u.protocol) ||
    !['127.0.0.1', 'localhost', '[::1]'].includes(u.hostname) ||
    !decodeURIComponent(u.pathname).endsWith('_test') ||
    ['55433', '55434', '55439', '55442', '55447', '55449', '55460'].includes(
      u.port,
    )
  )
    throw new Error(
      'Migration tool is restricted to a separately provisioned local *_test database; acceptance databases are denied',
    );
}
/** Caller supplies a pinned approved manifest. No implicit mapping, user creation or deletion. */
export async function migrateRoles(
  db: Client,
  manifest: MigrationManifest,
  options: {
    apply: boolean;
    rollback?: boolean;
    expectedDigest?: string;
    verifyTarget?: (db: Client) => Promise<void>;
  },
) {
  parseManifest(manifest);
  const digest = createHash('sha256')
    .update(JSON.stringify(manifest))
    .digest('hex');
  if (options.apply && options.expectedDigest !== digest)
    throw new Error('Approved manifest digest must match exactly');
  const reason =
    (options.rollback ? 'RBAC_V3_ROLLBACK:' : 'RBAC_V3:') + digest.slice(0, 40);
  await db.query('BEGIN');
  try {
    await db.query('SELECT pg_advisory_xact_lock(140020261215::bigint)');
    await options.verifyTarget?.(db);
    const rows = (
      await db.query(
        'SELECT id,roles::text[] AS roles,active,"authVersion",rbac_version FROM auth_user ORDER BY id FOR UPDATE',
      )
    ).rows as Array<{
      id: string;
      roles: string[];
      active: boolean;
      authVersion: number;
      rbac_version: string;
    }>;
    const done = (
      await db.query<{ n: number }>(
        'SELECT count(*)::int n FROM auth_event WHERE "safeReasonCode"=$1 AND type=\'SESSION_REVOKED\'',
        [reason],
      )
    ).rows[0].n;
    const ids = new Set(manifest.entries.map((m) => m.userId));
    if (
      !options.rollback &&
      rows.some(
        (u) =>
          u.active &&
          (!isBusinessRole(u.roles) || u.rbac_version !== PERMISSION_VERSION) &&
          !ids.has(u.id),
      )
    )
      throw new Error(
        'Unmapped active accounts: explicit approved mapping or quarantine required',
      );
    for (const m of manifest.entries) {
      const u = rows.find((u) => u.id === m.userId);
      if (!u) throw new Error('Approved user does not exist');
      const target = {
        roles: m.targetRole === null ? m.expected.roles : [m.targetRole],
        active: m.targetRole === null ? false : m.expected.active,
        version:
          m.targetRole === null ? m.expected.rbacVersion : PERMISSION_VERSION,
      };
      if (done) {
        const expected = options.rollback
          ? {
              roles: m.expected.roles,
              active: m.expected.active,
              version: m.expected.rbacVersion,
            }
          : target;
        if (
          u.authVersion !==
            m.expected.authVersion + (options.rollback ? 2 : 1) ||
          JSON.stringify(u.roles) !== JSON.stringify(expected.roles) ||
          u.active !== expected.active ||
          u.rbac_version !== expected.version
        )
          throw new Error('Applied manifest state has drifted');
        continue;
      }
      const expected = options.rollback
        ? target
        : {
            roles: m.expected.roles,
            active: m.expected.active,
            version: m.expected.rbacVersion,
          };
      if (
        u.authVersion !== m.expected.authVersion + (options.rollback ? 1 : 0) ||
        JSON.stringify(u.roles) !== JSON.stringify(expected.roles) ||
        u.active !== expected.active ||
        u.rbac_version !== expected.version
      )
        throw new Error(
          'Approval precondition mismatch; obtain a new manifest',
        );
    }
    if (done && done !== manifest.entries.length)
      throw new Error('Incomplete migration journal');
    if (!options.apply || done) {
      await db.query('ROLLBACK');
      return {
        digest,
        users: manifest.entries.length,
        applied: false,
        replayed: !!done,
      };
    }
    // Rollback is a maintenance-only schema compatibility operation, never a token resurrection.
    if (options.rollback)
      await db.query(
        'ALTER TABLE auth_user DROP CONSTRAINT IF EXISTS auth_user_active_business_role_v3_check',
      );
    for (const m of manifest.entries) {
      const roles = options.rollback
        ? m.expected.roles
        : m.targetRole === null
          ? m.expected.roles
          : [m.targetRole];
      const active = options.rollback
        ? m.expected.active
        : m.targetRole === null
          ? false
          : m.expected.active;
      const version = options.rollback
        ? m.expected.rbacVersion
        : m.targetRole === null
          ? m.expected.rbacVersion
          : PERMISSION_VERSION;
      await db.query(
        'UPDATE auth_user SET roles=$1::"AuthRole"[],active=$2,"authVersion"="authVersion"+1,rbac_version=$3,"updatedAt"=clock_timestamp() WHERE id=$4::uuid',
        [roles, active, version, m.userId],
      );
      await db.query(
        'UPDATE auth_session SET "revokedAt"=clock_timestamp() WHERE "userId"=$1::uuid AND "revokedAt" IS NULL',
        [m.userId],
      );
      await db.query(
        'INSERT INTO auth_event(id,type,"targetUserId","safeReasonCode","requestId") VALUES(gen_random_uuid(),\'SESSION_REVOKED\',$1::uuid,$2,$3::uuid)',
        [m.userId, reason, manifest.runId],
      );
    }
    if (!options.rollback)
      await db.query(
        'ALTER TABLE auth_user VALIDATE CONSTRAINT auth_user_active_business_role_v3_check',
      );
    if (options.rollback)
      await db.query(
        `ALTER TABLE auth_user ADD CONSTRAINT auth_user_active_business_role_v3_check CHECK (NOT active OR (rbac_version='f14-mvp-rbac.v3' AND roles IS NOT NULL AND cardinality(roles)=1 AND array_ndims(roles)=1 AND array_lower(roles,1)=1 AND roles[1] IS NOT NULL AND roles[1] IN ('ADMIN'::"AuthRole",'PLANNER'::"AuthRole",'VIEWER'::"AuthRole"))) NOT VALID`,
      );
    await db.query('COMMIT');
    return {
      digest,
      users: manifest.entries.length,
      applied: true,
      replayed: false,
    };
  } catch (e) {
    await db.query('ROLLBACK');
    throw e;
  }
}
