import { useCallback, useMemo, useState, type ReactNode } from 'react'
import { apiDataService } from '../services/apiDataService'
import type { DataMode, MockSimulationBehavior } from '../services/dataService'
import {
  mockDataService,
  resetMockStore,
  setMockSimulationBehavior,
} from '../services/mockDataService'
import { DataModeContext } from './dataModeStore'
import { readDataMode, rememberDataMode } from './dataModeSession'

export function DataModeProvider({
  children,
  initialMode = 'api',
}: {
  children: ReactNode
  initialMode?: DataMode
}) {
  // Default strictly to API Mode; never auto-fallback to Mock on backend error.
  const [dataMode, setDataModeState] = useState<DataMode>(() => readDataMode(initialMode))
  const [mockSimulation, setMockSimulationState] =
    useState<MockSimulationBehavior>('normal')
  const [mockVersion, setMockVersion] = useState(0)

  const setDataMode = useCallback((mode: DataMode) => {
    rememberDataMode(mode)
    setDataModeState(mode)
  }, [])

  const setMockSimulation = useCallback((behavior: MockSimulationBehavior) => {
    setMockSimulationBehavior(behavior)
    setMockSimulationState(behavior)
  }, [])

  const resetMockData = useCallback(() => {
    resetMockStore()
    setMockSimulationBehavior('normal')
    setMockSimulationState('normal')
    setMockVersion((v) => v + 1)
  }, [])

  const value = useMemo(
    () => ({
      dataMode,
      setDataMode,
      dataService: dataMode === 'mock' ? mockDataService : apiDataService,
      mockSimulation,
      setMockSimulation,
      mockVersion,
      resetMockData,
    }),
    [
      dataMode,
      setDataMode,
      mockSimulation,
      setMockSimulation,
      mockVersion,
      resetMockData,
    ],
  )

  return (
    <DataModeContext.Provider value={value}>
      {children}
    </DataModeContext.Provider>
  )
}
