import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

@Injectable()
export class PythonHealthClient {
  constructor(private readonly config: ConfigService) {}
  async ping(service: 'optimizer' | 'ocr'): Promise<boolean> {
    const key = service.toUpperCase();
    try {
      const response = await fetch(
        `${this.config.getOrThrow<string>(`${key}_URL`).replace(/\/$/, '')}/health`,
        {
          signal: AbortSignal.timeout(
            this.config.getOrThrow<number>(`${key}_TIMEOUT_MS`),
          ),
        },
      );
      if (!response.ok) return false;
      const body = (await response.json()) as { status?: string };
      return body.status === 'ok';
    } catch {
      return false;
    }
  }
}
