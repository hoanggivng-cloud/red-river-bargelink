import {
  CallHandler,
  ExecutionContext,
  Injectable,
  Logger,
  NestInterceptor,
} from '@nestjs/common';
import { Request } from 'express';
import { finalize } from 'rxjs/operators';

@Injectable()
export class LoggingInterceptor implements NestInterceptor {
  private readonly logger = new Logger('HTTP');
  intercept(context: ExecutionContext, next: CallHandler) {
    const start = Date.now();
    const request = context.switchToHttp().getRequest<Request>();
    return next
      .handle()
      .pipe(
        finalize(() =>
          this.logger.log(
            `${request.method} ${request.path} ${Date.now() - start}ms`,
          ),
        ),
      );
  }
}
