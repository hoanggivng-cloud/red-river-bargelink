import { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { Server } from 'node:http';
import { parseFrontendOrigins } from './config/cors-origins';
import { setupApp } from './setup';

describe('HTTP CORS allowlist', () => {
  let app: INestApplication<Server>;

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      providers: [
        {
          provide: ConfigService,
          useValue: new ConfigService({
            FRONTEND_ORIGINS: parseFrontendOrigins({
              FRONTEND_ORIGINS:
                'http://localhost:5173,http://127.0.0.1:5173,http://192.168.1.20:5173,https://staging.example.com',
            }),
          }),
        },
      ],
    }).compile();
    app = module.createNestApplication<INestApplication<Server>>();
    setupApp(app);
    await app.init();
  });

  afterAll(async () => app.close());

  it.each([
    'http://localhost:5173',
    'http://127.0.0.1:5173',
    'http://192.168.1.20:5173',
    'https://staging.example.com',
  ])('allows GET and preflight from %s', async (origin) => {
    await request(app.getHttpServer())
      .get('/api/v1/test')
      .set('Origin', origin)
      .expect('Access-Control-Allow-Origin', origin);
    await request(app.getHttpServer())
      .options('/api/v1/test')
      .set('Origin', origin)
      .set('Access-Control-Request-Method', 'POST')
      .set('Access-Control-Request-Headers', 'content-type')
      .expect(204)
      .expect('Access-Control-Allow-Origin', origin);
  });

  it.each(['https://unlisted.example.com', 'http://localhost:5174', 'null'])(
    'does not grant browser access to %s',
    async (origin) => {
      const response = await request(app.getHttpServer())
        .options('/api/v1/test')
        .set('Origin', origin)
        .set('Access-Control-Request-Method', 'POST');
      expect(response.headers['access-control-allow-origin']).toBeUndefined();
    },
  );

  it('keeps requests without Origin usable by terminal clients', async () => {
    await request(app.getHttpServer()).get('/api/v1/test').expect(404);
  });
});
