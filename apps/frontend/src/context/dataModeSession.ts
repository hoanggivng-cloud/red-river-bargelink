import type { DataMode } from '../services/dataService'

const KEY = 'bargelink.ui_data_mode.v1'

export function resolveDataMode(initial: DataMode, hash: string, stored: string | null): DataMode {
  const source = new URLSearchParams(hash.split('?')[1] ?? '').get('source')
  if (source === 'api' || source === 'mock') return source
  return stored === 'api' || stored === 'mock' ? stored : initial
}

export function readDataMode(initial: DataMode): DataMode {
  if (typeof window === 'undefined') return initial
  let stored: string | null = null
  try { stored = window.sessionStorage?.getItem(KEY) ?? null } catch { /* storage unavailable */ }
  return resolveDataMode(initial, window.location.hash, stored)
}

export function rememberDataMode(mode: DataMode) {
  try { window.sessionStorage?.setItem(KEY, mode) } catch { /* keep in-memory mode */ }
}
