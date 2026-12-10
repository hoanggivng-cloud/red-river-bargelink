import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class Tv2ResearchService {
  constructor(private readonly prisma: PrismaService) {}

  listSourceInventory() {
    return this.prisma.tv2SourceInventory.findMany({
      orderBy: [{ category: 'asc' }, { datasetKey: 'asc' }],
    });
  }

  listResearchRoutes() {
    return this.prisma.tv2ResearchRoute.findMany({
      orderBy: [{ datasetKey: 'asc' }, { recordId: 'asc' }],
    });
  }
}
