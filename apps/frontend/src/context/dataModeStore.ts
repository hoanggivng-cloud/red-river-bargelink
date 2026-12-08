import { createContext } from 'react'
import type {
  CatalogAndShipmentDataService,
  DataMode,
  MockSimulationBehavior,
} from '../services/dataService'

export type DataModeContextValue = {
  dataMode: DataMode
  setDataMode: (mode: DataMode) => void
  dataService: CatalogAndShipmentDataService
  mockSimulation: MockSimulationBehavior
  setMockSimulation: (behavior: MockSimulationBehavior) => void
  mockVersion: number
  resetMockData: () => void
}

export const DataModeContext = createContext<DataModeContextValue | null>(null)
