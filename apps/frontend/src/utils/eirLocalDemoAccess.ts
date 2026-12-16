import type { CapabilitiesState } from '../context/writeAccess'
export function canUseEirLocalDemo(
  state: CapabilitiesState | undefined,
): boolean {
  return state?.kind === 'ready' && state.capabilities.eirLocalDemo === true
}
