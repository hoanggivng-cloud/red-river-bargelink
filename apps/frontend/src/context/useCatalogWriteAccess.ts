import { hasSessionPermission } from './authSession'
import { useAuthSession } from './useAuthSession'
import { useDataMode } from './useDataMode'
import { resolveCatalogWriteAccess, type CatalogWriteAccess, type CatalogWriteAction } from './writeAccess'

/**
 * D10: catalog tabs need catalog:write; the shipment list needs shipment:write
 * and real Excel import needs shipment:import. Capability alone never enables
 * a button: the live session must carry the explicit permission.
 */
export function useCatalogWriteAccess(action: CatalogWriteAction = 'catalogWrite'): CatalogWriteAccess {
  const auth = useAuthSession()
  const { dataMode, capabilities } = useDataMode()
  const permission = action==='catalogWrite'?'catalog:write':action==='shipmentImport'?'shipment:import':'shipment:write'
  return {...resolveCatalogWriteAccess(dataMode, capabilities, action, auth),visible:auth.kind==='authenticated'?hasSessionPermission(permission,auth):dataMode==='mock'}
}
