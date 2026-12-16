import {
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from 'node:crypto';
import { HttpException, HttpStatus } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { parseCookie, stringifySetCookie } from 'cookie';
import type { Request } from 'express';
export const IDLE_MS = 30 * 60_000;
export const ABSOLUTE_MS = 8 * 60 * 60_000;
export const sha256 = (value: string) =>
  createHash('sha256').update(value).digest('hex');
export const randomToken = () => randomBytes(32).toString('base64url');
export function canonicalToken(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    /^[A-Za-z0-9_-]{43}$/.test(value) &&
    Buffer.from(value, 'base64url').toString('base64url') === value
  );
}
export function authError(status: HttpStatus, code: string): HttpException {
  return new HttpException({ code, message: code }, status);
}
export function csrfToken(config: ConfigService, id: string, nonce: string) {
  return createHmac(
    'sha256',
    Buffer.from(config.getOrThrow<string>('AUTH_CSRF_KEY'), 'base64'),
  )
    .update(`bargelink:f14:csrf:v1:${id}:${nonce}`)
    .digest('base64url');
}
export function validCsrf(candidate: unknown, expectedHash: string): boolean {
  return (
    canonicalToken(candidate) &&
    /^[a-f0-9]{64}$/.test(expectedHash) &&
    timingSafeEqual(
      Buffer.from(sha256(candidate), 'hex'),
      Buffer.from(expectedHash, 'hex'),
    )
  );
}
export function cookieName(config: ConfigService) {
  return config.get<string>('AUTH_COOKIE_PROFILE') === 'https'
    ? '__Host-bl_session'
    : 'bl_session_dev';
}
export function readSessionToken(
  config: ConfigService,
  request: Request,
): string | undefined {
  const header = request.headers.cookie ?? '';
  const name = cookieName(config);
  // Ambiguous duplicate cookies fail closed (including differently cased encodings).
  if (
    header.split(';').filter((part) => part.trim().split('=')[0] === name)
      .length !== 1
  )
    return undefined;
  try {
    const token = parseCookie(header)[name];
    return canonicalToken(token) ? token : undefined;
  } catch {
    return undefined;
  }
}
export function sessionCookie(
  config: ConfigService,
  token: string,
  clear = false,
) {
  return stringifySetCookie({
    name: cookieName(config),
    value: clear ? '' : token,
    httpOnly: true,
    secure: config.get<string>('AUTH_COOKIE_PROFILE') === 'https',
    sameSite: 'strict',
    path: '/',
    maxAge: clear ? 0 : ABSOLUTE_MS / 1000,
    ...(clear ? { expires: new Date(0) } : {}),
  });
}
