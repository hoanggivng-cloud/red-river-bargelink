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
  const researchDemoEnabled = config.getOrThrow<boolean>(
    'OPTIMIZER_RESEARCH_DEMO_ENABLED',
  );
  const eirBrowserReadEnabled = config.getOrThrow<boolean>(
    'EIR_BROWSER_READ_ENABLED',
  );
  const catalogWritesEnabled = config.getOrThrow<boolean>(
    'CATALOG_WRITES_ENABLED',
  );
  const eirLocalDemoEnabled = config.getOrThrow<boolean>(
    'EIR_LOCAL_DEMO_ENABLED',
  );
  const researchReadEnabled = config.getOrThrow<boolean>(
    'RESEARCH_SCENARIO_READ_ENABLED',
  );
  const researchWriteEnabled = config.getOrThrow<boolean>(
    'RESEARCH_PLANNING_ENABLED',
  );
  await app.listen(
    app.get(ConfigService).getOrThrow<number>('PORT'),
    backendListenHost(
      config.get<boolean>('AUTH_ENABLED', false) ||
        uploadEnabled ||
        reviewMutationsEnabled ||
        researchDemoEnabled ||
        eirBrowserReadEnabled ||
        catalogWritesEnabled ||
        eirLocalDemoEnabled ||
        researchReadEnabled ||
        researchWriteEnabled,
    ),
  );
}
void bootstrap();
