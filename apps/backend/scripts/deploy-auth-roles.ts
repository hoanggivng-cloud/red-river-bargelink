/** Explicit opt-in acceptance entrypoint. Existing disposable CLI remains unchanged. */
import {
  constants,
  openSync,
  fstatSync,
  readFileSync,
  closeSync,
} from 'node:fs';
import { execFileSync } from 'node:child_process';
import { Client } from 'pg';
import { parseManifest, migrateRoles } from '../src/auth/role-migration';
import {
  validateRoleDeployment,
  verifyRoleDeploymentTarget,
} from '../src/auth/acceptance-role-deployment';
function privateJson(file: string): unknown {
  const fd = openSync(file, constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    const s = fstatSync(fd);
    if (!s.isFile() || (s.mode & 0o077) !== 0 || s.uid !== process.getuid?.())
      throw Error('Private owner-only regular file required');
    return JSON.parse(readFileSync(fd, 'utf8')) as unknown;
  } finally {
    closeSync(fd);
  }
}
async function main() {
  const args = process.argv.slice(2);
  if (args.length < 2 || args.length > 3 || (args[2] && args[2] !== '--apply'))
    throw Error('Invalid arguments');
  if (process.env.AUTH_ROLE_MIGRATION_MAINTENANCE !== 'CONFIRMED_APPS_STOPPED')
    throw Error('Maintenance required');
  const sourceSha = execFileSync('git', ['rev-parse', 'HEAD'], {
    encoding: 'utf8',
  }).trim();
  // Never accept dirty executable code under a permit pinned to a different source tree.
  if (
    execFileSync('git', ['status', '--porcelain', '--untracked-files=all'], {
      encoding: 'utf8',
    }).trim()
  )
    throw Error('Clean reviewed checkout required');
  const manifest = parseManifest(privateJson(args[0]));
  const url = process.env.RBAC_ACCEPTANCE_DATABASE_URL ?? '';
  const permit = validateRoleDeployment(
    privateJson(args[1]),
    manifest,
    url,
    sourceSha,
    process.env.AUTH_ROLE_DEPLOYMENT_CONFIRMATION,
  );
  const db = new Client({
    connectionString: url,
    application_name: 'rbac-reviewed-role-deployment',
    connectionTimeoutMillis: 3000,
  });
  await db.connect();
  try {
    console.log(
      JSON.stringify(
        await migrateRoles(db, manifest, {
          apply: args[2] === '--apply',
          expectedDigest: permit.manifestDigest,
          verifyTarget: (tx) => verifyRoleDeploymentTarget(tx, permit),
        }),
      ),
    );
  } finally {
    await db.end();
  }
}
void main().catch(() => {
  console.error(
    'Role deployment failed closed; check reviewed source, approvals, target identity, backup and maintenance.',
  );
  process.exitCode = 1;
});
