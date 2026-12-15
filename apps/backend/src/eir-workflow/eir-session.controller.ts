import {
  BadRequestException,
  HttpCode,
  ServiceUnavailableException,
  Body,
  CanActivate,
  Controller,
  ExecutionContext,
  Get,
  Injectable,
  NotFoundException,
  Param,
  Post,
  Req,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import { EIR_UPLOAD_MAX_FILE_BYTES } from '../eir-upload/eir-upload.constants';
import { BusinessMutation } from '../auth/business-policy';
import {
  AuthBoundaryGuard,
  SessionAuthGuard,
  CsrfGuard,
  PermissionGuard,
  RequirePermission,
} from '../auth/auth.guards';
import type { AuthRequest } from '../auth/auth.types';
import { EirLifecycleService } from '../eir-persistence/eir-lifecycle.service';
import { EirPersistenceService } from '../eir-persistence/eir-persistence.service';
import { EirReviewValidationService } from '../eir-persistence/eir-review-validation.service';
import { EirWorkflowController } from './eir-workflow.controller';
import { EirWorkflowService } from './eir-workflow.service';
import { EirWorkflowAdmission } from './eir-workflow.admission';
import { isLoopbackAddress } from '../common/catalog-write.guard';

@Injectable()
export class EirSessionGate implements CanActivate {
  constructor(
    private readonly config: ConfigService,
    private readonly admission: EirWorkflowAdmission,
  ) {}
  canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest<AuthRequest>();
    if (
      this.config.get<boolean>('EIR_SESSION_WORKFLOW_ENABLED', false) !==
        true ||
      this.config.get<boolean>('AUTH_ENABLED', false) !== true ||
      this.config.get<string>('AUTH_COOKIE_PROFILE') !== 'loopback_http' ||
      !['development', 'test'].includes(
        this.config.get<string>('NODE_ENV', ''),
      ) ||
      !isLoopbackAddress(request.socket.remoteAddress)
    )
      throw new NotFoundException();
    if (request.method !== 'GET') {
      // Same admission limit as the legacy extractor, after authentication/CSRF.
      if (!this.admission.acquire())
        throw new ServiceUnavailableException('EIR session workflow busy');
      const response = context
        .switchToHttp()
        .getResponse<import('express').Response>();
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
    }
    return true;
  }
}

@Controller('eirs/session/documents')
@UseGuards(AuthBoundaryGuard, SessionAuthGuard, PermissionGuard, EirSessionGate)
export class EirSessionController {
  private readonly delegate: EirWorkflowController;
  constructor(
    private readonly workflow: EirWorkflowService,
    private readonly persistence: EirPersistenceService,
    review: EirReviewValidationService,
    lifecycle: EirLifecycleService,
  ) {
    this.delegate = new EirWorkflowController(workflow, review, lifecycle);
  }
  @Get()
  @RequirePermission('eir:read')
  async list(@Req() request: AuthRequest) {
    const documents = await this.persistence.listRecentSessionDocuments(20);
    return {
      data: await Promise.all(
        documents.map((document) => this.read(request, document.id)),
      ),
    };
  }
  @Get(':documentId')
  @RequirePermission('eir:read')
  async read(@Req() request: AuthRequest, @Param('documentId') id: string) {
    const result = await this.delegate.read(id);
    const stored = await this.workflow.readDocument(id);
    if (
      stored.document.dataLabel !== 'synthetic' ||
      !stored.document.uploaderUserId
    )
      throw new NotFoundException();
    const canReview =
      request.auth!.permissions.includes('eir:review') &&
      stored.document.status === 'pending' &&
      stored.document.uploaderUserId !== request.auth!.userId;
    return {
      ...result,
      reviewEligibility: {
        canReview,
        reason: canReview
          ? null
          : stored.document.uploaderUserId === request.auth!.userId
            ? 'Không được tự review hồ sơ đã tải lên.'
            : 'Cần quyền review và hồ sơ pending.',
      },
    };
  }
  @Post()
  @BusinessMutation('eir:upload', { flag: 'EIR_SESSION_WORKFLOW_ENABLED' })
  @UseGuards(CsrfGuard)
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: {
        fileSize: EIR_UPLOAD_MAX_FILE_BYTES,
        files: 1,
        fields: 2,
        parts: 3,
      },
    }),
  )
  async upload(
    @Req() request: AuthRequest,
    @UploadedFile() file: Express.Multer.File | undefined,
    @Body() body: Record<string, unknown>,
  ) {
    if (body.shipmentId !== undefined)
      throw new BadRequestException({
        code: 'EIR_SESSION_SHIPMENT_BINDING_UNSUPPORTED',
        message: 'This isolated workflow does not bind operational shipments.',
      });
    const result = await this.delegate.upload(request, file, body);
    return this.read(request, result.document.id);
  }
  @HttpCode(200)
  @Post(':documentId/validate')
  @BusinessMutation('eir:validate', { flag: 'EIR_SESSION_WORKFLOW_ENABLED' })
  @UseGuards(CsrfGuard)
  async validate(
    @Req() request: AuthRequest,
    @Param('documentId') id: string,
    @Body() body: unknown,
  ) {
    await this.read(request, id);
    return this.delegate.validate(id, body);
  }
  @HttpCode(200)
  @Post(':documentId/confirm')
  @BusinessMutation('eir:review', { flag: 'EIR_SESSION_WORKFLOW_ENABLED' })
  @UseGuards(CsrfGuard)
  async confirm(
    @Req() request: AuthRequest,
    @Param('documentId') id: string,
    @Body() body: unknown,
  ) {
    await this.read(request, id);
    await this.delegate.confirm(request, id, body);
    return this.read(request, id);
  }
  @HttpCode(200)
  @Post(':documentId/reject')
  @BusinessMutation('eir:review', { flag: 'EIR_SESSION_WORKFLOW_ENABLED' })
  @UseGuards(CsrfGuard)
  async reject(
    @Req() request: AuthRequest,
    @Param('documentId') id: string,
    @Body() body: unknown,
  ) {
    await this.read(request, id);
    await this.delegate.reject(id, body, request);
    return this.read(request, id);
  }
}
