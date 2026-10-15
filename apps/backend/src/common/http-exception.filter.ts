import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Request, Response } from 'express';

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpExceptionFilter.name);
  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const request = ctx.getRequest<Request>();
    const statusCode =
      exception instanceof HttpException
        ? exception.getStatus()
        : HttpStatus.INTERNAL_SERVER_ERROR;
    const payload =
      exception instanceof HttpException ? exception.getResponse() : undefined;
    const details =
      typeof payload === 'object'
        ? (payload as { message?: string | string[]; error?: string })
        : undefined;
    if (statusCode >= 500) this.logger.error('Unhandled request failure');
    ctx
      .getResponse<Response>()
      .status(statusCode)
      .json({
        statusCode,
        error:
          details?.error ??
          (statusCode === 500 ? 'Internal Server Error' : 'Request Error'),
        message:
          details?.message ??
          (typeof payload === 'string' ? payload : 'Internal server error'),
        path: request.path,
        timestamp: new Date().toISOString(),
      });
  }
}
