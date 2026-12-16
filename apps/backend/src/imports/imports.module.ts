import { AuthModule } from '../auth/auth.module';
import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { ImportsController } from './imports.controller';
import { ExcelImportService } from './excel-import.service';

@Module({
  imports: [PrismaModule, AuthModule],
  controllers: [ImportsController],
  providers: [ExcelImportService],
})
export class ImportsModule {}
