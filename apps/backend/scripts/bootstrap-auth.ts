import 'dotenv/config';
import { ConfigService } from '@nestjs/config';
import { bootstrapSettings } from '../src/auth/bootstrap.config';
import { AuthService } from '../src/auth/auth.service';
import { PasswordHasher } from '../src/auth/password-hasher';
import { validateEnvironment } from '../src/config/environment';
import { PrismaService } from '../src/prisma/prisma.service';
async function main() {
  const input = bootstrapSettings(process.env);
  const config = new ConfigService(
    validateEnvironment({ ...process.env, AUTH_ENABLED: 'true' }),
  );
  const db = new PrismaService(config);
  try {
    const result = await new AuthService(
      db,
      config,
      new PasswordHasher(),
    ).bootstrapUser(input);
    console.log(
      JSON.stringify({ userId: result.id, status: 'synthetic_user_created' }),
    );
  } finally {
    await db.$disconnect();
  }
}
void main().catch(() => {
  console.error(
    'Auth bootstrap failed; no credential details emitted. Existing users are never overwritten.',
  );
  process.exitCode = 1;
});
