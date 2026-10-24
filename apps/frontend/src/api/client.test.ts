import { afterEach, describe, expect, it, vi } from 'vitest'
import { apiGet } from './client'

afterEach(() => vi.unstubAllGlobals())

describe('apiGet', () => {
  it('returns parsed API data and forwards the caller cancellation signal', async () => {
    const health = { status: 'ok', db: 'up', optimizer: 'up', ocr: 'up' }
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify(health)))
    vi.stubGlobal('fetch', fetchMock)
    const controller = new AbortController()
    await expect(apiGet('/health', controller.signal)).resolves.toEqual(health)
    expect(fetchMock).toHaveBeenCalledWith(expect.stringMatching(/\/api\/v1\/health$/), { signal: controller.signal })
  })

  it('rejects non-success HTTP responses instead of displaying them as health data', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('Unavailable', { status: 503 })))
    await expect(apiGet('/health')).rejects.toThrow('API trả HTTP 503')
  })

  it('propagates network failure for the page to show a retry state', async () => {
    const error = new TypeError('Failed to fetch')
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(error))
    await expect(apiGet('/health')).rejects.toBe(error)
  })
})
