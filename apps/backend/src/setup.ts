import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';

export function setupApp(app: INestApplication) {
  app.setGlobalPrefix('api/v1');
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );
  app.enableCors({
    origin: app.get(ConfigService).getOrThrow<string[]>('FRONTEND_ORIGINS'),
    ...(app.get(ConfigService).get<boolean>('AUTH_ENABLED', false)
      ? { credentials: true }
      : {}),
  });
  SwaggerModule.setup(
    'api/docs',
    app,
    SwaggerModule.createDocument(
      app,
      new DocumentBuilder()
        .setTitle('Red River BargeLink')
        .setVersion('0.1')
        .build(),
    ),
  );
}
