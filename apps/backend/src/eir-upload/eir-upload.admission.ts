import {
  CanActivate,
  ExecutionContext,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Request, Response } from 'express';
import { timingSafeEqual } from 'node:crypto';
import {
  EIR_UPLOAD_MAX_CONCURRENT_REQUESTS,
  EIR_UPLOAD_TOKEN_HEADER,
} from './eir-upload.constants';

@Injectable()
export class EirUploadAdmission {
  private activeRequests = 0;

  tryAcquire(): boolean {
    if (this.activeRequests >= EIR_UPLOAD_MAX_CONCURRENT_REQUESTS) return false;
    this.activeRequests += 1;
    return true;
  }

  release(): void {
    this.activeRequests = Math.max(0, this.activeRequests - 1);
  }

  get activeCount(): number {
    return this.activeRequests;
  }
}

@Injectable()
export class EirUploadAccessGuard implements CanActivate {
  constructor(
    private readonly config: ConfigService,
    private readonly admission: EirUploadAdmission,
  ) {}

  canActivate(context: ExecutionContext): boolean {
    if (!this.config.get<boolean>('EIR_UPLOAD_ENABLED', false))
      throw new NotFoundException();

    const request = context.switchToHttp().getRequest<Request>();
    const suppliedToken = request.header(EIR_UPLOAD_TOKEN_HEADER);
    const configuredToken = this.config.getOrThrow<string>(
      'EIR_UPLOAD_DEV_TOKEN',
    );
    const supplied = Buffer.from(suppliedToken ?? '', 'utf8');
    const expected = Buffer.from(configuredToken, 'utf8');
    const validToken =
      supplied.length > 0 &&
      supplied.length === expected.length &&
      timingSafeEqual(supplied, expected);
    if (!validToken)
      throw new UnauthorizedException({
        code: 'EIR_UPLOAD_TOKEN_REQUIRED',
        message: 'A valid development upload token is required.',
      });

    if (!this.admission.tryAcquire())
      throw new ServiceUnavailableException({
        code: 'EIR_UPLOAD_BUSY',
        message: 'The EIR upload capacity is busy. Try again later.',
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
