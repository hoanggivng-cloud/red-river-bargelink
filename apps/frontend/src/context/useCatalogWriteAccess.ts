import { useDataMode } from './useDataMode'
import { resolveCatalogWriteAccess, type CatalogWriteAccess } from './writeAccess'

export function useCatalogWriteAccess(): CatalogWriteAccess {
  const { dataMode, capabilities } = useDataMode()
  return resolveCatalogWriteAccess(dataMode, capabilities)
}
