export type EirTab = 'digitize' | 'live' | 'statistics'

/**
 * #/eir?tab=digitize|live|statistics. Without a valid tab, Backend mode opens
 * the saved OCR history (the digitize workspace is only a local preview
 * there), while Simulation mode opens the sample review workspace (AUD-09).
 */
export function resolveEirTab(tabParam: string | null, dataMode: 'api' | 'mock'): EirTab {
  if (tabParam === 'live' || tabParam === 'statistics' || tabParam === 'digitize') return tabParam
  return dataMode === 'api' ? 'live' : 'digitize'
}
