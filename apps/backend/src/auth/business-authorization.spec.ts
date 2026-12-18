import 'reflect-metadata';
import { ExecutionContext, HttpException, RequestMethod } from '@nestjs/common';
import { METHOD_METADATA, MODULE_METADATA } from '@nestjs/common/constants';
import { ConfigService } from '@nestjs/config';
import { APP_GUARD, Reflector } from '@nestjs/core';
import { AppModule } from '../app.module';
import { AuthController } from './auth.controller';
import { BUSINESS_POLICY, BusinessMutation } from './business-policy';
import { BusinessAuthorizationGuard } from './business-authorization.guard';
import {
  AuthBoundaryGuard,
  CsrfGuard,
  PermissionGuard,
  SessionAuthGuard,
  PERMISSION,
} from './auth.guards';
import { AuthService } from './auth.service';
import { sha256, randomToken } from './auth.security';
import { permissionsFor } from './auth.permissions';
import { AuthRole } from '../generated/prisma/client';

describe('M3 root authorization policy', () => {
  it('registers the exact authorization guard globally in the production root', () => {
    const providers = Reflect.getMetadata(
      MODULE_METADATA.PROVIDERS,
      AppModule,
    ) as unknown[];
    expect(providers).toContainEqual({
      provide: APP_GUARD,
      useExisting: BusinessAuthorizationGuard,
    });
  });
  it('classifies every registered unsafe route; GET/HEAD/OPTIONS remain public', () => {
    const visited = new Set<unknown>();
    let writes = 0;
    function inspect(module: unknown) {
      if (!module || visited.has(module)) return;
      visited.add(module);
      if (typeof module === 'object')
        return inspect((module as { module?: unknown }).module);
      if (typeof module !== 'function') return;
      const imports = Reflect.getMetadata(MODULE_METADATA.IMPORTS, module) as
        unknown[] | undefined;
      imports?.forEach(inspect);
      const controllers = Reflect.getMetadata(
        MODULE_METADATA.CONTROLLERS,
        module,
      ) as Array<{ prototype: object }> | undefined;
      for (const controller of controllers ?? []) {
        if (controller === AuthController) continue;
        for (const name of Object.getOwnPropertyNames(controller.prototype)) {
          const handler = (controller.prototype as Record<string, unknown>)[
            name
          ];
          if (typeof handler !== 'function') continue;
          const method = Reflect.getMetadata(METHOD_METADATA, handler) as
            RequestMethod | undefined;
          if (
            method === undefined ||
            [
              RequestMethod.GET,
              RequestMethod.HEAD,
              RequestMethod.OPTIONS,
            ].includes(method)
          )
            continue;
          expect(
            Reflect.getMetadata(BUSINESS_POLICY, handler) ??
              Reflect.getMetadata(BUSINESS_POLICY, controller),
          ).toBeDefined();
          writes++;
        }
      }
    }
    inspect(AppModule);
    expect(writes).toBe(35); // Includes the gated saved-plan ALL_ROAD calculation.
  });

  const token = randomToken(),
    csrf = randomToken();
  function setup(role: AuthRole, flag = true) {
    class Controller {
      @BusinessMutation('research:plan:create', {
        flag: 'RESEARCH_PLANNING_ENABLED',
      })
      create(this: void) {}
    }
    const config = new ConfigService({
      AUTH_ENABLED: true,
      AUTH_COOKIE_PROFILE: 'loopback_http',
      FRONTEND_ORIGINS: ['http://127.0.0.1:5199'],
      RESEARCH_PLANNING_ENABLED: flag,
    });
    const auth = {
      authenticate: jest.fn().mockResolvedValue({
        permissions: permissionsFor([role]),
        csrfHash: sha256(csrf),
      }),
      permissionDenied: jest.fn().mockResolvedValue(undefined),
      authorizeBusiness: jest.fn().mockResolvedValue(undefined),
    } as unknown as AuthService;
    const req = {
      method: 'POST',
      headers: {
        origin: 'http://127.0.0.1:5199',
        cookie: 'bl_session_dev=' + token,
        'x-csrf-token': csrf,
      },
      socket: { remoteAddress: '127.0.0.1' },
    };
    const ctx = {
      getType: () => 'http',
      getClass: () => Controller,
      getHandler: () => Controller.prototype.create,
      switchToHttp: () => ({
        getRequest: () => req,
        getResponse: () => ({ setHeader: jest.fn() }),
      }),
    } as unknown as ExecutionContext;
    const guard = new BusinessAuthorizationGuard(
      config,
      auth,
      new Reflector(),
      new AuthBoundaryGuard(config),
      new SessionAuthGuard(config, auth),
      new CsrfGuard(auth),
      new PermissionGuard(new Reflector(), auth),
    );
    return { guard, ctx, req, config, auth };
  }
  it.each([
    AuthRole.ADMIN,
    AuthRole.VIEWER,
    AuthRole.OCR_UPLOADER,
    AuthRole.EIR_REVIEWER,
  ])('denies %s without research permission, including ADMIN', async (role) => {
    const { guard, ctx } = setup(role);
    await expect(guard.canActivate(ctx)).rejects.toMatchObject({ status: 403 });
  });
  it('accepts PLANNER admission with session/CSRF/Origin; business guard still runs next', async () => {
    const { guard, ctx } = setup(AuthRole.PLANNER);
    await expect(guard.canActivate(ctx)).resolves.toBe(true);
  });
  it('keeps disabled business gates authoritative without calling auth', async () => {
    const { guard, ctx, auth } = setup(AuthRole.PLANNER, false);
    await expect(guard.canActivate(ctx)).resolves.toBe(true);
    expect(jest.spyOn(auth, 'authenticate')).not.toHaveBeenCalled();
  });
  it('requires actual auth enablement and a bearer cookie', async () => {
    const { guard, ctx, config, req } = setup(AuthRole.PLANNER);
    config.set('AUTH_ENABLED', false);
    await expect(guard.canActivate(ctx)).rejects.toMatchObject({ status: 401 });
    config.set('AUTH_ENABLED', true);
    req.headers.cookie = '';
    await expect(guard.canActivate(ctx)).rejects.toMatchObject({ status: 401 });
  });
  it.each(['null', 'https://evil.example', ''])(
    'rejects Origin %s before authentication',
    async (origin) => {
      const { guard, ctx, req, auth } = setup(AuthRole.PLANNER);
      req.headers.origin = origin;
      await expect(guard.canActivate(ctx)).rejects.toMatchObject({
        status: 403,
      });
      expect(jest.spyOn(auth, 'authenticate')).not.toHaveBeenCalled();
    },
  );
  it('does not trust forwarded peer claims', async () => {
    const { guard, ctx, req } = setup(AuthRole.PLANNER);
    req.socket.remoteAddress = '10.1.2.3';
    Object.assign(req.headers, { 'x-forwarded-for': '127.0.0.1' });
    await expect(guard.canActivate(ctx)).rejects.toMatchObject({ status: 403 });
  });
  it('denies missing/invalid CSRF', async () => {
    const { guard, ctx, req } = setup(AuthRole.PLANNER);
    req.headers['x-csrf-token'] = '';
    await expect(guard.canActivate(ctx)).rejects.toMatchObject({ status: 403 });
  });
  it.each(['true', 'false', 1])(
    'rejects non-boolean business flag %s',
    async (value) => {
      const { guard, ctx, config } = setup(AuthRole.PLANNER);
      config.set('RESEARCH_PLANNING_ENABLED', value);
      await expect(guard.canActivate(ctx)).rejects.toMatchObject({
        status: 403,
      });
    },
  );
  it('explicit null permission cannot inherit a broader class permission', async () => {
    const { guard, ctx } = setup(AuthRole.PLANNER);
    Reflect.defineMetadata(PERMISSION, 'research:plan:create', ctx.getClass());
    Reflect.defineMetadata(PERMISSION, null, ctx.getHandler());
    await expect(guard.canActivate(ctx)).rejects.toMatchObject({ status: 403 });
  });
  it('denies unclassified future mutation endpoints', async () => {
    const { guard, ctx } = setup(AuthRole.PLANNER);
    const unknown = {
      ...ctx,
      getHandler: () => function unclassified() {},
    } as ExecutionContext;
    await expect(guard.canActivate(unknown)).rejects.toBeInstanceOf(
      HttpException,
    );
  });
});
