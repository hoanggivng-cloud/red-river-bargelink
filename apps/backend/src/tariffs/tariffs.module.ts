import { AuthModule } from '../auth/auth.module';
import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { TariffsController } from './tariffs.controller';
import { TariffsService } from './tariffs.service';

@Module({
  imports: [PrismaModule, AuthModule],
  controllers: [TariffsController],
  providers: [TariffsService],
})
export class TariffsModule {}
