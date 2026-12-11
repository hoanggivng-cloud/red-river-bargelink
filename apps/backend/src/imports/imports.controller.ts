import {
  BadRequestException,
  Controller,
  Post,
  UploadedFile,
  UseInterceptors,
  Body,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBody,
  ApiConsumes,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { FileInterceptor } from '@nestjs/platform-express';
import { ExcelImportOptionsDto } from './dto/excel-import.dto';
import { ExcelImportService } from './excel-import.service';
import { MAX_UPLOAD_BYTES } from './excel-reader';

@ApiTags('Imports')
@Controller('imports')
export class ImportsController {
  constructor(private readonly imports: ExcelImportService) {}

  @Post('excel')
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
  )
  async upload(
    @UploadedFile() file: Express.Multer.File | undefined,
    @Body() options: ExcelImportOptionsDto,
  ) {
    if (!file?.buffer)
      throw new BadRequestException('A workbook file is required.');
    const result = await this.imports.import(file.buffer, options.dryRun);
    return result;
  }
}
