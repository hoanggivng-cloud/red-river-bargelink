import {
  BadGatewayException,
  GatewayTimeoutException,
  HttpException,
  PayloadTooLargeException,
  ServiceUnavailableException,
  UnprocessableEntityException,
  UnsupportedMediaTypeException,
  Injectable,
} from '@nestjs/common';
import {
  OcrExtractionClient,
  OcrExtractionError,
  OcrExtractResponse,
} from '../integrations/ocr-extraction.client';
import { EIR_UPLOAD_MAX_FILE_BYTES } from './eir-upload.constants';

const PDF_MAGIC = Buffer.from('%PDF-');
const JPEG_MAGIC = Buffer.from([0xff, 0xd8, 0xff]);
const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

type SupportedMediaType = 'application/pdf' | 'image/jpeg' | 'image/png';

function beginsWith(buffer: Buffer, signature: Buffer): boolean {
  return (
    buffer.length >= signature.length &&
    buffer.subarray(0, signature.length).equals(signature)
  );
}

function detectedMediaType(buffer: Buffer): SupportedMediaType {
  if (beginsWith(buffer, PDF_MAGIC)) {
    const tail = buffer.subarray(Math.max(0, buffer.length - 1024));
    if (
      buffer.length < PDF_MAGIC.length + 8 ||
      !tail.includes(Buffer.from('%%EOF'))
    )
      throw new UnprocessableEntityException({
        code: 'EIR_DOCUMENT_MALFORMED',
        message: 'The PDF document is malformed or truncated.',
      });
    return 'application/pdf';
  }

  if (beginsWith(buffer, JPEG_MAGIC)) {
    if (buffer.length < 4 || !buffer.includes(Buffer.from([0xff, 0xd9])))
      throw new UnprocessableEntityException({
        code: 'EIR_DOCUMENT_MALFORMED',
        message: 'The JPEG document is malformed or truncated.',
      });
    return 'image/jpeg';
  }

  if (beginsWith(buffer, PNG_MAGIC)) {
    const validHeader =
      buffer.length >= 33 &&
      buffer.readUInt32BE(8) === 13 &&
      buffer.toString('ascii', 12, 16) === 'IHDR' &&
      buffer.readUInt32BE(16) > 0 &&
      buffer.readUInt32BE(20) > 0;
    if (!validHeader || !buffer.includes(Buffer.from('IEND')))
      throw new UnprocessableEntityException({
        code: 'EIR_DOCUMENT_MALFORMED',
        message: 'The PNG document is malformed or truncated.',
      });
    return 'image/png';
  }

  throw new UnsupportedMediaTypeException({
    code: 'EIR_DOCUMENT_UNSUPPORTED',
    message: 'Only PDF, JPEG and PNG documents are accepted.',
  });
}

export function validateEirUpload(file: Express.Multer.File): void {
  if (!file.buffer || file.buffer.length === 0)
    throw new UnprocessableEntityException({
      code: 'EIR_DOCUMENT_MALFORMED',
      message: 'The uploaded document is empty or unreadable.',
    });
  if (file.buffer.length > EIR_UPLOAD_MAX_FILE_BYTES)
    throw new PayloadTooLargeException({
      code: 'EIR_FILE_TOO_LARGE',
      message: 'The uploaded document exceeds the 10 MiB limit.',
    });
  const actualType = detectedMediaType(file.buffer);
  if (actualType !== file.mimetype)
    throw new UnsupportedMediaTypeException({
      code: 'EIR_MEDIA_TYPE_MISMATCH',
      message: 'The declared media type does not match the document content.',
    });
}

function upstreamFailure(error: OcrExtractionError): HttpException {
  switch (error.code) {
    case 'OCR_UNSUPPORTED_MEDIA_TYPE':
      return new UnsupportedMediaTypeException({
        code: error.code,
        message: 'OCR rejected the document media type.',
      });
    case 'OCR_FILE_TOO_LARGE':
      return new PayloadTooLargeException({
        code: error.code,
        message: 'OCR rejected the document size.',
      });
    case 'OCR_UNREADABLE_DOCUMENT':
      return new UnprocessableEntityException({
        code: error.code,
        message: 'OCR could not read the uploaded document.',
      });
    case 'OCR_INVALID_REQUEST':
    case 'OCR_UPSTREAM_ERROR':
    case 'OCR_MALFORMED_RESPONSE':
      return new BadGatewayException({
        code: error.code,
        message: 'OCR service returned an invalid response.',
      });
    case 'OCR_ENGINE_UNAVAILABLE':
    case 'OCR_NETWORK_ERROR':
      return new ServiceUnavailableException({
        code: error.code,
        message: 'OCR service is currently unavailable.',
      });
    case 'OCR_TIMEOUT':
      return new GatewayTimeoutException({
        code: error.code,
        message: 'OCR extraction timed out.',
      });
    case 'OCR_TOO_MANY_PAGES':
      return new UnprocessableEntityException({
        code: error.code,
        message: 'The PDF exceeds the OCR page limit.',
      });
  }
}

@Injectable()
export class EirUploadService {
  constructor(private readonly extraction: OcrExtractionClient) {}

  async extract(file: Express.Multer.File): Promise<OcrExtractResponse> {
    validateEirUpload(file);
    let result: OcrExtractResponse;
    try {
      result = await this.extraction.extract(file.buffer);
    } catch (error: unknown) {
      if (error instanceof OcrExtractionError) throw upstreamFailure(error);
      throw error;
    }

    if (
      result.records.some(
        (record) => record.status !== 'pending' || record.can_confirm !== false,
      )
    )
      throw new BadGatewayException({
        code: 'OCR_EXTRACTION_NOT_PENDING',
        message: 'OCR extraction returned a non-pending record.',
      });

    return result;
  }
}
