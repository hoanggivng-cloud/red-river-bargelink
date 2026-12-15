import { BusinessMutation } from '../auth/business-policy';
import {
  Controller,
  ForbiddenException,
  HttpCode,
  Post,
  Body,
  Req,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request } from 'express';
import {
  ResearchF4RequestDto,
  ResearchF5SolveDto,
} from './research-optimizer.dto';
import { ResearchOptimizerService } from './research-optimizer.service';

function isLoopback(address?: string) {
  return (
    address === '127.0.0.1' ||
    address === '::1' ||
    address === '::ffff:127.0.0.1'
  );
}

@Controller('optimizer-research')
export class ResearchOptimizerController {
  constructor(
    private readonly config: ConfigService,
    private readonly service: ResearchOptimizerService,
  ) {}

  private assertLocalDemo(request: Request) {
    if (
      !this.config.get<boolean>('OPTIMIZER_RESEARCH_DEMO_ENABLED', false) ||
      !['development', 'test'].includes(
        this.config.get<string>('NODE_ENV', 'development'),
      )
    )
      throw new ForbiddenException('Research optimizer demo is disabled.');
    if (!isLoopback(request.socket.remoteAddress))
      throw new ForbiddenException(
        'Research optimizer demo accepts loopback requests only.',
      );
  }

  @Post('f5/solve')
  @BusinessMutation('research:calculate', {
    flag: 'OPTIMIZER_RESEARCH_DEMO_ENABLED',
  })
  @HttpCode(200)
  solveF5(@Req() request: Request, @Body() dto: ResearchF5SolveDto) {
    this.assertLocalDemo(request);
    return this.service.solveF5(dto);
  }

  @Post('f4/breakeven')
  @BusinessMutation('research:calculate', {
    flag: 'OPTIMIZER_RESEARCH_DEMO_ENABLED',
  })
  @HttpCode(200)
  calculateF4(@Req() request: Request, @Body() dto: ResearchF4RequestDto) {
    void dto;
    this.assertLocalDemo(request);
    return this.service.calculateF4();
  }
}
