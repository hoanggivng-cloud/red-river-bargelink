import type { AuthRequest } from '../auth/auth.types';
import { Req } from '@nestjs/common';
import { BusinessMutation } from '../auth/business-policy';
import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  UnsupportedMediaTypeException,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBody,
  ApiConsumes,
  ApiHeader,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { memoryStorage } from 'multer';
import { DataLabel } from '../generated/prisma/client';
import { EirLifecycleService } from '../eir-persistence/eir-lifecycle.service';
import { EirReviewValidationService } from '../eir-persistence/eir-review-validation.service';
import {
  EIR_UPLOAD_MAX_FILE_BYTES,
  EIR_UPLOAD_TOKEN_HEADER,
} from '../eir-upload/eir-upload.constants';
import { EirWorkflowAccessGuard } from './eir-workflow.admission';
import { EirWorkflowService } from './eir-workflow.service';

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const DATA_LABELS = new Set(Object.values(DataLabel));

function invalidRequest(): BadRequestException {
  return new BadRequestException({
    code: 'EIR_WORKFLOW_REQUEST_INVALID',
    message: 'The EIR workflow request is invalid.',
  });
}

function assertDocumentId(documentId: string): void {
  if (!UUID_PATTERN.test(documentId)) throw invalidRequest();
}

function assertBody(
  value: unknown,
  allowed: string[],
): Record<string, unknown> {
  if (
    typeof value !== 'object' ||
    value === null ||
    Array.isArray(value) ||
    Object.keys(value).some((key) => !allowed.includes(key))
  )
    throw invalidRequest();
  return value as Record<string, unknown>;
}

@ApiTags('EIR Workflow (isolated local MVP only)')
@ApiHeader({
  name: EIR_UPLOAD_TOKEN_HEADER,
  required: true,
  description: 'Operator-provided local token; never ship this value in Vite.',
})
@Controller('eirs/workflow')
@UseGuards(EirWorkflowAccessGuard)
export class EirWorkflowController {
  constructor(
    private readonly workflow: EirWorkflowService,
    private readonly review: EirReviewValidationService,
    private readonly lifecycle: EirLifecycleService,
  ) {}

