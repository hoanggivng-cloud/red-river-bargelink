import type { Request } from 'express';
import type { AuthRole } from '../generated/prisma/client';
import type { Permission } from './auth.permissions';
const verified = Symbol('server-verified-session');
export type VerifiedActorContext = Readonly<{
  actorId: string;
  actorVerification: 'verified';
  actorSource: 'session';
  [verified]: true;
}>;
export function verifiedActor(userId: string): VerifiedActorContext {
  return Object.freeze({
    actorId: userId,
    actorVerification: 'verified',
    actorSource: 'session',
    [verified]: true as const,
  });
}
export interface AuthContext {
  sessionId: string;
  tokenHash: string;
  userId: string;
  displayName: string;
  roles: AuthRole[];
  permissions: Permission[];
  csrfHash: string;
  actor: VerifiedActorContext;
}
export interface AuthRequest extends Request {
  auth?: AuthContext;
}
