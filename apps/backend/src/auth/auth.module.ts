import {
  BusinessAuthorizationGuard,
  ExcelImportAuthorizationInterceptor,
} from './business-authorization.guard';
import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { PasswordHasher } from './password-hasher';
import { BusinessWriteAuditService } from './business-write-audit.service';
import {
  AuthBoundaryGuard,
  CsrfGuard,
  PermissionGuard,
  SessionAuthGuard,
} from './auth.guards';
@Module({
  imports: [PrismaModule],
  controllers: [AuthController],
  providers: [
    AuthService,
    BusinessAuthorizationGuard,
    ExcelImportAuthorizationInterceptor,
    PasswordHasher,
    BusinessWriteAuditService,
    AuthBoundaryGuard,
    CsrfGuard,
    SessionAuthGuard,
    PermissionGuard,
  ],
  exports: [
    AuthBoundaryGuard,
    BusinessAuthorizationGuard,
    ExcelImportAuthorizationInterceptor,
    SessionAuthGuard,
    CsrfGuard,
    PermissionGuard,
    AuthService,
    BusinessWriteAuditService,
  ],
})
export class AuthModule {}
