import { apiGet } from './client'

/**
 * Server-side feature switches from GET /capabilities. They describe what the
 * NestJS server will accept; they are not user authorization (F14 is not
 * implemented). Anything not explicitly `true` is treated as unavailable.
 */
export type ServerCapabilities = {
  researchScenarioRead?: boolean
  researchPlanningWrite?: boolean
  catalogWrites: boolean
  planCreate: boolean
  allocationLocks: boolean
  eirBrowserMutations: boolean
  eirResearchRead: boolean
  eirLocalDemo?: boolean
  optimizerResearchDemo: boolean
}

export const CLOSED_CAPABILITIES: ServerCapabilities = {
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
    researchScenarioRead: flag('researchScenarioRead'),
    researchPlanningWrite: flag('researchPlanningWrite'),
    catalogWrites: flag('catalogWrites'),
    planCreate: flag('planCreate'),
    allocationLocks: flag('allocationLocks'),
    eirBrowserMutations: flag('eirBrowserMutations'),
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
