import { Module } from '@nestjs/common';
import { IntegrationsModule } from '../integrations/integrations.module';
import { ResearchOptimizerController } from './research-optimizer.controller';
import { ResearchOptimizerService } from './research-optimizer.service';

@Module({
  imports: [IntegrationsModule],
  controllers: [ResearchOptimizerController],
  providers: [ResearchOptimizerService],
})
export class ResearchOptimizerModule {}
