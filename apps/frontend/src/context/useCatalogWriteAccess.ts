import { useAuthSession } from './useAuthSession'
import { useDataMode } from './useDataMode'
import { resolveCatalogWriteAccess, type CatalogWriteAccess } from './writeAccess'

export function useCatalogWriteAccess(): CatalogWriteAccess {
  useAuthSession()
  const { dataMode, capabilities } = useDataMode()
  return resolveCatalogWriteAccess(dataMode, capabilities)
}
