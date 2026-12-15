import { BusinessMutation } from '../auth/business-policy';
import { isApprovedLocalDemoOrigin } from '../config/cors-origins';
import {
  BadRequestException,
  Body,
  CanActivate,
  Controller,
  ExecutionContext,
  Get,
  ForbiddenException,
  Header,
  HttpCode,
  HttpStatus,
  Injectable,
  NotFoundException,
  Param,
  Post,
  Query,
  Res,
  ServiceUnavailableException,
  UnsupportedMediaTypeException,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { memoryStorage } from 'multer';
import { DataLabel } from '../generated/prisma/client';
import type { EirPageCandidateInput } from '../eir-persistence/eir-lifecycle.service';
import { EIR_UPLOAD_MAX_FILE_BYTES } from '../eir-upload/eir-upload.constants';
import { EirWorkflowAdmission } from './eir-workflow.admission';
import { EirLocalDemoService } from './eir-local-demo.service';

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function isLoopback(address: string | undefined): boolean {
  return (
    address === '127.0.0.1' ||
    address === '::1' ||
    address === '::ffff:127.0.0.1'
  );
}

function assertUuid(value: string): void {
  if (!UUID_PATTERN.test(value))
    throw new BadRequestException({
      code: 'EIR_WORKFLOW_REQUEST_INVALID',
      message: 'The EIR document reference is invalid.',
    });
}

function reviewSnapshot(body: Record<string, unknown>) {
  if (
    !Number.isSafeInteger(body?.sourceAttemptNumber) ||
    Number(body.sourceAttemptNumber) < 1 ||
    !Number.isSafeInteger(body?.expectedRevision) ||
    Number(body.expectedRevision) < 0 ||
    typeof body?.expectedSnapshotHash !== 'string' ||
    !/^[0-9a-f]{64}$/.test(body.expectedSnapshotHash)
  )
    throw new BadRequestException({
      code: 'EIR_REVIEW_SNAPSHOT_REQUIRED',
      message:
        'sourceAttemptNumber, expectedRevision and expectedSnapshotHash are required.',
    });
  return {
    sourceAttemptNumber: body.sourceAttemptNumber as number,
    expectedRevision: body.expectedRevision as number,
    expectedSnapshotHash: body.expectedSnapshotHash,
  };
}

@Injectable()
export class EirLocalDemoGuard implements CanActivate {
  constructor(
    private readonly config: ConfigService,
    private readonly admission: EirWorkflowAdmission,
  ) {}

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<Request>();
    if (
      !['development', 'test'].includes(
        this.config.get<string>('NODE_ENV', ''),
      ) ||
      this.config.get<boolean>('EIR_LOCAL_DEMO_ENABLED', false) !== true ||
      !isLoopback(request.socket.remoteAddress)
    ) {
      throw new NotFoundException();
    }

    if (request.method !== 'GET') {
      const origin = request.headers.origin;
      const approvedOrigins = this.config.get<string[]>('FRONTEND_ORIGINS', []);
      if (!isApprovedLocalDemoOrigin(origin, approvedOrigins))
        throw new ForbiddenException({
          code: 'EIR_ORIGIN_DENIED',
          message:
            'Only an explicitly approved loopback frontend origin may mutate local-demo EIR.',
        });
      if (!this.admission.acquire()) {
        throw new ServiceUnavailableException({
          code: 'EIR_WORKFLOW_BUSY',
          message: 'The local EIR workflow is busy. Try again shortly.',
        });
      }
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
    }
    return true;
  }
}

@ApiTags('EIR Local Demo (loopback development only)')
@Controller('eirs/local-demo')
@UseGuards(EirLocalDemoGuard)
export class EirLocalDemoController {
  constructor(private readonly demo: EirLocalDemoService) {}

  @Get('status')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Check local loopback EIR demo status.' })
  status() {
    return this.demo.getStatus();
  }

