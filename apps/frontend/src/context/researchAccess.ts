import { resolveBusinessAccess } from './businessAccess'
import { getAuthSnapshot, type AuthState } from './authSession'
import type { CapabilitiesState } from './writeAccess'
import type { DataMode } from '../services/dataService'

/** Capabilities describe this local research boundary, never authenticated roles. */
export function resolveResearchAccess(mode: DataMode, state: CapabilitiesState, auth:AuthState=getAuthSnapshot()) {
  const canRead = mode === 'api' && state.kind === 'ready' && state.capabilities.researchScenarioRead === true
  return {
    canRead,
    canWrite: canRead && resolveBusinessAccess('researchPlanCreate',mode,state,auth).canWrite,
  }
}
