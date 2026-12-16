import { useContext } from 'react'
import {
  DataModeContext,
  type DataModeContextValue,
} from './dataModeStore'

export function useDataMode(): DataModeContextValue {
  const ctx = useContext(DataModeContext)
  if (!ctx) {
    throw new Error('useDataMode must be used inside DataModeProvider.')
  }
  return ctx
}
