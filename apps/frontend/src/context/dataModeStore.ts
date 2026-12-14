import { createContext } from 'react'
import type {
  CatalogAndShipmentDataService,
  DataMode,
  MockSimulationBehavior,
} from '../services/dataService'
import type { CapabilitiesState } from './writeAccess'

export type DataModeContextValue = {
  dataMode: DataMode
  setDataMode: (mode: DataMode) => void
  dataService: CatalogAndShipmentDataService
  mockSimulation: MockSimulationBehavior
  setMockSimulation: (behavior: MockSimulationBehavior) => void
  mockVersion: number
  resetMockData: () => void
  /** Server capability flags (GET /capabilities); fail-closed while loading or on error. */
  capabilities: CapabilitiesState
  refreshCapabilities: () => void
}

export const DataModeContext = createContext<DataModeContextValue | null>(null)
