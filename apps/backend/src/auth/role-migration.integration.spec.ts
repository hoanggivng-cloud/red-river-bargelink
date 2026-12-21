import { randomUUID } from 'node:crypto';
import { Client } from 'pg';
import { ConfigService } from '@nestjs/config';
import {
  migrateRoles,
  parseManifest,
  type MigrationManifest,
  assertMigrationDatabase,
} from './role-migration';
import { PrismaService } from '../prisma/prisma.service';
import { AuthService } from './auth.service';
import { PasswordHasher } from './password-hasher';
import { testAuthConfig } from './auth.test-fixture';
import { validateEnvironment } from '../config/environment';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
const url = process.env.F14_AUTH_TEST_DATABASE_URL;
if (process.env.F14_AUTH_TEST_REQUIRED === '1' && !url)
  throw new Error('Disposable DB required');
if (url) assertMigrationDatabase(url);
(url ? describe : describe.skip)(
  'RBAC v3 real PostgreSQL approved account migration',
  () => {
    let db: Client,
      prisma: PrismaService,
      auth: AuthService,
      manifest: MigrationManifest;
    const password = 'Synthetic-migration-password';
    const check = () =>
      readFileSync(
        join(
          __dirname,
          '../../prisma/migrations/20261217000000_rbac_v3_compatibility/migration.sql',
        ),
        'utf8',
      ).split('ALTER TABLE auth_user ADD CONSTRAINT')[1];
    const business = async () =>
      JSON.stringify(
        (
          await db.query(
            'SELECT (SELECT count(*) FROM lo_hang) shipments,(SELECT count(*) FROM phieu_eir) eirs,(SELECT count(*) FROM eir_review_audit) audits',
          )
        ).rows,
      );
    beforeAll(async () => {
      db = new Client({ connectionString: url });
      await db.connect();
      const config = new ConfigService(
        validateEnvironment(testAuthConfig(url)),
      );
      prisma = new PrismaService(config);
      auth = new AuthService(prisma, config, new PasswordHasher());
    });
    beforeEach(async () => {
      const hash = await new PasswordHasher().hash(password);
      const entries = [];
      for (const [legacy, target] of [
        ['CATALOG_EDITOR', 'ADMIN'],
        ['OCR_UPLOADER', 'PLANNER'],
      ] as const) {
        const id = randomUUID();
        await db.query(
          'INSERT INTO auth_user(id,"usernameNormalized","displayName","passwordHash",roles,active,"updatedAt",rbac_version) VALUES($1,$2,\'Synthetic migration\',$3,$4::"AuthRole"[],false,now(),\'f14-mvp-rbac.v2\')',
          [id, 'migration-' + id, hash, [legacy]],
        );
        entries.push({
          userId: id,
          expected: {
            roles: [legacy],
            active: true,
            authVersion: 1,
            rbacVersion: 'f14-mvp-rbac.v2',
          },
          targetRole: target,
          approval: {
            owner: 'synthetic fixture owner',
            reference: 'test-only explicit approval',
            approvedAt: '2026-12-16T00:00:00Z',
          },
        });
      }
      // Model rows that predate the compatibility migration; never disable a guard in an application.
      await db.query(
        'ALTER TABLE auth_user DROP CONSTRAINT auth_user_active_business_role_v3_check',
      );
      await db.query(
        'UPDATE auth_user SET active=true WHERE id=ANY($1::uuid[])',
        [entries.map((e) => e.userId)],
      );
      await db.query('ALTER TABLE auth_user ADD CONSTRAINT' + check());
      manifest = parseManifest({
        version: 'rbac-v3-mapping.v1',
        runId: randomUUID(),
        entries,
      });
    });
    afterEach(async () => {
      const ids = manifest.entries.map((e) => e.userId);
      await db.query(
        'DELETE FROM auth_event WHERE "targetUserId"=ANY($1::uuid[]) OR "actorUserId"=ANY($1::uuid[])',
        [ids],
      );
      await db.query(
        'DELETE FROM auth_session WHERE "userId"=ANY($1::uuid[])',
        [ids],
      );
      await db.query('DELETE FROM auth_user WHERE id=ANY($1::uuid[])', [ids]);
      await db.query('DELETE FROM auth_login_throttle');
    });
    afterAll(async () => {
      await prisma?.$disconnect();
      await db?.end();
    });
    it('fails legacy login closed; explicit dry-run/apply/replay preserves business data', async () => {
      const before = await business();
      const first = manifest.entries[0];
      await expect(
        auth.login('migration-' + first.userId, password, '127.0.0.1'),
      ).rejects.toMatchObject({ status: 401 });
      const dry = await migrateRoles(db, manifest, { apply: false });
      expect(dry.applied).toBe(false);
      expect(
        (
          await db.query<{ roles: string[] }>(
            'SELECT roles::text[] AS roles FROM auth_user WHERE id=$1',
            [first.userId],
          )
        ).rows[0].roles,
      ).toEqual(['CATALOG_EDITOR']);
      expect(
        (
          await migrateRoles(db, manifest, {
            apply: true,
            expectedDigest: dry.digest,
          })
        ).applied,
      ).toBe(true);
      expect(
        (
          await migrateRoles(db, manifest, {
            apply: true,
            expectedDigest: dry.digest,
          })
        ).replayed,
      ).toBe(true);
      const login = await auth.login(
        'migration-' + first.userId,
        password,
        '127.0.0.1',
      );
      expect((await auth.authenticate(login.token)).roles).toEqual(['ADMIN']);
      expect(await business()).toBe(before);
    });
    it('requires all mappings, explicit digest and unchanged approval preconditions', async () => {
      await expect(
        migrateRoles(
          db,
          { ...manifest, entries: manifest.entries.slice(0, 1) },
          { apply: false },
        ),
      ).rejects.toThrow('Unmapped');
      await expect(
        migrateRoles(db, manifest, { apply: true, expectedDigest: 'wrong' }),
      ).rejects.toThrow('digest');
      manifest.entries[0].expected.authVersion = 9;
      await expect(
        migrateRoles(db, manifest, { apply: false }),
      ).rejects.toThrow('precondition');
    });
    it('revokes old sessions, preserves identities and rehearses rollback without token resurrection', async () => {
      const before = await business();
      const user = manifest.entries[0].userId;
      await db.query(
        'INSERT INTO auth_session(id,"userId","tokenHash","csrfNonce","csrfHash","csrfKeyId","userAuthVersion","absoluteExpiresAt") VALUES($1,$2,$3,$4,$5,\'test\',1,now()+interval \'1 hour\')',
        [randomUUID(), user, '1'.repeat(64), 'A'.repeat(43), '2'.repeat(64)],
      );
      const dry = await migrateRoles(db, manifest, { apply: false });
      await migrateRoles(db, manifest, {
        apply: true,
        expectedDigest: dry.digest,
      });
      expect(
        (
          await db.query<{ n: number }>(
            'SELECT count(*)::int n FROM auth_session WHERE "userId"=$1 AND "revokedAt" IS NULL',
            [user],
          )
        ).rows[0].n,
      ).toBe(0);
      await migrateRoles(db, manifest, {
        apply: true,
        rollback: true,
        expectedDigest: dry.digest,
      });
      expect(
        (
          await db.query<{ roles: string[] }>(
            'SELECT roles::text[] AS roles,"authVersion",rbac_version FROM auth_user WHERE id=$1',
            [user],
          )
        ).rows[0],
      ).toMatchObject({
        roles: ['CATALOG_EDITOR'],
        authVersion: 3,
        rbac_version: 'f14-mvp-rbac.v2',
      });
      expect(
        (
          await migrateRoles(db, manifest, {
            apply: true,
            rollback: true,
            expectedDigest: dry.digest,
          })
        ).replayed,
      ).toBe(true);
      expect(await business()).toBe(before);
    });
    it('detects the v2 rollback constraint hazard and supports monotonic forward recovery', async () => {
      const before = await business();
      const dry = await migrateRoles(db, manifest, { apply: false });
      await migrateRoles(db, manifest, {
        apply: true,
        expectedDigest: dry.digest,
      });
      await migrateRoles(db, manifest, {
        apply: true,
        rollback: true,
        expectedDigest: dry.digest,
      });
      await expect(
        db.query(
          'UPDATE auth_user SET "authVersion"="authVersion"+1 WHERE id=$1',
          [manifest.entries[0].userId],
        ),
      ).rejects.toMatchObject({ code: '23514' });
      const recovery = parseManifest({
        ...manifest,
        runId: randomUUID(),
        entries: manifest.entries.map((entry) => ({
          ...entry,
          expected: { ...entry.expected, authVersion: 3 },
          approval: {
            ...entry.approval,
            reference:
              'NEW synthetic forward recovery approval; not acceptance authority',
          },
        })),
      });
      const preview = await migrateRoles(db, recovery, { apply: false });
      await migrateRoles(db, recovery, {
        apply: true,
        expectedDigest: preview.digest,
      });
      const rows = (
        await db.query(
          'SELECT "authVersion", rbac_version FROM auth_user WHERE id=ANY($1::uuid[])',
          [manifest.entries.map((e) => e.userId)],
        )
      ).rows;
      expect(rows).toHaveLength(2);
      for (const row of rows)
        expect(row).toMatchObject({
          authVersion: 4,
          rbac_version: 'f14-mvp-rbac.v3',
        });
      expect(await business()).toBe(before);
    });
    it('quarantines only explicitly approved unmapped accounts and rejects active multi-role rows', async () => {
      manifest.entries[0].targetRole = null;
      const d = await migrateRoles(db, manifest, { apply: false });
      await migrateRoles(db, manifest, {
        apply: true,
        expectedDigest: d.digest,
      });
      expect(
        (
          await db.query(
            'SELECT active,roles::text[] AS roles FROM auth_user WHERE id=$1',
            [manifest.entries[0].userId],
          )
        ).rows[0],
      ).toMatchObject({ active: false, roles: ['CATALOG_EDITOR'] });
      await expect(
        db.query(
          'UPDATE auth_user SET roles=\'{ADMIN,PLANNER}\'::"AuthRole"[] WHERE id=$1',
          [manifest.entries[1].userId],
        ),
      ).rejects.toThrow();
    });
  },
);
