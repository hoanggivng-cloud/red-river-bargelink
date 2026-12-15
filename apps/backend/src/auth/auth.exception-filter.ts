import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
} from '@nestjs/common';
import type { Request, Response } from 'express';
/** Auth responses never serialize validation targets, ORM errors or secrets. */
@Catch()
export class AuthExceptionFilter implements ExceptionFilter {
  catch(error: unknown, host: ArgumentsHost) {
    const response = host.switchToHttp().getResponse<Response>();
    const status = error instanceof HttpException ? error.getStatus() : 503;
    const payload =
      error instanceof HttpException ? error.getResponse() : undefined;
    const details =
      typeof payload === 'object' && payload !== null
        ? (payload as { code?: unknown; retryAfter?: unknown })
        : {};
    const code =
      typeof details.code === 'string' && /^AUTH_[A-Z_]+$/.test(details.code)
        ? details.code
        : status === 400
          ? 'AUTH_REQUEST_INVALID'
          : 'AUTH_UNAVAILABLE';
    if (status === 429 && typeof details.retryAfter === 'number')
      response.setHeader('Retry-After', Math.max(1, details.retryAfter));
    response.setHeader('Cache-Control', 'no-store');
    response.status(status).json({
      statusCode: status,
      code,
      message: code,
      path: host.switchToHttp().getRequest<Request>().path,
      timestamp: new Date().toISOString(),
    });
  }
}
