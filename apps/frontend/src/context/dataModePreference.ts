import type { DataMode } from '../services/dataService'

/**
 * UI preference only (which data source the screens read). It carries no
 * credential or permission: server capabilities still decide what is allowed.
 * Stored per browser tab so a reload keeps the source the user chose.
 */
const DATA_MODE_KEY = 'bargelink.ui_data_mode.v1'

export function readStoredDataMode(): DataMode | null {
  if (typeof window === 'undefined') return null
  try {
    const value = window.sessionStorage?.getItem(DATA_MODE_KEY)
    return value === 'api' || value === 'mock' ? value : null
  } catch {
    return null
  }
}

export function storeDataMode(mode: DataMode): void {
  if (typeof window === 'undefined') return
  try {
    window.sessionStorage?.setItem(DATA_MODE_KEY, mode)
  } catch {
    // Storage may be unavailable (private mode); the preference is optional.
  }
}

export function clearStoredDataMode(): void {
  if (typeof window === 'undefined') return
  try {
    window.sessionStorage?.removeItem(DATA_MODE_KEY)
  } catch {
    // Ignore storage failures.
  }
}
