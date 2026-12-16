import { useCallback, useEffect, useState } from 'react'
import { apiGet, type Health, type HealthState } from '../api/client'

function nowVietnamTime(): string {
  return new Intl.DateTimeFormat('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(new Date())
}

export function useHealthStatus() {
  const [state, setState] = useState<HealthState>({ kind: 'loading' })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    const timeoutController = new AbortController()
    const timeoutId = window.setTimeout(() => {
      timeoutController.abort(new DOMException('Timeout', 'TimeoutError'))
    }, 10000)

    const onParentAbort = () => timeoutController.abort(controller.signal.reason)
    controller.signal.addEventListener('abort', onParentAbort)

    apiGet<Health>('/health', timeoutController.signal)
      .then((health) => {
        if (!controller.signal.aborted) {
          setState({ kind: 'ready', health, checkedAt: nowVietnamTime() })
        }
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          const message =
            error instanceof Error ? error.message : 'Không thể kết nối API'
          setState({ kind: 'error', message, checkedAt: nowVietnamTime() })
        }
      })
      .finally(() => {
        window.clearTimeout(timeoutId)
        controller.signal.removeEventListener('abort', onParentAbort)
      })

    return () => {
      controller.abort()
    }
  }, [attempt])

  const refresh = useCallback(() => {
    setState({ kind: 'loading' })
    setAttempt((n) => n + 1)
  }, [])

  return { state, refresh }
}
