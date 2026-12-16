import { useCatalogWriteAccess } from '../../context/useCatalogWriteAccess'
import { useDataMode } from '../../context/useDataMode'
import type { CatalogWriteAction } from '../../context/writeAccess'

/** Explains, once per screen, why Backend write actions are disabled. */
export function ReadOnlyWriteNotice({
  scope,
  action = 'catalogWrite',
}: {
  scope: string
  action?: CatalogWriteAction
}) {
  const { dataMode } = useDataMode()
  const { canWrite, reason } = useCatalogWriteAccess(action)
  if (dataMode !== 'api' || canWrite || !reason) return null
  return (
    <div className="form-note read-only-note" role="note">
      <strong>Chỉ đọc · {scope}:</strong> {reason} Bạn vẫn xem, lọc và kiểm tra dữ liệu bình thường.
    </div>
  )
}
