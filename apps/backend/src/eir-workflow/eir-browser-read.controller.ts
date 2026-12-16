import {
  BadRequestException,
  CanActivate,
  Controller,
  ExecutionContext,
  Get,
  Header,
  Injectable,
  NotFoundException,
  Param,
  UseGuards,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request } from 'express';
import { EirWorkflowService } from './eir-workflow.service';

function isLoopback(address: string | undefined): boolean {
  return (
    address === '127.0.0.1' ||
    address === '::1' ||
    address === '::ffff:127.0.0.1'
  );
}

@Injectable()
export class EirBrowserReadGuard implements CanActivate {
  constructor(private readonly config: ConfigService) {}

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<Request>();
    if (
      !['development', 'test'].includes(
        this.config.get<string>('NODE_ENV', ''),
      ) ||
      !this.config.get<boolean>('EIR_BROWSER_READ_ENABLED', false) ||
      !isLoopback(request.socket.remoteAddress)
    )
      throw new NotFoundException();
    return true;
  }
}

@Controller('eirs/research-read')
@UseGuards(EirBrowserReadGuard)
export class EirBrowserReadController {
  constructor(private readonly workflow: EirWorkflowService) {}

  @Get('documents')
  @Header('Cache-Control', 'no-store')
  async list() {
    const documents = await this.workflow.listRecentSyntheticDocuments(20);
    return {
      data: documents.map((document) => ({
        id: document.id,
        originalFilename: document.originalFilename,
        mimeType: document.mimeType,
        status: document.status,
        dataLabel: document.dataLabel,
        uploadedAt: document.uploadedAt.toISOString(),
        sha256: document.sha256,
      })),
    };
  }

  @Get('documents/:documentId')
  @Header('Cache-Control', 'no-store')
  async read(@Param('documentId') documentId: string) {
    if (
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        documentId,
      )
    )
      throw new BadRequestException({
        code: 'EIR_WORKFLOW_REQUEST_INVALID',
        message: 'The EIR document reference is invalid.',
      });
    const result = await this.workflow.readDocument(documentId);
    if (result.document.dataLabel !== 'synthetic')
      throw new NotFoundException();
    return {
      document: {
        id: result.document.id,
        originalFilename: result.document.originalFilename,
        mimeType: result.document.mimeType,
        status: result.document.status,
        dataLabel: result.document.dataLabel,
        uploadedAt: result.document.uploadedAt.toISOString(),
        confirmedAt: result.document.confirmedAt?.toISOString() ?? null,
        sha256: result.document.sha256,
      },
      attempts: result.attempts.map((attempt) => ({
        attemptNumber: attempt.attemptNumber,
        ocrResult: attempt.ocrResult,
      })),
      audit: result.audit.map((event) => ({
        eventType: event.eventType,
        occurredAt: event.occurredAt.toISOString(),
        revision: event.revision,
        sourceAttemptNumber: event.sourceAttemptNumber,
        resultingStatus: event.resultingStatus,
        reason: event.reason,
        actorVerification: event.actorVerification,
        actorSource: event.actorSource,
      })),
    };
  }
}
