import { BusinessMutation } from '../auth/business-policy';
import { ExcelImportAuthorizationInterceptor } from '../auth/business-authorization.guard';
import {
  BadRequestException,
  Controller,
  Post,
  Req,
  UploadedFile,
  UseInterceptors,
  Body,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  ApiBadRequestResponse,
  ApiBody,
  ApiConsumes,
  ApiForbiddenResponse,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { FileInterceptor } from '@nestjs/platform-express';
import { createHash } from 'node:crypto';
import type { AuthRequest } from '../auth/auth.types';
import { BusinessWriteAuditService } from '../auth/business-write-audit.service';
import { assertCatalogWritable } from '../common/catalog-write.guard';
import { ExcelImportOptionsDto } from './dto/excel-import.dto';
import { ExcelImportService } from './excel-import.service';
import { MAX_UPLOAD_BYTES } from './excel-reader';

@ApiTags('Imports')
@Controller('imports')
export class ImportsController {
  constructor(
    private readonly imports: ExcelImportService,
    private readonly config: ConfigService,
    private readonly audit: BusinessWriteAuditService,
  ) {}

  @Post('excel')
  @BusinessMutation('shipment:import', {
    flag: 'CATALOG_WRITES_ENABLED',
    deferredImport: true,
  })
  @ApiOperation({
    summary:
      'Validate or import an XLSX workbook (assumption pending contract approval).',
  })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file'],
      properties: {
        file: { type: 'string', format: 'binary' },
        dryRun: { type: 'boolean', default: false },
      },
    },
  })
  @ApiBadRequestResponse({
    description:
      'Invalid workbook or row validation errors, including shipment rows whose origin/destination has TV2 provenance that is not field-verified and logistics-ready (also reported on dryRun).',
  })
  @ApiResponse({ status: 413, description: 'Uploaded file exceeds 5 MiB.' })
  @ApiForbiddenResponse({
    description:
      'Non-dryRun imports return CATALOG_WRITES_DISABLED unless writes are explicitly enabled for an isolated development/test process; dryRun validation never writes and stays available.',
  })
  @UseInterceptors(
    FileInterceptor('file', {
      limits: {
        fileSize: MAX_UPLOAD_BYTES,
        files: 1,
        fields: 1,
        fieldSize: 32,
      },
      fileFilter: (_request, file, callback) => {
        if (!file.originalname.toLowerCase().endsWith('.xlsx'))
          return callback(
            new BadRequestException('Only .xlsx files are accepted.'),
            false,
          );
        callback(null, true);
      },
    }),
    ExcelImportAuthorizationInterceptor,
  )
  async upload(
    @UploadedFile() file: Express.Multer.File | undefined,
    @Body() options: ExcelImportOptionsDto,
    @Req() request: AuthRequest,
  ) {
    // The multipart body must be parsed to read dryRun, so the write policy is
    // enforced here, before any workbook parsing or database access.
    if (!options.dryRun)
      assertCatalogWritable(this.config, request.socket?.remoteAddress);
    if (!file?.buffer)
      throw new BadRequestException('A workbook file is required.');
    if (options.dryRun) return this.imports.import(file.buffer, true);
    // Provenance: file digest and row counts are audited in the import
    // transaction. Catalog sheets additionally need catalog:write.
    const fileSha256 = createHash('sha256').update(file.buffer).digest('hex');
    return this.imports.import(file.buffer, false, (tx, summary) =>
      this.audit.recordInTransaction(
        tx,
        request.auth,
        {
          permission: 'shipment:import',
          action: 'excel_import.import',
          resourceType: 'excel_import',
        },
        summary.rowCounts.Locations +
          summary.rowCounts.Routes +
          summary.rowCounts.Tariffs >
          0
          ? ['catalog:write']
          : [],
        {
          resourceId: null,
          context: {
            fileSha256,
            fileName: file.originalname.slice(0, 255),
            sizeBytes: file.buffer.length,
            rowCounts: summary.rowCounts,
            totalRows: summary.totalRows,
          },
        },
      ),
    );
  }
}
