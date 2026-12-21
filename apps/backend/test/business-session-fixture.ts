import type { INestApplication } from '@nestjs/common';
import { randomBytes, randomUUID } from 'node:crypto';
import supertest from 'supertest';
import { AuthService } from '../src/auth/auth.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { AuthRole } from '../src/generated/prisma/client';
import { assertMigrationDatabase } from '../src/auth/role-migration';

type Server = Parameters<typeof supertest>[0];
type Session = { cookie: string; csrf: string };
const fixtures = new Map<
  Server,
  { ids: string[]; sessions: Record<'ADMIN' | 'PLANNER', Session> }
>();
export const origin = 'http://127.0.0.1:5299';
/** Real credentials/session/CSRF admission. Never overrides guards or assigns extra permissions. */
export async function initializeBusinessSessions(app: INestApplication) {
  const url = process.env.DATABASE_URL ?? '';
  assertMigrationDatabase(url);
  if (
    decodeURIComponent(new URL(url).pathname).startsWith('/bargelink_tv2_live_')
  )
    throw new Error(
      'Never run destructive HTTP E2E against a preserved TV2 demo database',
    );
  const server = app.getHttpServer() as Server;
  const ids: string[] = [];
  const sessions = {} as Record<'ADMIN' | 'PLANNER', Session>;
  fixtures.set(server, { ids, sessions });
  for (const role of ['ADMIN', 'PLANNER'] as const) {
    const username = 'http-e2e-' + randomUUID();
    const password = randomBytes(32).toString('base64url');
    const user = await app.get(AuthService).bootstrapUser({
      username,
      password,
      displayName: 'Synthetic HTTP E2E ' + role,
      roles: [AuthRole[role]],
    });
    ids.push(user.id);
    const response = await supertest(server)
      .post('/api/v1/auth/login')
      .set('Origin', origin)
      .set('X-F14-Client', 'browser-v1')
      .send({ username, password })
      .expect(200);
    const cookies = response.headers['set-cookie'] as unknown as string[];
    sessions[role] = {
      cookie: cookies[0].split(';')[0],
      csrf: (response.body as { csrfToken: string }).csrfToken,
    };
  }
}
export async function cleanupBusinessSessions(app: INestApplication) {
  const server = app.getHttpServer() as Server;
  const fixture = fixtures.get(server);
  if (!fixture) return;
  const db = app.get(PrismaService),
    ids = fixture.ids;
  await db.$transaction(async (tx) => {
    await tx.businessWriteAudit.deleteMany({
      where: { actorUserId: { in: ids } },
    });
    await tx.authEvent.deleteMany({
      where: {
        OR: [{ actorUserId: { in: ids } }, { targetUserId: { in: ids } }],
      },
    });
    await tx.authSession.deleteMany({ where: { userId: { in: ids } } });
    await tx.authUser.deleteMany({ where: { id: { in: ids } } });
  });
  fixtures.delete(server);
}
export function businessRequest(server: Server) {
  const agent = supertest(server);
  const fixture = fixtures.get(server);
  if (!fixture)
    throw new Error(
      'Initialize real business sessions before issuing domain HTTP requests',
    );
  for (const method of ['get', 'post', 'put', 'patch', 'delete'] as const) {
    const send = agent[method].bind(agent);
    agent[method] = (url: string) => {
      const role = /^\/api\/v1\/(locations|routes|tariffs)(\/|\?|$)/.test(url)
        ? 'ADMIN'
        : 'PLANNER';
      const session = fixture.sessions[role];
      return send(url)
        .set('Origin', origin)
        .set('Cookie', session.cookie)
        .set('X-CSRF-Token', session.csrf);
    };
  }
  return agent;
}
