import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Request, Response } from 'express';
import { MulterError } from 'multer';

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpExceptionFilter.name);
  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const request = ctx.getRequest<Request>();
    const uploadError = exception instanceof MulterError;
    const statusCode =
      exception instanceof HttpException
        ? exception.getStatus()
        : uploadError
          ? exception.code === 'LIMIT_FILE_SIZE'
            ? HttpStatus.PAYLOAD_TOO_LARGE
            : HttpStatus.BAD_REQUEST
          : HttpStatus.INTERNAL_SERVER_ERROR;
    const payload =
      exception instanceof HttpException ? exception.getResponse() : undefined;
    const details =
      typeof payload === 'object' && payload !== null
        ? (payload as {
            message?: string | string[];
            error?: string;
            code?: string;
            errors?: unknown[];
            status?: string;
            totalRows?: number;
            rowCounts?: Record<string, number>;
          })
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
          (typeof payload === 'string'
            ? payload
            : uploadError
              ? exception.code === 'LIMIT_FILE_SIZE'
                ? 'Uploaded file exceeds the allowed size.'
                : 'Invalid multipart upload.'
              : 'Internal server error'),
        path: request.path,
        timestamp: new Date().toISOString(),
        ...(details?.code ? { code: details.code } : {}),
        ...(details?.status ? { status: details.status } : {}),
        ...(typeof details?.totalRows === 'number'
          ? { totalRows: details.totalRows }
          : {}),
        ...(details?.rowCounts ? { rowCounts: details.rowCounts } : {}),
        ...(Array.isArray(details?.errors) ? { errors: details.errors } : {}),
      });
  }
}
