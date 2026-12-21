/** Destructive rehearsal: NEW migrated-v2 disposable DB and synthetic fixtures ONLY. */
import assert from 'node:assert/strict';
import { randomBytes, randomUUID, createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { Client } from 'pg';
import { ConfigService } from '@nestjs/config';
import { AuthService } from '../src/auth/auth.service';
import { PasswordHasher } from '../src/auth/password-hasher';
import { PrismaService } from '../src/prisma/prisma.service';
import { testAuthConfig } from '../src/auth/auth.test-fixture';
import { validateEnvironment } from '../src/config/environment';
import { permissionsFor } from '../src/auth/auth.permissions';
import {
  assertMigrationDatabase,
  migrateRoles,
  type MigrationManifest,
} from '../src/auth/role-migration';
import {
  manifestDigest,
  validateRoleDeployment,
  verifyRoleDeploymentTarget,
  type RoleDeploymentPermit,
} from '../src/auth/acceptance-role-deployment';
const historical = 'b9ba6010b315d30ebff4843efec28230ebde5c0a';
async function main() {
  const url = process.env.RBAC_REHEARSAL_DATABASE_URL ?? '';
  assertMigrationDatabase(url);
  if (!new URL(url).pathname.startsWith('/rbac_cutover_rehearsal_'))
    throw Error('Dedicated rehearsal DB name required');
  const oldRoot = resolve(process.env.RBAC_V2_SOURCE_DIR ?? 'MISSING');
  for (const file of [
    'src/auth/auth.service.ts',
    'src/auth/auth.permissions.ts',
    'src/auth/auth.security.ts',
    'src/prisma/prisma.service.ts',
  ]) {
    assert.equal(
      readFileSync(join(oldRoot, file), 'utf8'),
      execFileSync('git', ['show', `${historical}:apps/backend/${file}`], {
        encoding: 'utf8',
      }),
    );
  }
  const { AuthService: V2Auth } = require(
    join(oldRoot, 'src/auth/auth.service'),
  ) as { AuthService: typeof AuthService };
  const { PrismaService: V2Prisma } = require(
    join(oldRoot, 'src/prisma/prisma.service'),
  ) as { PrismaService: typeof PrismaService };
  const db = new Client({ connectionString: url });
  await db.connect();
  const results: Array<{ test: string; result: string }> = [];
  const pass = (test: string) => {
    results.push({ test, result: 'PASS' });
    console.log('PASS ' + test);
  };
  const config = new ConfigService(validateEnvironment(testAuthConfig(url)));
  const oldPrisma = new V2Prisma(config),
    prisma = new PrismaService(config);
  const oldAuth = new V2Auth(oldPrisma, config, new PasswordHasher()),
    auth = new AuthService(prisma, config, new PasswordHasher());
  try {
    assert.equal(
      (await db.query('SELECT count(*)::int AS n FROM auth_user')).rows[0].n,
      0,
    );
    assert.equal(
      (
        await db.query(
          'SELECT count(*)::int AS n FROM _prisma_migrations WHERE finished_at IS NOT NULL',
        )
      ).rows[0].n,
      14,
    );
    pass('exact v2 14-migration empty initial schema');
    const roles = [
      'CATALOG_EDITOR',
      'ADMIN',
      'VIEWER',
      'SHIPMENT_EDITOR',
      'PLANNER',
      'EIR_REVIEWER',
      'OCR_UPLOADER',
    ];
    const targets = [
      'ADMIN',
      'ADMIN',
      'VIEWER',
      'PLANNER',
      'PLANNER',
      'PLANNER',
      'PLANNER',
    ] as const;
    const password = randomBytes(32).toString('base64url'),
      hash = await new PasswordHasher().hash(password);
    const users = roles.map((role) => ({
      id: randomUUID(),
      role,
      username: 'synthetic-' + randomUUID(),
    }));
    for (const u of users)
      await db.query(
        'INSERT INTO auth_user(id,"usernameNormalized","displayName","passwordHash",roles,"updatedAt") VALUES($1,$2,\'Synthetic rehearsal\',$3,$4::"AuthRole"[],now())',
        [u.id, u.username, hash, [u.role]],
      );
    const oldTokens: string[] = [];
    for (const u of users) {
      const login = await oldAuth.login(u.username, password, '127.0.0.1');
      oldTokens.push(login.token);
      assert.deepEqual((await oldAuth.authenticate(login.token)).roles, [
        u.role,
      ]);
    }
    pass(
      'actual archived v2 AuthService login/authenticate for all seven roles',
    );
    await oldPrisma.$disconnect();
    const doc = randomUUID(),
      audit = randomUUID(),
      bytes = readFileSync(
        '../../services/ocr/tests/fixtures/port_valid_truck.pdf',
      ),
      sha = createHash('sha256').update(bytes).digest('hex');
    await db.query(
      "INSERT INTO phieu_eir(id,mime_type,kich_thuoc_bytes,sha256,nhan_du_lieu,trang_thai,uploader_user_id,xac_nhan_luc) VALUES($1,'application/pdf',$2,$3,'synthetic','confirmed',$4,now())",
      [doc, bytes.length, sha, users[6].id],
    );
    await db.query(
      "INSERT INTO eir_original_document(phieu_eir_id,noi_dung,sha256,mime_type,kich_thuoc_bytes,het_han_luc) VALUES($1,$2,$3,'application/pdf',$4,now()+interval '7 days')",
      [doc, bytes, sha, bytes.length],
    );
    await db.query(
      "INSERT INTO eir_review_audit(id,phieu_eir_id,event_type,source_attempt_number,revision,resulting_status,safe_context,reviewer_user_id,actor_id,actor_verification,actor_source) VALUES($1,$2,'confirmed',1,1,'confirmed','{}',$3,$4,'verified','session')",
      [audit, doc, users[5].id, users[5].id],
    );
    const fingerprint = async () => {
      const tables = [
        'diem_nut',
        'tuyen',
        'bieu_phi',
        'lo_hang',
        'research_scenario',
        'ke_hoach',
        'phan_bo',
        'phieu_eir',
        'eir_original_document',
        'ban_ghi_eir',
        'eir_review_audit',
        'business_write_audit',
      ];
      const values = [];
      for (const table of tables)
        values.push([
          table,
          (
            await db.query(
              `SELECT md5(coalesce(string_agg(v,E'\\n' ORDER BY v),'')) AS hash FROM (SELECT row_to_json(t)::text AS v FROM "${table}" t)s`,
            )
          ).rows[0].hash,
        ]);
      return values;
    };
    const before = await fingerprint();
    execFileSync(
      process.execPath,
      ['node_modules/prisma/build/index.js', 'migrate', 'deploy'],
      { env: { ...process.env, DATABASE_URL: url }, stdio: 'pipe' },
    );
    assert.equal(
      (
        await db.query(
          'SELECT count(*)::int AS n FROM _prisma_migrations WHERE finished_at IS NOT NULL',
        )
      ).rows[0].n,
      15,
    );
    assert.equal(
      (
        await db.query(
          "SELECT count(*)::int AS n FROM auth_user WHERE rbac_version='f14-mvp-rbac.v2'",
        )
      ).rows[0].n,
      7,
    );
    await assert.rejects(
      db.query(
        'UPDATE auth_user SET "authVersion"="authVersion"+1 WHERE id=$1',
        [users[0].id],
      ),
      (e: { code?: string }) => e.code === '23514',
    );
    pass(
      'v3 schema stamps all existing users v2; NOT VALID rejects updating a grandfathered row (23514)',
    );
    const approval = {
      owner: 'Synthetic rehearsal owner',
      reference: 'SYNTHETIC TEST ONLY — not seven acceptance account approvals',
      approvedAt: new Date().toISOString(),
    };
    let manifest: MigrationManifest = {
      version: 'rbac-v3-mapping.v1',
      runId: randomUUID(),
      entries: users.map((u, i) => ({
        userId: u.id,
        expected: {
          roles: [u.role],
          active: true,
          authVersion: 1,
          rbacVersion: 'f14-mvp-rbac.v2',
        },
        targetRole: targets[i],
        approval,
      })),
    };
    const identity = (
      await db.query(
        `SELECT current_database() AS database,(SELECT oid::text FROM pg_database WHERE datname=current_database()) AS oid,(SELECT system_identifier::text FROM pg_control_system()) AS system,inet_server_addr()::text AS address,inet_server_port() AS port,current_setting('server_version_num')::int AS version`,
      )
    ).rows[0];
    const permit: RoleDeploymentPermit = {
      version: 'rbac-v3-deployment.v1',
      purpose: 'disposable-rehearsal',
      sourceSha: execFileSync('git', ['rev-parse', 'HEAD'], {
        encoding: 'utf8',
      }).trim(),
      manifestDigest: manifestDigest(manifest),
      target: {
        host: '127.0.0.1',
        port: Number(new URL(url).port),
        database: identity.database,
        databaseOid: identity.oid,
        systemIdentifier: identity.system,
        serverAddress: identity.address,
        serverPort: identity.port,
        serverMajor: Math.floor(identity.version / 10000),
      },
      approval: {
        ...approval,
        status: 'APPROVED',
        expiresAt: new Date(Date.now() + 1800000).toISOString(),
      },
      backup: {
        reference: 'reproducible empty-v2 schema plus synthetic fixture',
        restoreEvidence:
          'recreated exact14 baseline from Git; no acceptance backup used',
        restoredAt: approval.approvedAt,
      },
      accounts: users.map((u) => ({
        userId: u.id,
        status: 'APPROVED',
        ...approval,
      })),
    };
    const validated = () =>
      validateRoleDeployment(
        permit,
        manifest,
        url,
        permit.sourceSha,
        'DISPOSABLE_REHEARSAL_ONLY',
      );
    validated();
    await verifyRoleDeploymentTarget(db, permit);
    const wrong = structuredClone(permit);
    wrong.target.systemIdentifier = '1111111111111111111';
    await assert.rejects(verifyRoleDeploymentTarget(db, wrong));
    const other = new Client({ connectionString: url });
    await other.connect();
    await assert.rejects(verifyRoleDeploymentTarget(db, permit));
    await other.end();
    pass(
      'pinned cluster/database/peer identity passes; wrong cluster and live competing client fail closed',
    );
    await assert.rejects(
      migrateRoles(
        db,
        { ...manifest, entries: manifest.entries.slice(1) },
        { apply: false },
      ),
      /Unmapped/,
    );
    await assert.rejects(
      migrateRoles(db, manifest, { apply: true, expectedDigest: 'wrong' }),
      /digest/,
    );
    pass(
      'incomplete mappings and unapproved digest rejected without role/session changes',
    );
    const apply = () =>
      migrateRoles(db, manifest, {
        apply: true,
        expectedDigest: permit.manifestDigest,
        verifyTarget: (tx) => verifyRoleDeploymentTarget(tx, validated()),
      });
    await db.query(
      `CREATE FUNCTION cutover_fail_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'synthetic failure'; END $$`,
    );
    await db.query(
      'CREATE TRIGGER cutover_fail_audit BEFORE INSERT ON auth_event FOR EACH ROW EXECUTE FUNCTION cutover_fail_audit()',
    );
    await assert.rejects(apply());
    assert.equal(
      (
        await db.query(
          'SELECT count(*)::int AS n FROM auth_user WHERE "authVersion"=1',
        )
      ).rows[0].n,
      7,
    );
    assert.equal(
      (
        await db.query(
          'SELECT count(*)::int AS n FROM auth_session WHERE "revokedAt" IS NULL',
        )
      ).rows[0].n,
      7,
    );
    await db.query('DROP TRIGGER cutover_fail_audit ON auth_event');
    await db.query('DROP FUNCTION cutover_fail_audit()');
    pass(
      'injected audit failure rolls back all seven role/version/session updates',
    );
    await apply();
    assert.equal((await apply()).replayed, true);
    assert.equal(
      (
        await db.query(
          'SELECT count(*)::int AS n FROM auth_session WHERE "revokedAt" IS NULL',
        )
      ).rows[0].n,
      0,
    );
    assert.equal(
      (
        await db.query(
          'SELECT count(*)::int AS n FROM auth_user WHERE rbac_version=\'f14-mvp-rbac.v3\' AND cardinality(roles)=1 AND "authVersion"=2',
        )
      ).rows[0].n,
      7,
    );
    pass(
      'complete seven-account mapping, session revocation, validated single-role constraint and replay',
    );
    for (const token of oldTokens)
      await assert.rejects(
        auth.authenticate(token),
        (e: { status?: number }) => e.status === 401,
      );
    const newTokens: string[] = [];
    for (let i = 0; i < users.length; i++) {
      const login = await auth.login(users[i].username, password, '127.0.0.1');
      newTokens.push(login.token);
      const context = await auth.authenticate(login.token);
      assert.deepEqual(context.roles, [targets[i]]);
      assert.deepEqual(
        [...context.permissions].sort(),
        permissionsFor([targets[i]]),
      );
      const forbidden =
        targets[i] === 'ADMIN'
          ? 'shipment:write'
          : targets[i] === 'PLANNER'
            ? 'catalog:write'
            : 'eir:read';
      await assert.rejects(
        auth.authorizeBusiness(context, forbidden),
        (e: { status?: number }) => e.status === 403,
      );
    }
    pass(
      'v3 login and exact permission matrix for all seven fixtures; old tokens401 and forbidden actions403',
    );
    await prisma.$disconnect();
    const constraint = (
      await db.query(
        "SELECT pg_get_constraintdef(oid) AS def FROM pg_constraint WHERE conname='auth_user_active_business_role_v3_check'",
      )
    ).rows[0].def;
    const legacyUser = randomUUID();
    await db.query(
      'INSERT INTO auth_user(id,"usernameNormalized","displayName","passwordHash",roles,active,rbac_version,"updatedAt") VALUES($1,$2,\'Legacy negative synthetic\',$3,ARRAY[\'OCR_UPLOADER\']::"AuthRole"[],false,\'f14-mvp-rbac.v2\',now())',
      [legacyUser, 'legacy-negative-' + legacyUser, hash],
    );
    await db.query(
      'ALTER TABLE auth_user DROP CONSTRAINT auth_user_active_business_role_v3_check',
    );
    await db.query('UPDATE auth_user SET active=true WHERE id=$1', [
      legacyUser,
    ]);
    await db.query(
      'ALTER TABLE auth_user ADD CONSTRAINT auth_user_active_business_role_v3_check ' +
        constraint +
        ' NOT VALID',
    );
    await assert.rejects(
      auth.login('legacy-negative-' + legacyUser, password, '127.0.0.1'),
      (e: { status?: number }) => e.status === 401,
    );
    await prisma.$disconnect();
    await db.query('UPDATE auth_user SET active=false WHERE id=$1', [
      legacyUser,
    ]);
    pass('active grandfathered legacy role denied at actual v3 login boundary');
    await migrateRoles(db, manifest, {
      apply: true,
      rollback: true,
      expectedDigest: permit.manifestDigest,
    });
    const oldLogin = await oldAuth.login(
      users[1].username,
      password,
      '127.0.0.1',
    );
    const oldContext = await oldAuth.authenticate(oldLogin.token);
    await assert.rejects(
      oldAuth.revoke(oldContext, users[2].id),
      (e: { status?: number }) => e.status === 503,
    );
    await oldPrisma.$disconnect();
    await assert.rejects(
      db.query(
        'UPDATE auth_user SET "authVersion"="authVersion"+1 WHERE id=$1',
        [users[2].id],
      ),
      (e: { code?: string }) => e.code === '23514',
    );
    pass(
      'rollback row restoration works, but actual v2 ADMIN revoke fails503 / CHECK23514: v2 rollback UNSAFE',
    );
    for (const token of newTokens)
      await assert.rejects(
        auth.authenticate(token),
        (e: { status?: number }) => e.status === 401,
      );
    await prisma.$disconnect();
    manifest = {
      ...manifest,
      runId: randomUUID(),
      entries: manifest.entries.map((e) => ({
        ...e,
        expected: { ...e.expected, authVersion: 3 },
        approval: {
          ...e.approval,
          reference: 'NEW synthetic recovery approval only; not acceptance',
        },
      })),
    };
    permit.accounts = manifest.entries.map((e) => ({
      userId: e.userId,
      status: 'APPROVED' as const,
      ...e.approval,
    }));
    permit.manifestDigest = manifestDigest(manifest);
    await apply();
    await assert.rejects(
      auth.authenticate(oldLogin.token),
      (e: { status?: number }) => e.status === 401,
    );
    const recovered = await auth.login(
      users[1].username,
      password,
      '127.0.0.1',
    );
    assert.deepEqual((await auth.authenticate(recovered.token)).roles, [
      'ADMIN',
    ]);
    assert.equal(
      (
        await db.query(
          'SELECT count(*)::int AS n FROM auth_user WHERE "authVersion"=4',
        )
      ).rows[0].n,
      7,
    );
    assert.deepEqual(await fingerprint(), before);
    pass(
      'forward recovery with NEW synthetic approval manifest; authVersion1→2→3→4, no token resurrection and business/original/audit hashes preserved',
    );
    const report = {
      baseline: historical,
      target: permit.sourceSha,
      tests: results,
      passed: results.length,
      failed: 0,
      skipped: 0,
      rollbackVerdict: 'UNSAFE_V2_RUNTIME_REVOKE_503_CHECK_23514',
      recommendedRecovery:
        'Forward recovery only, separately approved new manifest; do not reduce authVersion',
      fingerprints: before,
      acceptanceTouched: false,
    };
    const out = process.env.RBAC_REHEARSAL_REPORT;
    if (out)
      writeFileSync(out, JSON.stringify(report, null, 2), { mode: 0o600 });
    console.log(
      JSON.stringify({
        passed: results.length,
        failed: 0,
        skipped: 0,
        rollbackVerdict: report.rollbackVerdict,
      }),
    );
  } finally {
    await oldPrisma.$disconnect();
    await prisma.$disconnect();
    await db.end();
  }
}
void main().catch((error: unknown) => {
  console.error(
    'Rehearsal FAILED:',
    error instanceof Error
      ? error.message.replace(/postgres(?:ql)?:\/\/\S+/g, '[REDACTED]')
      : 'unknown',
  );
  process.exitCode = 1;
});
