import { BusinessMutation } from '../auth/business-policy';
import {
  applyDecorators,
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UseGuards,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiForbiddenResponse } from '@nestjs/swagger';
import type { Request } from 'express';

export const CATALOG_WRITES_DISABLED = 'CATALOG_WRITES_DISABLED';
export const CATALOG_WRITES_LOOPBACK_ONLY = 'CATALOG_WRITES_LOOPBACK_ONLY';

const WRITABLE_ENVIRONMENTS = new Set(['development', 'test']);

export function isLoopbackAddress(address: string | undefined): boolean {
  return (
    address === '127.0.0.1' ||
    address === '::1' ||
    address === '::ffff:127.0.0.1'
  );
}

/**
 * True only when catalogue/shipment writes were explicitly enabled for an
 * isolated development or test process. F14 M3 additionally denies unassigned
 * catalog/shipment permissions; this switch never grants operator authority.
 */
export function catalogWritesEnabled(config: ConfigService): boolean {
  return (
    WRITABLE_ENVIRONMENTS.has(config.get<string>('NODE_ENV', '')) &&
    config.get<boolean>('CATALOG_WRITES_ENABLED', false) === true
  );
}

/**
 * Fail-closed write policy for locations, routes, tariffs, shipments and
 * Excel imports. Throws before any controller or database code runs.
 */
export function assertCatalogWritable(
  config: ConfigService,
  remoteAddress: string | undefined,
): void {
  if (!catalogWritesEnabled(config))
    throw new ForbiddenException({
      error: 'Forbidden',
      code: CATALOG_WRITES_DISABLED,
      message:
        'Catalogue and shipment writes are disabled on this server (read-only research demo; no write authorization is configured).',
    });
  if (!isLoopbackAddress(remoteAddress))
    throw new ForbiddenException({
      error: 'Forbidden',
      code: CATALOG_WRITES_LOOPBACK_ONLY,
      message:
        'Catalogue and shipment writes are accepted only from the local loopback interface.',
    });
}

@Injectable()
export class CatalogWriteGuard implements CanActivate {
  constructor(private readonly config: ConfigService) {}

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<Request>();
    assertCatalogWritable(this.config, request.socket?.remoteAddress);
    return true;
  }
}

/**
 * Marks a catalogue/shipment write route: server-side default deny. With
 * F14 auth the permission must be assigned explicitly (D10 roles); the flag,
 * development/test environment and loopback peer are still required.
 */
export function CatalogWrite(permission: 'catalog:write' | 'shipment:write') {
  return applyDecorators(
    BusinessMutation(permission, { flag: 'CATALOG_WRITES_ENABLED' }),
    UseGuards(CatalogWriteGuard),
    ApiForbiddenResponse({
      description:
        'CATALOG_WRITES_DISABLED when writes are not explicitly enabled for an isolated development/test process; CATALOG_WRITES_LOOPBACK_ONLY for non-loopback clients.',
    }),
  );
}
