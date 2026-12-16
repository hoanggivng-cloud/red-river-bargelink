import { Module } from '@nestjs/common';
import { HealthController } from './health.controller';
import { HealthService } from './health.service';
import { PrismaModule } from '../prisma/prisma.module';
import { PythonHealthClient } from '../integrations/python-health.client';

@Module({
  imports: [PrismaModule],
  controllers: [HealthController],
  providers: [HealthService, PythonHealthClient],
})
export class HealthModule {}
