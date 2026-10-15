const baseUrl = import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:3000/api/v1'

export async function apiGet<T>(path: string, signal?: AbortSignal): Promise<T> {
  const response = await fetch(`${baseUrl.replace(/\/$/, '')}${path}`, { signal: signal ?? AbortSignal.timeout(10000) })
  if (!response.ok) throw new Error(`API trả HTTP ${response.status}`)
  return response.json() as Promise<T>
}
export type Health = { status: 'ok' | 'degraded'; db: 'up' | 'down'; optimizer: 'up' | 'down'; ocr: 'up' | 'down' }
