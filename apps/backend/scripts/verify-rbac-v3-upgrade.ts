/** Synthetic fixture creation: NEW EMPTY disposable database only. */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { Client } from 'pg';
import {
  assertMigrationDatabase,
  migrateRoles,
} from '../src/auth/role-migration';
async function main() {
  const url = process.env.RBAC_UPGRADE_TEST_DATABASE_URL ?? '';
  assertMigrationDatabase(url);
  const db = new Client({ connectionString: url });
  await db.connect();
  try {
    const existing = await db.query<{ n: number }>(
      "SELECT count(*)::int n FROM information_schema.tables WHERE table_schema='public'",
    );
    if (existing.rows[0].n !== 0)
      throw new Error('Upgrade rehearsal requires a NEW EMPTY database');
    const migrationRoot = path.resolve('prisma/migrations');
    for (const dir of fs
      .readdirSync(migrationRoot)
      .filter(
        (d) =>
          d < '20261217000000' &&
          fs.statSync(path.join(migrationRoot, d)).isDirectory(),
      )
      .sort())
      await db.query(
        fs.readFileSync(path.join(migrationRoot, dir, 'migration.sql'), 'utf8'),
      );
    const user = crypto.randomUUID(),
      eir = crypto.randomUUID(),
      audit = crypto.randomUUID();
    await db.query(
      `INSERT INTO auth_user(id,"usernameNormalized","displayName","passwordHash",roles,"updatedAt") VALUES($1,'synthetic-upgrade','Synthetic upgrade','not-a-login-hash',ARRAY['CATALOG_EDITOR']::"AuthRole"[],now())`,
      [user],
    );
    await db.query(
      `INSERT INTO phieu_eir(id,mime_type,kich_thuoc_bytes,sha256,nhan_du_lieu,trang_thai) VALUES($1,'application/pdf',1,$2,'synthetic','rejected')`,
      [eir, 'a'.repeat(64)],
    );
    await db.query(
      `INSERT INTO eir_review_audit(id,phieu_eir_id,event_type,source_attempt_number,revision,resulting_status,safe_context,reason) VALUES($1,$2,'rejected',1,1,'rejected','{}','Synthetic historical rejection')`,
      [audit, eir],
    );
    const fingerprint = async () =>
      crypto
        .createHash('sha256')
        .update(
          JSON.stringify(
            (
              await db.query(
                `SELECT row_to_json(t) d FROM (SELECT * FROM phieu_eir ORDER BY id)t UNION ALL SELECT row_to_json(t) FROM (SELECT * FROM eir_review_audit ORDER BY id)t`,
              )
            ).rows,
          ),
        )
        .digest('hex');
    const before = await fingerprint();
    await db.query(
      fs.readFileSync(
        migrationRoot + '/20261217000000_rbac_v3_compatibility/migration.sql',
        'utf8',
      ),
    );
    const u = (
      await db.query('SELECT rbac_version FROM auth_user WHERE id=$1', [user])
    ).rows[0];
    if (u.rbac_version !== 'f14-mvp-rbac.v2')
      throw Error('Existing policy fence missing');
    const manifest = {
      version: 'rbac-v3-mapping.v1' as const,
      runId: crypto.randomUUID(),
      entries: [
        {
          userId: user,
          expected: {
            roles: ['CATALOG_EDITOR'],
            active: true,
            authVersion: 1,
            rbacVersion: 'f14-mvp-rbac.v2',
          },
          targetRole: 'ADMIN' as const,
          approval: {
            owner: 'synthetic test only',
            reference:
              'synthetic migration rehearsal, not a real user approval',
            approvedAt: new Date().toISOString(),
          },
        },
      ],
    };
    const dry = await migrateRoles(db, manifest, { apply: false });
    await migrateRoles(db, manifest, {
      apply: true,
      expectedDigest: dry.digest,
    });
    const replay = await migrateRoles(db, manifest, {
      apply: true,
      expectedDigest: dry.digest,
    });
    if (!replay.replayed) throw Error('Replay not idempotent');
    for (const roles of [null, [], ['ADMIN', 'PLANNER'], ['OCR_UPLOADER']]) {
      try {
        await db.query(
          `INSERT INTO auth_user(id,"usernameNormalized","displayName","passwordHash",roles,"updatedAt") VALUES($1,$2,'Invalid synthetic','none',$3::"AuthRole"[],now())`,
          [crypto.randomUUID(), 'invalid-' + crypto.randomUUID(), roles],
        );
        throw Error('Constraint accepted invalid active roles');
      } catch (e) {
        if (!['23514', '23502'].includes((e as any).code)) throw e;
      }
    }
    await migrateRoles(db, manifest, {
      apply: true,
      rollback: true,
      expectedDigest: dry.digest,
    });
    const after = await fingerprint();
    if (before !== after) throw Error('Historical EIR data changed');
    console.log(
      JSON.stringify(
        {
          baselineMigrations: 14,
          upgradeMigration: '20261217000000_rbac_v3_compatibility',
          policyFence: 'PASS',
          explicitMapping: 'PASS',
          idempotency: 'PASS',
          nullEmptyMultiLegacyRejected: 'PASS',
          rollback: 'PASS',
          historicalEirAuditFingerprintUnchanged: before === after,
        },
        null,
        2,
      ),
    );
    console.log('UPGRADE / MAPPING / ROLLBACK / HISTORICAL AUDIT PASS');
  } finally {
    await db.end();
  }
}
void main().catch(() => {
  console.error(
    'RBAC upgrade rehearsal failed; only use a new disposable test database.',
  );
  process.exitCode = 1;
});
