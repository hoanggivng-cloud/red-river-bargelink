import { AuthService } from './auth.service';
import type { Permission } from './auth.permissions';
import {
  CanActivate,
  ExecutionContext,
  HttpStatus,
  Injectable,
  NestInterceptor,
  CallHandler,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { AuthController } from './auth.controller';
import {
  AuthBoundaryGuard,
  SessionAuthGuard,
  CsrfGuard,
  PermissionGuard,
  PERMISSION,
} from './auth.guards';
import { authError } from './auth.security';
import { BUSINESS_POLICY, type BusinessPolicy } from './business-policy';
import type { AuthRequest } from './auth.types';

@Injectable()
export class BusinessAuthorizationGuard implements CanActivate {
  constructor(
    private readonly config: ConfigService,
    private readonly service: AuthService,
    private readonly reflector: Reflector,
    private readonly boundary: AuthBoundaryGuard,
    private readonly sessions: SessionAuthGuard,
    private readonly csrf: CsrfGuard,
    private readonly permissions: PermissionGuard,
  ) {}
  policy(context: ExecutionContext) {
    return this.reflector.getAllAndOverride<BusinessPolicy | undefined>(
      BUSINESS_POLICY,
      [context.getHandler(), context.getClass()],
    );
  }
  async authorize(context: ExecutionContext) {
    if (this.config.get<boolean>('AUTH_ENABLED', false) !== true)
      throw authError(HttpStatus.UNAUTHORIZED, 'AUTH_REQUIRED');
    this.boundary.canActivate(context);
    await this.sessions.canActivate(context);
    await this.csrf.canActivate(context);
    await this.permissions.canActivate(context);
    // M3 does not attach verified actors or implement self-review/resource policy.
    // Keep legacy EIR persistence and fixture shortcuts closed until M5.
    if (this.policy(context)?.requiresM5)
      throw authError(HttpStatus.FORBIDDEN, 'AUTH_EIR_M5_REQUIRED');
    const permission = this.reflector.getAllAndOverride<Permission>(
      PERMISSION,
      [context.getHandler(), context.getClass()],
    );
    await this.service.authorizeBusiness(
      context.switchToHttp().getRequest<AuthRequest>().auth!,
      permission,
    );
    return true;
  }
  async canActivate(context: ExecutionContext) {
    if (context.getType() !== 'http') return true;
    const request = context.switchToHttp().getRequest<AuthRequest>();
    if (['GET', 'HEAD', 'OPTIONS'].includes(request.method)) return true;
    if (context.getClass() === AuthController) return true; // Own M2 guards.
    const policy = this.policy(context);
    if (!policy)
      throw authError(HttpStatus.FORBIDDEN, 'AUTH_BUSINESS_POLICY_REQUIRED');
    // Disabled gates retain their existing 403/404 contract; never open a route.
    const enabled = this.config.get<unknown>(policy.flag, false);
    if (enabled === false) return true;
    if (enabled !== true)
      throw authError(HttpStatus.FORBIDDEN, 'AUTH_BUSINESS_FLAG_INVALID');
    if (policy.deferredImport) return true; // Multipart parsed by interceptor first.
    return this.authorize(context);
  }
}

/** Runs after FileInterceptor: exact dryRun=true is read-only; defaults are writes. */
@Injectable()
export class ExcelImportAuthorizationInterceptor implements NestInterceptor {
  constructor(
    private readonly guard: BusinessAuthorizationGuard,
    private readonly config: ConfigService,
  ) {}
  async intercept(context: ExecutionContext, next: CallHandler) {
    const req = context
      .switchToHttp()
      .getRequest<{ body?: { dryRun?: unknown } }>();
    const dryRun = req.body?.dryRun === true || req.body?.dryRun === 'true';
    if (
      !dryRun &&
      this.config.get<boolean>('CATALOG_WRITES_ENABLED', false) === true
    )
      await this.guard.authorize(context);
    return next.handle();
  }
}
