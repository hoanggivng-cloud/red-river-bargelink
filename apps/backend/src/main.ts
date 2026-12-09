import { NestFactory } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import { AppModule } from './app.module';
import { setupApp } from './setup';
import { backendListenHost } from './config/listen-host';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  setupApp(app);
  app.enableShutdownHooks();
  const config = app.get(ConfigService);
  const uploadEnabled = config.getOrThrow<boolean>('EIR_UPLOAD_ENABLED');
  const reviewMutationsEnabled = config.getOrThrow<boolean>(
    'EIR_REVIEW_MUTATIONS_ENABLED',
  );
  await app.listen(
    app.get(ConfigService).getOrThrow<number>('PORT'),
    backendListenHost(uploadEnabled || reviewMutationsEnabled),
  );
}
void bootstrap();
