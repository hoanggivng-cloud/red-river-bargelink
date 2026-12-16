import { AuthExceptionFilter } from './auth.exception-filter';
import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  Res,
  UseGuards,
  UseFilters,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Transform } from 'class-transformer';
import { IsNotEmpty, IsString, Matches, MaxLength } from 'class-validator';
import type { Response } from 'express';
import {
  AuthBoundaryGuard,
  CsrfGuard,
  PermissionGuard,
  RequirePermission,
  SessionAuthGuard,
} from './auth.guards';
import { AuthService } from './auth.service';
import { authError, readSessionToken, sessionCookie } from './auth.security';
import type { AuthRequest } from './auth.types';
export class LoginDto {
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsString()
  @Matches(/^[a-z0-9._-]{3,64}$/)
  username!: string;
  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  password!: string;
}
@Controller('auth')
@UseFilters(AuthExceptionFilter)
@UseGuards(AuthBoundaryGuard)
export class AuthController {
  constructor(
    private readonly service: AuthService,
    private readonly config: ConfigService,
  ) {}
  @Post('login')
  @HttpCode(200)
  async login(
    @Body() body: LoginDto,
    @Req() req: AuthRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    if (
      req.headers['x-f14-client'] !== 'browser-v1' ||
      !req.is('application/json') ||
      Buffer.byteLength(body.password) > 1024
    )
      throw authError(HttpStatus.BAD_REQUEST, 'AUTH_REQUEST_INVALID');
    const result = await this.service.login(
      body.username,
      body.password,
      req.socket.remoteAddress ?? 'unknown',
      readSessionToken(this.config, req),
    );
    res.setHeader('Set-Cookie', sessionCookie(this.config, result.token));
    return result.response;
  }
  @Get(['session', 'me'])
  @Header('Cache-Control', 'no-store')
  @UseGuards(SessionAuthGuard, PermissionGuard)
  @RequirePermission('auth:session:read')
  current(@Req() req: AuthRequest) {
    return this.service.current(req.auth!);
  }
  @Get('csrf')
  @Header('Cache-Control', 'no-store')
  @UseGuards(SessionAuthGuard, PermissionGuard)
  @RequirePermission('auth:session:read')
  async csrf(@Req() req: AuthRequest) {
    return { csrfToken: (await this.service.current(req.auth!)).csrfToken };
  }
  @Post('logout')
  @HttpCode(204)
  @UseGuards(SessionAuthGuard, CsrfGuard, PermissionGuard)
  @RequirePermission('auth:session:logout')
  async logout(
    @Req() req: AuthRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    await this.service.logout(req.auth!);
    res.setHeader('Set-Cookie', sessionCookie(this.config, '', true));
  }
  @Post('users/:userId/revoke-sessions')
  @HttpCode(204)
  @UseGuards(SessionAuthGuard, CsrfGuard, PermissionGuard)
  @RequirePermission('auth:sessions:revoke')
  revoke(
    @Req() req: AuthRequest,
    @Param('userId', new ParseUUIDPipe()) id: string,
  ) {
    return this.service.revoke(req.auth!, id);
  }
}
