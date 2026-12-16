import { BusinessMutation } from '../auth/business-policy';
import {
  BadRequestException,
  Controller,
  HttpCode,
  HttpStatus,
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
import { EirUploadAccessGuard } from './eir-upload.admission';
import {
  EIR_UPLOAD_MAX_FILE_BYTES,
  EIR_UPLOAD_TOKEN_HEADER,
} from './eir-upload.constants';
import { EirUploadService } from './eir-upload.service';

@ApiTags('EIR Upload (development/test only)')
@Controller('eirs')
@UseGuards(EirUploadAccessGuard)
export class EirUploadController {
  constructor(private readonly uploads: EirUploadService) {}

  @Post('extract')
  @BusinessMutation('eir:upload', { flag: 'EIR_UPLOAD_ENABLED' })
  @HttpCode(HttpStatus.OK)
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: {
        fileSize: EIR_UPLOAD_MAX_FILE_BYTES,
        files: 1,
        fields: 0,
        parts: 1,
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
    summary:
      'Extract EIR fields through the internal OCR service (dev/test only).',
  })
  @ApiHeader({
    name: EIR_UPLOAD_TOKEN_HEADER,
    required: true,
    description:
      'Development/test-only token configured by the Backend operator.',
  })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file'],
      properties: { file: { type: 'string', format: 'binary' } },
    },
  })
  async extract(@UploadedFile() file: Express.Multer.File | undefined) {
    if (!file?.buffer)
      throw new BadRequestException({
        code: 'EIR_FILE_REQUIRED',
        message: 'A document must be uploaded in the file field.',
      });
    return this.uploads.extract(file);
  }
}
