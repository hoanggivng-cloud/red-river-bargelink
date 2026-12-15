import { ExecutionContext, HttpException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { AuthBoundaryGuard, PermissionGuard } from './auth.guards';
import { AuthService } from './auth.service';
import type { AuthContext } from './auth.types';
function context(req: object) {
  return {
    switchToHttp: () => ({
      getRequest: () => req,
      getResponse: () => ({ setHeader: jest.fn() }),
    }),
    getHandler: () => function handler() {},
    getClass: () => class Controller {},
  } as unknown as ExecutionContext;
}
function expectStatus(action: () => unknown, status: number) {
  try {
    action();
    throw new Error('Expected rejection');
  } catch (error) {
    expect(error).toBeInstanceOf(HttpException);
    expect((error as HttpException).getStatus()).toBe(status);
  }
}
describe('F14 fail-closed guards', () => {
  it.each([undefined, false, 'false', 'true'])(
    'does not accept non-boolean opt-in %s',
    (flag) => {
      const guard = new AuthBoundaryGuard(
        new ConfigService({ AUTH_ENABLED: flag }),
      );
      expectStatus(() => guard.canActivate(context({})), 404);
    },
  );
  it('does not trust forwarded peer or Origin on loopback HTTP profile', () => {
    const c = new ConfigService({
      AUTH_ENABLED: true,
      AUTH_COOKIE_PROFILE: 'loopback_http',
      FRONTEND_ORIGINS: ['http://127.0.0.1:5199'],
    });
    const req = {
      method: 'POST',
      socket: { remoteAddress: '192.168.1.9' },
      ip: '127.0.0.1',
      headers: {
        origin: 'http://127.0.0.1:5199',
        'x-forwarded-for': '127.0.0.1',
      },
    };
    expectStatus(() => new AuthBoundaryGuard(c).canActivate(context(req)), 403);
  });
  it('denies cross-site metadata even if an explicit Origin was supplied', () => {
    const c = new ConfigService({
      AUTH_ENABLED: true,
      AUTH_COOKIE_PROFILE: 'loopback_http',
      FRONTEND_ORIGINS: ['http://127.0.0.1:5199'],
    });
    expectStatus(
      () =>
        new AuthBoundaryGuard(c).canActivate(
          context({
            method: 'POST',
            socket: { remoteAddress: '127.0.0.1' },
            headers: {
              origin: 'http://127.0.0.1:5199',
              'sec-fetch-site': 'cross-site',
            },
          }),
        ),
      403,
    );
  });
  it('requires explicit permission metadata, not just authenticated context', async () => {
    const denied = jest.fn().mockResolvedValue(undefined);
    const service = { permissionDenied: denied } as unknown as AuthService;
    const reflector = new Reflector();
    const guard = new PermissionGuard(reflector, service);
    await expect(
      guard.canActivate(
        context({
          auth: { permissions: ['auth:sessions:revoke'] } as AuthContext,
        }),
      ),
    ).rejects.toMatchObject({ status: 403 });
    expect(denied).toHaveBeenCalledTimes(1);
  });
  it('rejects missing authenticated context before service', async () => {
    const denied = jest.fn();
    const guard = new PermissionGuard(new Reflector(), {
      permissionDenied: denied,
    } as unknown as AuthService);
    await expect(guard.canActivate(context({}))).rejects.toMatchObject({
      status: 401,
    });
    expect(denied).not.toHaveBeenCalled();
  });
});