  @Get('documents')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'List recent EIR documents with OCR details.' })
  list(@Query('limit') limitText?: string) {
    const parsed = limitText ? Number(limitText) : 50;
    const limit =
      Number.isSafeInteger(parsed) && parsed >= 1 && parsed <= 100
        ? parsed
        : 50;
    return this.demo.listDetailed(limit);
  }

  @Get('documents/:documentId')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Read one EIR document with OCR attempts & audit.' })
  read(@Param('documentId') documentId: string) {
    assertUuid(documentId);
    return this.demo.readDetailed(documentId);
  }

  @Get('documents/:documentId/file')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Stream stored local document preview.' })
  file(@Param('documentId') documentId: string, @Res() res: Response) {
    assertUuid(documentId);
    const preview = this.demo.readPreviewFile(documentId);
    res.setHeader('Content-Type', preview.mimeType);
    res.setHeader('Cache-Control', 'no-store');
    res.send(preview.buffer);
  }

  @Post('documents')
  @BusinessMutation('eir:upload', {
    flag: 'EIR_LOCAL_DEMO_ENABLED',
    requiresM5: true,
  })
  @HttpCode(HttpStatus.CREATED)
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: {
        fileSize: EIR_UPLOAD_MAX_FILE_BYTES,
        files: 1,
        fields: 3,
        parts: 4,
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
    summary: 'Upload file, run Python OCR, and persist pending.',
  })
  upload(
    @UploadedFile() file: Express.Multer.File | undefined,
    @Body() body: Record<string, unknown>,
  ) {
    if (!file?.buffer)
      throw new BadRequestException({
        code: 'EIR_FILE_REQUIRED',
        message: 'A document must be uploaded in the file field.',
      });
    const rawLabel =
      typeof body?.dataLabel === 'string' ? body.dataLabel : 'synthetic';
    if (rawLabel !== DataLabel.synthetic)
      throw new BadRequestException({
        code: 'EIR_DATA_LABEL_INVALID',
        message: 'Local demo accepts synthetic data only.',
      });
    const shipmentId =
      typeof body?.shipmentId === 'string' && body.shipmentId.trim().length > 0
        ? body.shipmentId.trim()
        : undefined;
    if (shipmentId && !UUID_PATTERN.test(shipmentId))
      throw new BadRequestException({
        code: 'EIR_WORKFLOW_REQUEST_INVALID',
        message: 'shipmentId must be a valid UUID.',
      });
    return this.demo.uploadAndRead({
      file,
      dataLabel: rawLabel,
      ...(shipmentId ? { shipmentId } : {}),
    });
  }

  @Post('fixtures')
  @BusinessMutation(null, { flag: 'EIR_LOCAL_DEMO_ENABLED', requiresM5: true })
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Run real Python OCR on a bundled test fixture.' })
  loadFixture(@Body() body: Record<string, unknown>) {
    if (typeof body?.scenario !== 'string' || !body.scenario.trim())
      throw new BadRequestException({
        code: 'EIR_WORKFLOW_REQUEST_INVALID',
        message: 'A fixture scenario key is required.',
      });
    const rawLabel =
      typeof body?.dataLabel === 'string' ? body.dataLabel : 'synthetic';
    if (rawLabel !== DataLabel.synthetic)
      throw new BadRequestException({
        code: 'EIR_DATA_LABEL_INVALID',
        message: 'Local demo accepts synthetic data only.',
      });
    return this.demo.loadFixtureAndRead(body.scenario.trim(), rawLabel);
  }

  @Post('documents/:documentId/validate')
  @BusinessMutation('eir:validate', {
    flag: 'EIR_LOCAL_DEMO_ENABLED',
    requiresM5: true,
  })
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Validate edited fields via Python /v1/validate.' })
  validate(
    @Param('documentId') documentId: string,
    @Body() body: Record<string, unknown>,
  ) {
    assertUuid(documentId);
    const pageNumber = Number(body?.pageNumber ?? 1);
    if (
      !Number.isSafeInteger(pageNumber) ||
      pageNumber < 1 ||
      typeof body?.editedFields !== 'object' ||
      body.editedFields === null ||
      Array.isArray(body.editedFields)
    ) {
      throw new BadRequestException({
        code: 'EIR_WORKFLOW_REQUEST_INVALID',
        message: 'pageNumber and editedFields are required.',
      });
    }
    return this.demo.validatePage({
      documentId,
      pageNumber,
      editedFields: body.editedFields,
      ...(typeof body.eventTimeConfirmed === 'boolean'
        ? { eventTimeConfirmed: body.eventTimeConfirmed }
        : {}),
      ...(typeof body.expectedAttemptNumber === 'number'
        ? { expectedAttemptNumber: body.expectedAttemptNumber }
        : {}),
      ...(typeof body.expectedContentSha256 === 'string'
        ? { expectedContentSha256: body.expectedContentSha256 }
        : {}),
    });
  }

  @Post('documents/:documentId/confirm')
  @BusinessMutation('eir:review', {
    flag: 'EIR_LOCAL_DEMO_ENABLED',
    requiresM5: true,
  })
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Revalidate all pages and confirm EIR document.' })
  confirm(
    @Param('documentId') documentId: string,
    @Body() body: Record<string, unknown>,
  ) {
    assertUuid(documentId);
    if (!Array.isArray(body?.pages) || body.pages.length === 0)
      throw new BadRequestException({
        code: 'EIR_WORKFLOW_REQUEST_INVALID',
        message: 'pages array is required for confirmation.',
      });
    return this.demo.confirmAndRead({
      documentId,
      pages: body.pages as EirPageCandidateInput[],
      ...reviewSnapshot(body),
    });
  }

  @Post('documents/:documentId/reject')
  @BusinessMutation('eir:review', {
    flag: 'EIR_LOCAL_DEMO_ENABLED',
    requiresM5: true,
  })
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Reject a pending EIR document with reason.' })
  reject(
    @Param('documentId') documentId: string,
    @Body() body: Record<string, unknown>,
  ) {
    assertUuid(documentId);
    if (typeof body?.reason !== 'string' || !body.reason.trim())
      throw new BadRequestException({
        code: 'EIR_REJECTION_REASON_INVALID',
        message: 'A non-empty rejection reason is required.',
      });
    return this.demo.rejectAndRead({
      documentId,
      reason: body.reason,
      ...reviewSnapshot(body),
    });
  }

  @Post('seed-travel-pair')
  @BusinessMutation(null, { flag: 'EIR_LOCAL_DEMO_ENABLED', requiresM5: true })
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Extract and confirm a matched synthetic GATE_OUT/GATE_IN pair.',
  })
  seedTravelPair() {
    return this.demo.seedMatchedTravelPair();
  }

  @Get('travel-times')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Compute F10 travel-time statistics via Python /v1/travel-times.',
  })
  travelTimes(
    @Query('minHours') minHoursText?: string,
    @Query('maxHours') maxHoursText?: string,
    @Query('minSamples') minSamplesText?: string,
  ) {
    const parseOptNum = (raw: string | undefined): number | undefined => {
      if (raw === undefined || raw === '') return undefined;
      const n = Number(raw);
      return Number.isFinite(n) && n >= 0 ? n : undefined;
    };
    const minSamples = parseOptNum(minSamplesText);
    return this.demo.computeTravelTimes({
      min_hours: parseOptNum(minHoursText),
      max_hours: parseOptNum(maxHoursText),
      min_samples:
        minSamples !== undefined &&
        Number.isSafeInteger(minSamples) &&
        minSamples >= 1
          ? minSamples
          : undefined,
    });
  }
}
