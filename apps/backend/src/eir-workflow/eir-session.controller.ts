import {
  BadRequestException,
  GoneException,
  InternalServerErrorException,
  Res,
  HttpCode,
  ServiceUnavailableException,
  Body,
  CanActivate,
  Controller,
  ExecutionContext,
  Get,
  Header,
  Injectable,
  NotFoundException,
  Param,
  Post,
  Query,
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
import { createHash } from 'node:crypto';
import { EirSessionStatisticsService } from './eir-session-statistics.service';
import type { Response } from 'express';

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const IDEMPOTENCY_KEY = /^[A-Za-z0-9._:-]{16,128}$/;
const ORIGINAL_EXTENSIONS: Record<string, string> = {
  'application/pdf': 'pdf',
  'image/jpeg': 'jpg',
  'image/png': 'png',
};
function sessionUploadInput(
  request: AuthRequest,
  body: Record<string, unknown>,
) {
  const raw = request.headers['idempotency-key'];
  if (typeof raw !== 'string' || !IDEMPOTENCY_KEY.test(raw))
    throw new BadRequestException({
      code: 'EIR_IDEMPOTENCY_KEY_REQUIRED',
      message:
        'An Idempotency-Key header of 16-128 characters [A-Za-z0-9._:-] is required.',
    });
  if (body.shipmentId !== undefined)
    throw new BadRequestException({
      code: 'EIR_SESSION_SHIPMENT_BINDING_UNSUPPORTED',
      message: 'This isolated workflow does not bind operational shipments.',
    });
  const ack = body.duplicateAcknowledged;
  if (
    Object.keys(body).some(
      (key) => !['dataLabel', 'duplicateAcknowledged'].includes(key),
    ) ||
    (ack !== undefined && ack !== 'true' && ack !== 'false')
  )
    throw new BadRequestException({
      code: 'EIR_WORKFLOW_REQUEST_INVALID',
      message: 'The EIR workflow request is invalid.',
    });
  return { idempotencyKey: raw, duplicateAcknowledged: ack === 'true' };
}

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
    const [original, duplicates] = await Promise.all([
      this.persistence.findOriginalMetadata(id),
      this.persistence.findActiveDuplicates(stored.document.sha256, id),
    ]);
    return {
      ...result,
      original: original
        ? {
            available: original.retainUntil.getTime() > Date.now(),
            sha256: original.sha256,
            mimeType: original.mimeType,
            sizeBytes: original.sizeBytes,
            storedAt: original.storedAt.toISOString(),
            retainUntil: original.retainUntil.toISOString(),
          }
        : { available: false, reason: 'NOT_STORED' },
      duplicates: {
        duplicateOfId: stored.document.duplicateOfId ?? null,
        activeSameContent: duplicates.map((d) => ({
          id: d.id,
          status: d.status,
          uploadedAt: d.uploadedAt.toISOString(),
        })),
      },
      reviewEligibility: {
        isOwnUpload: stored.document.uploaderUserId === request.auth!.userId,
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
  @HttpCode(201)
  async upload(
    @Req() request: AuthRequest,
    @UploadedFile() file: Express.Multer.File | undefined,
    @Body() body: Record<string, unknown>,
    @Res({ passthrough: true }) response: Response,
  ) {
    const session = sessionUploadInput(request, body);
    if (!file?.buffer)
      throw new BadRequestException({
        code: 'EIR_FILE_REQUIRED',
        message: 'A document must be uploaded in the file field.',
      });
    const result = await this.workflow.uploadAndPersist(
      { file, dataLabel: body.dataLabel },
      request.auth,
      session,
    );
    if (result.replayed) response.status(200);
    response.setHeader(
      'Idempotent-Replayed',
      result.replayed ? 'true' : 'false',
    );
    return {
      ...(await this.read(request, result.document.id)),
      uploadOutcome: {
        replayed: result.replayed === true,
        duplicateOfId: result.document.duplicateOfId ?? null,
      },
    };
  }
  @Get(':documentId/original')
  @RequirePermission('eir:read')
  async original(
    @Req() request: AuthRequest,
    @Param('documentId') id: string,
    @Res() response: Response,
  ) {
    if (!UUID_PATTERN.test(id)) throw new NotFoundException();
    await this.read(request, id);
    const { original, now } = await this.persistence.readOriginal(id);
    if (!original)
      throw new NotFoundException({
        code: 'EIR_ORIGINAL_NOT_STORED',
        message: 'No original document is stored for this record.',
      });
    if (original.retainUntil.getTime() <= now.getTime())
      throw new GoneException({
        code: 'EIR_ORIGINAL_EXPIRED',
        message: 'The original document passed its retention period.',
      });
    const content = Buffer.from(original.content);
    const extension = ORIGINAL_EXTENSIONS[original.mimeType];
    if (
      !extension ||
      content.length !== original.sizeBytes ||
      createHash('sha256').update(content).digest('hex') !== original.sha256
    )
      throw new InternalServerErrorException({
        code: 'EIR_ORIGINAL_INTEGRITY_FAILED',
        message: 'The stored original failed its SHA-256 integrity check.',
      });
    response.set({
      'Cache-Control': 'no-store, private',
      'Content-Type': original.mimeType,
      'Content-Length': String(content.length),
      'Content-Disposition': `inline; filename="eir-${id}.${extension}"`,
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; sandbox",
      'Cross-Origin-Resource-Policy': 'same-site',
      'Referrer-Policy': 'no-referrer',
      'X-Eir-Original-Sha256': original.sha256,
    });
    response.status(200).end(content);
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

const optionalNumber = (raw: string | undefined, integer = false) => {
  if (raw === undefined || raw === '') return undefined;
  const value = Number(raw);
  if (
    !Number.isFinite(value) ||
    value < 0 ||
    (integer && (!Number.isSafeInteger(value) || value < 1))
  )
    throw new BadRequestException({
      code: 'EIR_STATISTICS_RULES_INVALID',
      message: 'minHours/maxHours must be non-negative; minSamples >= 1.',
    });
  return value;
};

/** F10 over confirmed, de-duplicated PostgreSQL session documents only. */
@Controller('eirs/session/statistics')
@UseGuards(AuthBoundaryGuard, SessionAuthGuard, PermissionGuard, EirSessionGate)
export class EirSessionStatisticsController {
  constructor(private readonly statistics: EirSessionStatisticsService) {}
  @Get('travel-times')
  @RequirePermission('eir:read')
  @Header('Cache-Control', 'no-store')
  travelTimes(
    @Query('minHours') minHours?: string,
    @Query('maxHours') maxHours?: string,
    @Query('minSamples') minSamples?: string,
  ) {
    const rules = {
      min_hours: optionalNumber(minHours),
      max_hours: optionalNumber(maxHours),
      min_samples: optionalNumber(minSamples, true),
    };
    if (
      rules.min_hours !== undefined &&
      rules.max_hours !== undefined &&
      rules.min_hours >= rules.max_hours
    )
      throw new BadRequestException({
        code: 'EIR_STATISTICS_RULES_INVALID',
        message: 'minHours must be lower than maxHours.',
      });
    return this.statistics.compute(rules);
  }
}
