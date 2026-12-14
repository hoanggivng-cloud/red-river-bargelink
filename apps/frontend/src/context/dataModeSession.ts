import type { DataMode } from '../services/dataService'

import { readStoredDataMode, storeDataMode } from './dataModePreference'

export function resolveDataMode(initial: DataMode, hash: string, stored: string | null): DataMode {
  const source = new URLSearchParams(hash.split('?')[1] ?? '').get('source')
  if (source === 'api' || source === 'mock') return source
  return stored === 'api' || stored === 'mock' ? stored : initial
}

export function readDataMode(initial: DataMode): DataMode {
  if (typeof window === 'undefined') return initial
  return resolveDataMode(initial, window.location.hash, readStoredDataMode())
}

export function rememberDataMode(mode: DataMode) {
  storeDataMode(mode)
}
