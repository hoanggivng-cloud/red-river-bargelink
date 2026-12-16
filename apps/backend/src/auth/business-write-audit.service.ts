import {
  ConflictException,
  HttpStatus,
  Injectable,
  Optional,
} from '@nestjs/common';
import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuthService } from './auth.service';
import { PERMISSION_VERSION, type Permission } from './auth.permissions';
import { authError } from './auth.security';
import type { AuthContext } from './auth.types';

export type BusinessDb = Prisma.TransactionClient;
export type BusinessResource =
  'location' | 'route' | 'tariff' | 'shipment' | 'excel_import';
export interface BusinessWriteSpec {
  permission: Extract<
    Permission,
    'catalog:write' | 'shipment:write' | 'shipment:import'
  >;
  action: `${BusinessResource}.${'create' | 'update' | 'delete' | 'import'}`;
  resourceType: BusinessResource;
}

/**
 * D10 synthetic-demo writes: re-checks the session and permission, runs the
 * business write and appends business_write_audit in ONE Serializable
 * transaction. A failed write leaves neither data nor audit behind.
 */
@Injectable()
export class BusinessWriteAuditService {
  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly auth?: AuthService,
  ) {}

  /** For writers that own their transaction (Excel import). */
  async recordInTransaction(
    tx: BusinessDb,
    context: AuthContext | undefined,
    spec: BusinessWriteSpec,
    extraPermissions: BusinessWriteSpec['permission'][],
    described: { resourceId: string | null; context?: Record<string, unknown> },
  ): Promise<void> {
    if (!context || !this.auth)
      throw authError(HttpStatus.UNAUTHORIZED, 'AUTH_REQUIRED');
    const actor = await this.auth.authorizeInTransaction(
      tx,
      context,
      spec.permission,
    );
    for (const permission of extraPermissions)
      await this.auth.authorizeInTransaction(tx, context, permission);
    await tx.businessWriteAudit.create({
      data: {
        actorUserId: actor.actorId,
        action: spec.action,
        resourceType: spec.resourceType,
        resourceId: described.resourceId,
        permission: [spec.permission, ...extraPermissions].join(','),
        permissionVersion: PERMISSION_VERSION,
        context: (described.context ?? {}) as Prisma.InputJsonObject,
      },
    });
  }

  async run<T>(
    context: AuthContext | undefined,
    spec: BusinessWriteSpec,
    work: (db: BusinessDb) => Promise<T>,
    describe: (result: T) => {
      resourceId: string | null;
      context?: Record<string, unknown>;
    },
  ): Promise<T> {
    if (!context || !this.auth)
      throw authError(HttpStatus.UNAUTHORIZED, 'AUTH_REQUIRED');
    try {
      return await this.prisma.$transaction(
        async (tx) => {
          const actor = await this.auth!.authorizeInTransaction(
            tx,
            context,
            spec.permission,
          );
          const result = await work(tx);
          const described = describe(result);
          await tx.businessWriteAudit.create({
            data: {
              actorUserId: actor.actorId,
              action: spec.action,
              resourceType: spec.resourceType,
              resourceId: described.resourceId,
              permission: spec.permission,
              permissionVersion: PERMISSION_VERSION,
              context: (described.context ?? {}) as Prisma.InputJsonObject,
            },
          });
          return result;
        },
        {
          isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
          timeout: 30_000,
        },
      );
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2034'
      )
        throw new ConflictException({
          code: 'BUSINESS_WRITE_CONFLICT',
          message: 'A concurrent change was detected; reload and retry.',
        });
      throw error;
    }
  }
}
