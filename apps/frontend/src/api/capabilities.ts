import { apiGet } from './client'

/**
 * Server-side feature switches from GET /capabilities. They describe what the
 * NestJS server will accept; they are not user authorization (F14 checks sessions separately). Anything not explicitly `true` is treated as unavailable.
 */
export type ServerCapabilities = {
  authentication?: 'none' | 'session'
  researchScenarioRead?: boolean
  researchPlanningWrite?: boolean
  catalogWrites: boolean
  planCreate: boolean
  allocationLocks: boolean
  eirBrowserMutations: boolean
  eirResearchRead: boolean
  eirSessionWorkflow?: boolean
  eirLocalDemo?: boolean
  optimizerResearchDemo: boolean
}

export const CLOSED_CAPABILITIES: ServerCapabilities = {
  authentication: 'none',
  researchScenarioRead: false,
  researchPlanningWrite: false,
  catalogWrites: false,
  planCreate: false,
  allocationLocks: false,
  eirBrowserMutations: false,
  eirResearchRead: false,
  optimizerResearchDemo: false,
}

/** Fail-closed parser: unknown, missing or non-boolean values become false. */
export function parseServerCapabilities(raw: unknown): ServerCapabilities {
  const source = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const flag = (key: keyof ServerCapabilities) => source[key] === true
  return {
    authentication: source.authentication === 'session' ? 'session' : 'none',
    researchScenarioRead: flag('researchScenarioRead'),
    researchPlanningWrite: flag('researchPlanningWrite'),
    catalogWrites: flag('catalogWrites'),
    planCreate: flag('planCreate'),
    allocationLocks: flag('allocationLocks'),
    eirBrowserMutations: flag('eirBrowserMutations'),
    ...(source.eirSessionWorkflow === true ? {eirSessionWorkflow: true} : {}),
    eirResearchRead: flag('eirResearchRead'),
    ...(source.eirLocalDemo === true ? { eirLocalDemo: true } : {}),
    optimizerResearchDemo: flag('optimizerResearchDemo'),
  }
}

export async function fetchServerCapabilities(
  signal?: AbortSignal,
): Promise<ServerCapabilities> {
  return parseServerCapabilities(await apiGet<unknown>('/capabilities', signal))
}
