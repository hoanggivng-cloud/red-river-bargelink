import 'dotenv/config';
import { ConfigService } from '@nestjs/config';
import { validateEnvironment } from '../src/config/environment';
import { PrismaService } from '../src/prisma/prisma.service';
import { EirPersistenceRepository } from '../src/eir-persistence/eir-persistence.repository';

// Retention for synthetic session EIR originals (7 days). Dry-run by default;
// pass --apply to delete. Removes only original bytes, never metadata or audit.
async function main() {
  const apply = process.argv.includes('--apply');
  const config = new ConfigService(validateEnvironment({ ...process.env }));
  const database = new URL(config.getOrThrow<string>('DATABASE_URL'));
  if (
    !['127.0.0.1', 'localhost', '[::1]'].includes(database.hostname) ||
    !decodeURIComponent(database.pathname).endsWith('_test')
  )
    throw new Error('Cleanup is limited to loopback *_test databases.');
  const db = new PrismaService(config);
  try {
    const result = await new EirPersistenceRepository(
      db,
      config,
    ).purgeExpiredOriginals(!apply);
    console.log(
      JSON.stringify({
        dryRun: result.dryRun,
        expired: result.count,
        deleted: result.deleted,
        checkedAt: result.now.toISOString(),
      }),
    );
  } finally {
    await db.$disconnect();
  }
}
void main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : 'Cleanup failed.');
  process.exitCode = 1;
});
