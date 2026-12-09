import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { EirPersistenceRepository } from './eir-persistence.repository';
import { EirPersistenceService } from './eir-persistence.service';

@Module({
  imports: [PrismaModule],
  providers: [EirPersistenceRepository, EirPersistenceService],
  exports: [EirPersistenceService],
})
export class EirPersistenceModule {}
