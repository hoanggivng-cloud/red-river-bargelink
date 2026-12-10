import {
  CanActivate,
  ExecutionContext,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request, Response } from 'express';
import { timingSafeEqual } from 'node:crypto';
import {
  EIR_UPLOAD_MAX_CONCURRENT_REQUESTS,
  EIR_UPLOAD_TOKEN_HEADER,
} from '../eir-upload/eir-upload.constants';

function isLoopback(address: string | undefined): boolean {
  return (
    address === '127.0.0.1' ||
    address === '::1' ||
    address === '::ffff:127.0.0.1'
  );
}

@Injectable()
export class EirWorkflowAdmission {
  private activeRequests = 0;

  acquire(): boolean {
    if (this.activeRequests >= EIR_UPLOAD_MAX_CONCURRENT_REQUESTS) return false;
    this.activeRequests += 1;
    return true;
  }

  release(): void {
    this.activeRequests = Math.max(0, this.activeRequests - 1);
  }
}

@Injectable()
export class EirWorkflowAccessGuard implements CanActivate {
  constructor(
    private readonly config: ConfigService,
    private readonly admission: EirWorkflowAdmission,
  ) {}

  canActivate(context: ExecutionContext): boolean {
    const environment = this.config.get<string>('NODE_ENV', '');
    if (
      !['development', 'test'].includes(environment) ||
      !this.config.get<boolean>('EIR_UPLOAD_ENABLED', false) ||
      !this.config.get<boolean>('EIR_REVIEW_MUTATIONS_ENABLED', false)
    )
      throw new NotFoundException();

    const request = context.switchToHttp().getRequest<Request>();
    if (!isLoopback(request.socket.remoteAddress))
      throw new NotFoundException();

    const configuredToken = this.config.get<string>('EIR_UPLOAD_DEV_TOKEN', '');
    if (Buffer.byteLength(configuredToken, 'utf8') < 32)
      throw new NotFoundException();
    const supplied = Buffer.from(
      request.header(EIR_UPLOAD_TOKEN_HEADER) ?? '',
      'utf8',
    );
    const expected = Buffer.from(configuredToken, 'utf8');
    if (
      supplied.length === 0 ||
      supplied.length !== expected.length ||
      !timingSafeEqual(supplied, expected)
    )
      throw new UnauthorizedException({
        code: 'EIR_WORKFLOW_TOKEN_REQUIRED',
        message: 'A valid local EIR workflow token is required.',
      });

    if (!this.admission.acquire())
      throw new ServiceUnavailableException({
        code: 'EIR_WORKFLOW_BUSY',
        message: 'The local EIR workflow is busy. Try again later.',
      });

    const response = context.switchToHttp().getResponse<Response>();
    let released = false;
    const release = () => {
      if (released) return;
      released = true;
      response.off('finish', release);
      response.off('close', release);
      this.admission.release();
    };
    response.once('finish', release);
    response.once('close', release);
    return true;
  }
}
