import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { PasswordHasher } from './password-hasher';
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
    PasswordHasher,
    AuthBoundaryGuard,
    CsrfGuard,
    SessionAuthGuard,
    PermissionGuard,
  ],
  exports: [SessionAuthGuard, CsrfGuard, PermissionGuard, AuthService],
})
export class AuthModule {}
