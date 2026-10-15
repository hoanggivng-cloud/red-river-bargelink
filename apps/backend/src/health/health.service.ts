import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { PythonHealthClient } from '../integrations/python-health.client';

@Injectable()
export class HealthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly python: PythonHealthClient,
  ) {}
  async check() {
    const [db, optimizer, ocr] = await Promise.all([
      this.prisma.ping(),
      this.python.ping('optimizer'),
      this.python.ping('ocr'),
    ]);
    return {
      status: db && optimizer && ocr ? 'ok' : 'degraded',
      db: db ? 'up' : 'down',
      optimizer: optimizer ? 'up' : 'down',
      ocr: ocr ? 'up' : 'down',
    };
  }
}
