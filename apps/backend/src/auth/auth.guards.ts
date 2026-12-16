import {
  CanActivate,
  ExecutionContext,
  HttpStatus,
  Injectable,
  SetMetadata,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { isLoopbackAddress } from '../common/catalog-write.guard';
import { AuthService } from './auth.service';
import { authError, readSessionToken, validCsrf } from './auth.security';
import type { AuthRequest } from './auth.types';
import type { Permission } from './auth.permissions';
export const PERMISSION = 'f14:permission';
export const RequirePermission = (permission: Permission) =>
  SetMetadata(PERMISSION, permission);
@Injectable()
export class AuthBoundaryGuard implements CanActivate {
  constructor(private readonly config: ConfigService) {}
  canActivate(context: ExecutionContext) {
    if (this.config.get<boolean>('AUTH_ENABLED', false) !== true)
      throw authError(HttpStatus.NOT_FOUND, 'AUTH_DISABLED');
    const request = context.switchToHttp().getRequest<AuthRequest>();
    if (
      this.config.get<string>('AUTH_COOKIE_PROFILE') === 'loopback_http' &&
      !isLoopbackAddress(request.socket.remoteAddress)
    )
      throw authError(HttpStatus.FORBIDDEN, 'AUTH_LOOPBACK_REQUIRED');
    // Runs before DTO validation: malformed login must not turn on response caching.
    context
      .switchToHttp()
      .getResponse<{ setHeader(name: string, value: string): void }>()
      .setHeader('Cache-Control', 'no-store');
    if (request.method !== 'GET') {
      if (
        !request.headers.origin ||
        request.headers.origin === 'null' ||
        !this.config
          .getOrThrow<string[]>('FRONTEND_ORIGINS')
          .includes(request.headers.origin)
      )
        throw authError(HttpStatus.FORBIDDEN, 'AUTH_ORIGIN_NOT_ALLOWED');
      if (request.headers['sec-fetch-site'] === 'cross-site')
        throw authError(HttpStatus.FORBIDDEN, 'AUTH_ORIGIN_NOT_ALLOWED');
    }
    return true;
  }
}
@Injectable()
export class SessionAuthGuard implements CanActivate {
  constructor(
    private readonly config: ConfigService,
    private readonly service: AuthService,
  ) {}
  async canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest<AuthRequest>();
    const token = readSessionToken(this.config, request);
    if (!token) throw authError(HttpStatus.UNAUTHORIZED, 'AUTH_REQUIRED');
    request.auth = await this.service.authenticate(token);
    return true;
  }
}
@Injectable()
export class CsrfGuard implements CanActivate {
  constructor(private readonly service: AuthService) {}
  async canActivate(context: ExecutionContext) {
    const req = context.switchToHttp().getRequest<AuthRequest>();
    if (
      !req.auth ||
      !validCsrf(req.headers['x-csrf-token'], req.auth.csrfHash)
    ) {
      if (req.auth)
        await this.service.permissionDenied(req.auth, 'CSRF_DENIED');
      throw authError(HttpStatus.FORBIDDEN, 'AUTH_CSRF_INVALID');
    }
    return true;
  }
}

@Injectable()
export class PermissionGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly service: AuthService,
  ) {}
  async canActivate(context: ExecutionContext) {
    const req = context.switchToHttp().getRequest<AuthRequest>();
    if (!req.auth) throw authError(HttpStatus.UNAUTHORIZED, 'AUTH_REQUIRED');
    const permission = this.reflector.getAllAndOverride<Permission | undefined>(
      PERMISSION,
      [context.getHandler(), context.getClass()],
    );
    if (!permission || !req.auth.permissions.includes(permission)) {
      await this.service.permissionDenied(req.auth);
      throw authError(HttpStatus.FORBIDDEN, 'AUTH_PERMISSION_DENIED');
    }
    return true;
  }
}
