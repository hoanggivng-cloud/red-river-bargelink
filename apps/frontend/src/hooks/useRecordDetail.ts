import { useEffect, useState } from 'react'
import { ApiClientError, formatApiError, isAbortError } from '../api/client'

export function useRecordDetail<T extends { id: string }>(
  load: (id: string, signal?: AbortSignal) => Promise<T>,
) {
  const [selection, setSelection] = useState<{ id: string } | null>(null)
  const [settled, setSettled] = useState<{
    selection: { id: string }
    record: T | null
    error: ReturnType<typeof formatApiError> | null
  } | null>(null)

  useEffect(() => {
    if (!selection) return
    const controller = new AbortController()

    load(selection.id, controller.signal)
      .then((record) => {
        if (controller.signal.aborted) return
        if (typeof record?.id !== 'string' || record.id.toLowerCase() !== selection.id.toLowerCase()) {
          throw new ApiClientError({
            kind: 'response',
            message: 'ID trong phản hồi khác với bản ghi được yêu cầu.',
          })
        }
        setSettled({ selection, record, error: null })
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted || isAbortError(error)) return
        setSettled({ selection, record: null, error: formatApiError(error) })
      })

    return () => controller.abort()
  }, [load, selection])

  const current = settled?.selection === selection ? settled : null
  return {
    id: selection?.id ?? null,
    record: current?.record ?? null,
    error: current?.error ?? null,
    loading: selection !== null && current === null,
    open: (id: string) => setSelection({ id }),
    close: () => setSelection(null),
  }
}
