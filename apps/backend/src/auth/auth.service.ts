import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHmac, randomUUID } from 'node:crypto';
import { AuthRole, Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { PasswordHasher } from './password-hasher';
import {
  isBusinessRole,
  PERMISSION_VERSION,
  permissionsFor,
  type Permission,
} from './auth.permissions';
import {
  ABSOLUTE_MS,
  IDLE_MS,
  authError,
  csrfToken,
  randomToken,
  sha256,
} from './auth.security';
import {
  verifiedActor,
  type AuthContext,
  type VerifiedActorContext,
} from './auth.types';

type Tx = Prisma.TransactionClient;
@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly passwords: PasswordHasher,
  ) {}

  async onModuleInit() {
    if (this.config.get<boolean>('AUTH_ENABLED', false) === true)
      await this.passwords.warmup();
  }

  private async safe<T>(action: () => Promise<T>): Promise<T> {
    try {
      return await action();
    } catch (error) {
      if (error instanceof HttpException) throw error;
      // Never expose Prisma errors, SQL parameters or password library messages.
      throw authError(HttpStatus.SERVICE_UNAVAILABLE, 'AUTH_UNAVAILABLE');
    }
  }
  private transaction<T>(
    action: (tx: Tx, now: Date) => Promise<T>,
  ): Promise<T> {
    return this.safe(() =>
      this.prisma.$transaction(async (tx) => {
        // Shared PostgreSQL fence, not a process mutex. All auth state transactions
        // including CLI provisioning use it; hashing/network work stays outside.
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(140020261215::bigint)`;
        const [{ now }] = await tx.$queryRaw<
          Array<{ now: Date }>
        >`SELECT clock_timestamp() AS now`;
        return action(tx, now);
      }),
    );
  }
  private event(
    tx: Tx,
    type:
      | 'LOGIN_SUCCESS'
      | 'LOGIN_FAILURE'
      | 'RATE_LIMITED'
      | 'LOGOUT'
      | 'SESSION_REVOKED'
      | 'ACCESS_DENIED'
      | 'USER_PROVISIONED',
    reason: string,
    actor?: string,
    target?: string,
  ) {
    return tx.authEvent.create({
      data: {
        type,
        safeReasonCode: reason,
        requestId: randomUUID(),
        actorUserId: actor ?? null,
        targetUserId: target ?? null,
      },
    });
  }
  private async reserveLogin(username: string, peer: string) {
    const key = Buffer.from(
      this.config.getOrThrow<string>('AUTH_THROTTLE_KEY'),
      'base64',
    );
    const buckets = [
      {
        kind: 'ACCOUNT' as const,
        input: username,
        limit: 5,
        window: 15 * 60_000,
      },
      { kind: 'PEER' as const, input: peer, limit: 20, window: 60_000 },
    ];
    return this.transaction(async (tx, now) => {
      const candidates = [];
      for (const bucket of buckets) {
        const keyHash = createHmac('sha256', key)
          .update(bucket.kind + ':' + bucket.input)
          .digest('hex');
        const where = { kind_keyHash: { kind: bucket.kind, keyHash } };
        const stored = await tx.authLoginThrottle.findUnique({ where });
        const active =
          stored &&
          now.getTime() < stored.windowStartedAt.getTime() + bucket.window;
        const count = active ? stored.count : 0;
        const start = active ? stored.windowStartedAt : now;
        candidates.push({ ...bucket, keyHash, where, count, start });
      }
      const denied = candidates.filter((b) => b.count >= b.limit);
      if (denied.length) {
        await this.event(tx, 'RATE_LIMITED', 'LOGIN_QUOTA');
        return {
          retryAfter: Math.max(
            ...denied.map((b) =>
              Math.ceil((b.start.getTime() + b.window - now.getTime()) / 1000),
            ),
          ),
          account: null,
        };
      }
      for (const b of candidates) {
        const data = {
          windowStartedAt: b.start,
          count: b.count + 1,
          blockedUntil:
            b.count + 1 >= b.limit
              ? new Date(b.start.getTime() + b.window)
              : null,
        };
        await tx.authLoginThrottle.upsert({
          where: b.where,
          create: { kind: b.kind, keyHash: b.keyHash, ...data },
          update: data,
        });
      }
      const account = candidates.find((b) => b.kind === 'ACCOUNT')!;
      return {
        retryAfter: 0,
        account: { keyHash: account.keyHash, windowStartedAt: account.start },
      };
    });
  }
  /**
   * D4 amendment (2026-12-16): the ACCOUNT bucket limits failed guesses. A
   * reservation is still taken atomically before hashing, so concurrent guesses
   * cannot exceed the quota; only the reservation of a request whose
   * credentials were verified is returned, inside the session transaction.
   * Earlier failures are never reset and the PEER bucket keeps counting.
   */
  private refundAccountReservation(
    tx: Tx,
    account: { keyHash: string; windowStartedAt: Date },
  ) {
    return tx.authLoginThrottle.updateMany({
      where: {
        kind: 'ACCOUNT',
        keyHash: account.keyHash,
        windowStartedAt: account.windowStartedAt,
        count: { gt: 0 },
      },
      data: { count: { decrement: 1 }, blockedUntil: null },
    });
  }
  async login(
    username: string,
    password: string,
    peer: string,
    previousToken?: string,
  ) {
    return this.safe(async () => {
      const { retryAfter, account } = await this.reserveLogin(username, peer);
      if (retryAfter || !account)
        throw new HttpException(
          {
            code: 'AUTH_RATE_LIMITED',
            message: 'AUTH_RATE_LIMITED',
            retryAfter,
          },
          HttpStatus.TOO_MANY_REQUESTS,
        );
      const user = await this.prisma.authUser.findUnique({
        where: { usernameNormalized: username },
      });
      const valid = await this.passwords.verify(
        password,
        user?.active ? user.passwordHash : undefined,
      );
      if (
        !valid ||
        !user?.active ||
        !isBusinessRole(user.roles) ||
        user.rbacVersion !== PERMISSION_VERSION
      ) {
        await this.transaction((tx) =>
          this.event(
            tx,
            'LOGIN_FAILURE',
            'INVALID_CREDENTIALS',
            undefined,
            user?.id,
          ),
        );
        throw authError(HttpStatus.UNAUTHORIZED, 'AUTH_INVALID_CREDENTIALS');
      }
      return this.transaction(async (tx, now) => {
        const current = await tx.authUser.findUnique({
          where: { id: user.id },
        });
        if (
          !current?.active ||
          !isBusinessRole(current.roles) ||
          current.rbacVersion !== PERMISSION_VERSION ||
          current.authVersion !== user.authVersion ||
          current.passwordHash !== user.passwordHash
        )
          throw authError(HttpStatus.UNAUTHORIZED, 'AUTH_INVALID_CREDENTIALS');
        const token = randomToken(),
          id = randomUUID(),
          nonce = randomToken();
        const csrf = csrfToken(this.config, id, nonce);
        if (previousToken)
          await tx.authSession.updateMany({
            where: { tokenHash: sha256(previousToken), revokedAt: null },
            data: { revokedAt: now },
          });
        const session = await tx.authSession.create({
          data: {
            id,
            userId: current.id,
            tokenHash: sha256(token),
            csrfNonce: nonce,
            csrfHash: sha256(csrf),
            csrfKeyId: this.config.getOrThrow<string>('AUTH_CSRF_KEY_ID'),
            userAuthVersion: current.authVersion,
            createdAt: now,
            lastSeenAt: now,
            absoluteExpiresAt: new Date(now.getTime() + ABSOLUTE_MS),
          },
        });
        await this.refundAccountReservation(tx, account);
        await this.event(
          tx,
          'LOGIN_SUCCESS',
          'CREDENTIALS_VERIFIED',
          current.id,
          current.id,
        );
        return { token, response: this.response(current, session, csrf) };
      });
    });
  }
  private async validSession(tx: Tx, tokenHash: string, now: Date) {
    const session = await tx.authSession.findUnique({
      where: { tokenHash },
      include: { user: true },
    });
    if (
      !session ||
      session.revokedAt ||
      !session.user.active ||
      !isBusinessRole(session.user.roles) ||
      session.user.rbacVersion !== PERMISSION_VERSION ||
      session.user.authVersion !== session.userAuthVersion ||
      session.csrfKeyId !== this.config.get<string>('AUTH_CSRF_KEY_ID') ||
      now.getTime() >= session.absoluteExpiresAt.getTime() ||
      now.getTime() >= session.lastSeenAt.getTime() + IDLE_MS
    )
      throw authError(HttpStatus.UNAUTHORIZED, 'AUTH_REQUIRED');
    const csrf = csrfToken(this.config, session.id, session.csrfNonce);
    if (sha256(csrf) !== session.csrfHash)
      throw authError(HttpStatus.UNAUTHORIZED, 'AUTH_REQUIRED');
    return { session, csrf };
  }
  private response(
    user: { id: string; displayName: string; roles: AuthRole[] },
    session: { absoluteExpiresAt: Date; lastSeenAt: Date },
    csrf: string,
  ) {
    return {
      user: { id: user.id, displayName: user.displayName },
      roles: user.roles,
      permissions: permissionsFor(user.roles),
      csrfToken: csrf,
      expiresAt: session.absoluteExpiresAt.toISOString(),
      idleExpiresAt: new Date(
        Math.min(
          session.absoluteExpiresAt.getTime(),
          session.lastSeenAt.getTime() + IDLE_MS,
        ),
      ).toISOString(),
    };
  }
  async authenticate(token: string): Promise<AuthContext> {
    return this.transaction(async (tx, now) => {
      const { session } = await this.validSession(tx, sha256(token), now);
      return {
        sessionId: session.id,
        tokenHash: session.tokenHash,
        userId: session.userId,
        displayName: session.user.displayName,
        roles: session.user.roles,
        permissions: permissionsFor(session.user.roles),
        csrfHash: session.csrfHash,
        actor: verifiedActor(session.userId),
      };
    });
  }
  async current(context: AuthContext) {
    return this.transaction(async (tx, now) => {
      const { session, csrf } = await this.validSession(
        tx,
        context.tokenHash,
        now,
      );
      const updated = await tx.authSession.update({
        where: { id: session.id },
        data: { lastSeenAt: now },
      });
      return this.response(session.user, updated, csrf);
    });
  }
  /** Recheck live permission and session at business admission, before dispatch. */
  async authorizeBusiness(context: AuthContext, permission: Permission) {
    await this.transaction(async (tx, now) => {
      const { session } = await this.validSession(tx, context.tokenHash, now);
      this.requirePermission(session.user.roles, permission);
      await tx.authSession.update({
        where: { id: session.id },
        data: { lastSeenAt: now },
      });
    });
  }
  /** M5: caller owns the SAME PostgreSQL transaction as review/audit.
   * Uses the auth revocation fence before any business row lock. Context actor
   * fields are never trusted: identity and permission are re-derived from DB.
   */
  async authorizeInTransaction(
    tx: Tx,
    context: AuthContext,
    permission: Permission,
  ): Promise<VerifiedActorContext> {
    if (this.config.get<boolean>('AUTH_ENABLED', false) !== true)
      throw authError(HttpStatus.FORBIDDEN, 'AUTH_DISABLED');
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(140020261215::bigint)`;
    const [{ now }] = await tx.$queryRaw<
      Array<{ now: Date }>
    >`SELECT clock_timestamp() AS now`;
    const { session } = await this.validSession(tx, context.tokenHash, now);
    if (context.sessionId !== session.id || context.userId !== session.userId)
      throw authError(HttpStatus.UNAUTHORIZED, 'AUTH_REQUIRED');
    this.requirePermission(session.user.roles, permission);
    await tx.authSession.update({
      where: { id: session.id },
      data: { lastSeenAt: now },
    });
    return verifiedActor(session.userId);
  }
  async logout(context: AuthContext) {
    await this.transaction(async (tx, now) => {
      const { session } = await this.validSession(tx, context.tokenHash, now);
      this.requirePermission(session.user.roles, 'auth:session:logout');
      await tx.authSession.update({
        where: { id: session.id },
        data: { revokedAt: now },
      });
      await this.event(
        tx,
        'LOGOUT',
        'USER_LOGOUT',
        session.userId,
        session.userId,
      );
    });
  }
  private requirePermission(roles: AuthRole[], permission: Permission) {
    if (!permissionsFor(roles).includes(permission))
      throw authError(HttpStatus.FORBIDDEN, 'AUTH_PERMISSION_DENIED');
  }
  async revoke(context: AuthContext, userId: string) {
    await this.transaction(async (tx, now) => {
      const { session } = await this.validSession(tx, context.tokenHash, now);
      this.requirePermission(session.user.roles, 'auth:sessions:revoke');
      const target = await tx.authUser.findUnique({ where: { id: userId } });
      if (!target) throw authError(HttpStatus.NOT_FOUND, 'AUTH_USER_NOT_FOUND');
      await tx.authUser.update({
        where: { id: userId },
        data: { authVersion: { increment: 1 } },
      });
      await tx.authSession.updateMany({
        where: { userId, revokedAt: null },
        data: { revokedAt: now },
      });
      await this.event(
        tx,
        'SESSION_REVOKED',
        'ADMIN_REVOCATION',
        session.userId,
        userId,
      );
      // Only the successful authorized action refreshes the acting session.
      if (session.userId !== userId)
        await tx.authSession.update({
          where: { id: session.id },
          data: { lastSeenAt: now },
        });
    });
  }
  async permissionDenied(
    context: AuthContext,
    reason: 'PERMISSION_DENIED' | 'CSRF_DENIED' = 'PERMISSION_DENIED',
  ) {
    await this.transaction(async (tx, now) => {
      const { session } = await this.validSession(tx, context.tokenHash, now);
      await this.event(tx, 'ACCESS_DENIED', reason, session.userId);
    });
  }
  async bootstrapUser(input: {
    username: string;
    displayName: string;
    password: string;
    roles: AuthRole[];
  }) {
    if (!isBusinessRole(input.roles))
      throw authError(HttpStatus.BAD_REQUEST, 'AUTH_ROLE_INVALID');
    const hash = await this.passwords.hash(input.password);
    return this.transaction(async (tx) => {
      const user = await tx.authUser.create({
        data: {
          usernameNormalized: input.username,
          displayName: input.displayName,
          passwordHash: hash,
          roles: input.roles,
          rbacVersion: PERMISSION_VERSION,
        },
      });
      await this.event(
        tx,
        'USER_PROVISIONED',
        'EXPLICIT_SYNTHETIC_BOOTSTRAP',
        undefined,
        user.id,
      );
      return { id: user.id };
    });
  }
}
