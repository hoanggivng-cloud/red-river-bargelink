import { Controller, Get } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { catalogWritesEnabled } from '../common/catalog-write.guard';
import { researchAccessEnabled } from '../research-planning/research-access.guard';

export interface ServerCapabilities {
  researchScenarioRead: boolean;
  researchPlanningWrite: boolean;
  /** F14 session availability is not a grant of business permissions. */
  authentication: 'none' | 'session';
  /**
   * POST/PATCH/DELETE on locations, routes, tariffs, shipments and non-dryRun
   * Excel import (D10). True only when the isolated write gate is on AND
   * sessions are enabled; each write still needs an explicitly assigned
   * CATALOG_EDITOR or SHIPMENT_EDITOR permission. Never a grant by itself.
   */
  catalogWrites: boolean;
  /** Excel dryRun validation never writes and is always available. */
  importValidation: true;
  /** No public plan-creation endpoint exists (PlansController is read-only). */
  planCreate: false;
  /** F8 allocation locks have no API. */
  allocationLocks: false;
  /** Legacy dev-token routes never become browser mutation capabilities. */
  eirBrowserMutations: false;
  /** Dedicated synthetic PostgreSQL session workflow, not image-engine readiness. */
  eirSessionWorkflow: boolean;
  /** Read-only synthetic EIR research documents. */
  eirResearchRead: boolean;
  /** Local loopback development EIR full-stack workflow (/api/v1/eirs/local-demo). */
  eirLocalDemo: boolean;
  /** Research-only F4/F5 optimizer execution through NestJS. */
  optimizerResearchDemo: boolean;
}

const DEV_OR_TEST = new Set(['development', 'test']);

@ApiTags('capabilities')
@Controller('capabilities')
export class CapabilitiesController {
  constructor(private readonly config: ConfigService) {}

  @Get()
  @ApiOperation({
    summary:
      'Server-side feature switches the browser may rely on to enable or disable actions. Not authorization.',
  })
  @ApiOkResponse({ description: 'Current capability flags.' })
  get(): ServerCapabilities {
    const devOrTest = DEV_OR_TEST.has(this.config.get<string>('NODE_ENV', ''));
    return {
      researchScenarioRead: researchAccessEnabled(this.config),
      researchPlanningWrite: researchAccessEnabled(this.config, true),
      authentication:
        this.config.get<boolean>('AUTH_ENABLED', false) === true
          ? 'session'
          : 'none',
      catalogWrites:
        catalogWritesEnabled(this.config) &&
        this.config.get<boolean>('AUTH_ENABLED', false) === true,
      importValidation: true,
      planCreate: false,
      allocationLocks: false,
      eirBrowserMutations: false,
      eirSessionWorkflow:
        devOrTest &&
        this.config.get<boolean>('AUTH_ENABLED', false) === true &&
        this.config.get<boolean>('EIR_SESSION_WORKFLOW_ENABLED', false) ===
          true,
      eirResearchRead:
        devOrTest &&
        this.config.get<boolean>('EIR_BROWSER_READ_ENABLED', false) === true,
      eirLocalDemo:
        devOrTest &&
        this.config.get<boolean>('EIR_LOCAL_DEMO_ENABLED', false) === true,
      optimizerResearchDemo:
        devOrTest &&
        this.config.get<boolean>('OPTIMIZER_RESEARCH_DEMO_ENABLED', false) ===
          true,
    };
  }
}
