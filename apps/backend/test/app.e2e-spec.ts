import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { PythonHealthClient } from '../src/integrations/python-health.client';
import { setupApp } from '../src/setup';

describe('GET /api/v1/health', () => {
  let app: INestApplication;
  beforeAll(async () => {
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PrismaService)
      .useValue({ ping: () => Promise.resolve(false) })
      .overrideProvider(PythonHealthClient)
      .useValue({ ping: () => Promise.resolve(false) })
      .compile();
    app = module.createNestApplication();
    setupApp(app);
    await app.init();
  });
  afterAll(async () => {
    await app.close();
  });
  it('returns degraded dependency states with HTTP 200', () =>
    request(app.getHttpServer() as Parameters<typeof request>[0])
      .get('/api/v1/health')
      .expect(200)
      .expect({
        status: 'degraded',
        db: 'down',
        optimizer: 'down',
        ocr: 'down',
      }));
});