  @Post()
  @BusinessMutation('eir:upload', {
    flag: 'EIR_UPLOAD_ENABLED',
    requiresM5: true,
  })
  @HttpCode(HttpStatus.CREATED)
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: {
        fileSize: EIR_UPLOAD_MAX_FILE_BYTES,
        files: 1,
        fields: 2,
        parts: 3,
      },
      fileFilter: (_request, file, callback) => {
        if (
          !['application/pdf', 'image/jpeg', 'image/png'].includes(
            file.mimetype,
          )
        )
          return callback(
            new UnsupportedMediaTypeException({
              code: 'EIR_DOCUMENT_UNSUPPORTED',
              message: 'Only PDF, JPEG and PNG documents are accepted.',
            }),
            false,
          );
        callback(null, true);
      },
    }),
  )
  @ApiOperation({
    summary: 'Extract and persist one pending EIR document (local only).',
  })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file', 'dataLabel'],
      properties: {
        file: { type: 'string', format: 'binary' },
        dataLabel: { type: 'string', enum: Object.values(DataLabel) },
        shipmentId: { type: 'string', format: 'uuid' },
      },
    },
  })
  async upload(
    @Req() request: AuthRequest,
    @UploadedFile() file: Express.Multer.File | undefined,
    @Body() body: Record<string, unknown>,
  ) {
    if (!file?.buffer)
      throw new BadRequestException({
        code: 'EIR_FILE_REQUIRED',
        message: 'A document must be uploaded in the file field.',
      });
    if (
      Object.keys(body).some(
        (key) => !['dataLabel', 'shipmentId'].includes(key),
      ) ||
      !DATA_LABELS.has(body.dataLabel as DataLabel) ||
      (body.shipmentId !== undefined &&
        (typeof body.shipmentId !== 'string' ||
          !UUID_PATTERN.test(body.shipmentId)))
    )
      throw invalidRequest();
    const result = await this.workflow.uploadAndPersist(
      {
        file,
        dataLabel: body.dataLabel,
        ...(typeof body.shipmentId === 'string'
          ? { shipmentId: body.shipmentId }
          : {}),
      },
      request.auth,
    );
    return this.mapCreated(result);
  }

  @Get(':documentId')
  @ApiOperation({ summary: 'Read document, OCR attempts, snapshot and audit.' })
  async read(@Param('documentId') documentId: string) {
    assertDocumentId(documentId);
    const result = await this.workflow.readDocument(documentId);
    return {
      document: this.mapDocument(result.document),
      attempts: result.attempts.map((attempt) => ({
        attemptNumber: attempt.attemptNumber,
        ocrResult: attempt.ocrResult,
      })),
      snapshot: result.snapshot,
      audit: result.audit.map((event) => ({
        id: event.id,
        eventType: event.eventType,
        occurredAt: event.occurredAt.toISOString(),
        sourceAttemptNumber: event.sourceAttemptNumber,
        revision: event.revision,
        resultingStatus: event.resultingStatus,
        reason: event.reason,
        actorVerification: event.actorVerification,
        actorSource: event.actorSource,
      })),
    };
  }

  @Post(':documentId/validate')
  @BusinessMutation('eir:validate', {
    flag: 'EIR_REVIEW_MUTATIONS_ENABLED',
    requiresM5: true,
  })
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Validate a page-scoped edited candidate.' })
  async validate(
    @Param('documentId') documentId: string,
    @Body() body: unknown,
  ) {
    assertDocumentId(documentId);
    const input = assertBody(body, [
      'expectedAttemptNumber',
      'expectedContentSha256',
      'pageNumber',
      'editedFields',
      'eventTimeConfirmed',
    ]);
    return this.review.validateCandidate({ documentId, ...input });
  }

  @Post(':documentId/confirm')
  @BusinessMutation('eir:review', {
    flag: 'EIR_REVIEW_MUTATIONS_ENABLED',
    requiresM5: true,
  })
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Revalidate all pages and confirm atomically.' })
  async confirm(
    @Req() request: AuthRequest,
    @Param('documentId') documentId: string,
    @Body() body: unknown,
  ) {
    assertDocumentId(documentId);
    const input = assertBody(body, [
      'expectedAttemptNumber',
      'expectedSnapshotHash',
      'expectedRevision',
      'pages',
    ]);
    return this.lifecycle.confirm({ documentId, ...input }, request.auth);
  }

  @Post(':documentId/reject')
  @BusinessMutation('eir:review', {
    flag: 'EIR_REVIEW_MUTATIONS_ENABLED',
    requiresM5: true,
  })
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Reject a pending document with a reason.' })
  async reject(
    @Param('documentId') documentId: string,
    @Body() body: unknown,
    @Req() request: AuthRequest,
  ) {
    assertDocumentId(documentId);
    const input = assertBody(body, [
      'expectedAttemptNumber',
      'expectedSnapshotHash',
      'expectedRevision',
      'reason',
    ]);
    return this.lifecycle.reject({ documentId, ...input }, request.auth);
  }

  private mapCreated(
    result: Awaited<ReturnType<EirWorkflowService['uploadAndPersist']>>,
  ) {
    return {
      document: this.mapDocument(result.document),
      attemptNumber: result.attemptNumber,
      ocrResult: result.ocrResult,
      snapshot: result.snapshot,
    };
  }

  private mapDocument(document: {
    id: string;
    shipmentId: string | null;
    originalFilename: string | null;
    mimeType: string;
    fileSizeBytes: bigint;
    sha256: string;
    status: string;
    dataLabel: DataLabel;
    uploadedAt: Date;
    confirmedAt: Date | null;
    confirmedFields: unknown;
  }) {
    return {
      id: document.id,
      shipmentId: document.shipmentId,
      originalFilename: document.originalFilename,
      mimeType: document.mimeType,
      fileSizeBytes: document.fileSizeBytes.toString(),
      sha256: document.sha256,
      status: document.status,
      dataLabel: document.dataLabel,
      uploadedAt: document.uploadedAt.toISOString(),
      confirmedAt: document.confirmedAt?.toISOString() ?? null,
      confirmedFields: document.confirmedFields,
    };
  }
}
