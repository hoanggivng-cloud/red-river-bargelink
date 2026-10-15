import { Module } from '@nestjs/common';
import { HealthController } from './health.controller';
import { HealthService } from './health.service';
import { PrismaService } from '../prisma/prisma.service';
import { PythonHealthClient } from '../integrations/python-health.client';

@Module({
  controllers: [HealthController],
  providers: [HealthService, PrismaService, PythonHealthClient],
})
export class HealthModule {}
