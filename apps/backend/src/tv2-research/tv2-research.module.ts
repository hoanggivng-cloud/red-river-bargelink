import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { Tv2ResearchController } from './tv2-research.controller';
import { Tv2ResearchService } from './tv2-research.service';

@Module({
  imports: [PrismaModule],
  controllers: [Tv2ResearchController],
  providers: [Tv2ResearchService],
})
export class Tv2ResearchModule {}
