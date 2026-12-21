import 'dotenv/config';
import { readFileSync } from 'node:fs';
import { Client } from 'pg';
import {
  assertMigrationDatabase,
  migrateRoles,
  parseManifest,
} from '../src/auth/role-migration';
async function main() {
  const url = process.env.DATABASE_URL ?? '';
  assertMigrationDatabase(url);
  const args = process.argv.slice(2),
    file = args.find((a) => !a.startsWith('--'));
  if (
    !file ||
    args.some(
      (a) => a.startsWith('--') && !['--apply', '--rollback'].includes(a),
    )
  )
    throw new Error(
      'Usage: auth:migrate-roles manifest.json [--apply] [--rollback]',
    );
  const apply = args.includes('--apply');
  if (
    apply &&
    process.env.AUTH_ROLE_MIGRATION_MAINTENANCE !== 'CONFIRMED_APPS_STOPPED'
  )
    throw new Error('Stop/drain applications before applying account changes');
  const manifest = parseManifest(
    JSON.parse(readFileSync(file, 'utf8')) as unknown,
  );
  const db = new Client({ connectionString: url });
  await db.connect();
  try {
    console.log(
      JSON.stringify(
        await migrateRoles(db, manifest, {
          apply,
          rollback: args.includes('--rollback'),
          expectedDigest: process.env.AUTH_ROLE_MIGRATION_APPROVED_DIGEST,
        }),
      ),
    );
  } finally {
    await db.end();
  }
}
void main().catch(() => {
  console.error(
    'Role migration failed closed. Check manifest, approval digest, preconditions and isolated DB; no secrets emitted.',
  );
  process.exitCode = 1;
});
