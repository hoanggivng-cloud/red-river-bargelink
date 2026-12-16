import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { fetchServerCapabilities } from '../api/capabilities'
import { apiDataService } from '../services/apiDataService'
import type { DataMode, MockSimulationBehavior } from '../services/dataService'
import {
  mockDataService,
  resetMockStore,
  setMockSimulationBehavior,
} from '../services/mockDataService'
import { DataModeContext } from './dataModeStore'
import { readDataMode } from './dataModeSession'
import type { CapabilitiesState } from './writeAccess'
import { storeDataMode } from './dataModePreference'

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
  const [capabilities, setCapabilities] = useState<CapabilitiesState>({
    kind: 'loading',
  })
  const [capabilitiesAttempt, setCapabilitiesAttempt] = useState(0)

  useEffect(() => {
    if (dataMode !== 'api') return
    const controller = new AbortController()
    fetchServerCapabilities(controller.signal)
      .then((result) => {
        if (!controller.signal.aborted)
          setCapabilities({ kind: 'ready', capabilities: result })
      })
      .catch(() => {
        if (!controller.signal.aborted) setCapabilities({ kind: 'error' })
      })
    return () => controller.abort()
  }, [dataMode, capabilitiesAttempt])

  const refreshCapabilities = useCallback(() => {
    setCapabilities({ kind: 'loading' })
    setCapabilitiesAttempt((n) => n + 1)
  }, [])

  const setDataMode = useCallback((mode: DataMode) => {
    // Re-selecting Backend must not strand capabilities in loading: the fetch
    // effect only reruns when the actual mode changes (or on explicit refresh).
    if (mode === 'api' && mode !== dataMode) setCapabilities({ kind: 'loading' })
    storeDataMode(mode)
    setDataModeState(mode)
  }, [dataMode])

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
      capabilities,
      refreshCapabilities,
    }),
    [
      capabilities,
      refreshCapabilities,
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
