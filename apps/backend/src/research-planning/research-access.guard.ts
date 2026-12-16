import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request } from 'express';
import { isLoopbackAddress } from '../common/catalog-write.guard';
import { isApprovedLocalDemoOrigin } from '../config/cors-origins';

/** Local research switches are not operator authentication or F14 roles. */
export function researchAccessEnabled(config: ConfigService, write = false) {
  return (
    ['development', 'test'].includes(config.get<string>('NODE_ENV', '')) &&
    config.get<boolean>(
      write ? 'RESEARCH_PLANNING_ENABLED' : 'RESEARCH_SCENARIO_READ_ENABLED',
      false,
    ) === true
  );
}

function assertPeer(config: ConfigService, request: Request, write: boolean) {
  if (!researchAccessEnabled(config, write))
    throw new ForbiddenException({
      code: write ? 'RESEARCH_WRITE_DISABLED' : 'RESEARCH_READ_DISABLED',
      message: write
        ? 'Research planning mutations are disabled.'
        : 'Research scenario reads are disabled.',
    });
  // Never use request.ip, Forwarded or X-Forwarded-For as authorization.
  if (!isLoopbackAddress(request.socket.remoteAddress))
    throw new ForbiddenException({
      code: 'RESEARCH_LOOPBACK_REQUIRED',
      message: 'Research access requires a direct loopback connection.',
    });
}

@Injectable()
export class ResearchScenarioReadGuard implements CanActivate {
  constructor(private readonly config: ConfigService) {}

  canActivate(context: ExecutionContext): boolean {
    assertPeer(
      this.config,
      context.switchToHttp().getRequest<Request>(),
      false,
    );
    return true;
  }
}

@Injectable()
export class ResearchPlanningWriteGuard implements CanActivate {
  constructor(private readonly config: ConfigService) {}

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<Request>();
    assertPeer(this.config, request, true);
    if (
      !isApprovedLocalDemoOrigin(
        request.headers.origin,
        this.config.get<string[]>('FRONTEND_ORIGINS', []),
      )
    )
      throw new ForbiddenException({
        code: 'RESEARCH_ORIGIN_DENIED',
        message: 'An explicitly approved loopback browser Origin is required.',
      });
    return true;
  }
}
