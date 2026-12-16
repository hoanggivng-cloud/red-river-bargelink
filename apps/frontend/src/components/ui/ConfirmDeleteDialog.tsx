import { AlertCircleIcon } from '../icons/AppIcons'
import { ModalDialog } from './ModalDialog'

type ConfirmDeleteDialogProps = {
  open: boolean
  entityLabel: string
  itemLabel: string
  warningNote?: string
  errorMessage?: string | null
  deleting: boolean
  onCancel: () => void
  onConfirm: () => void
}

export function ConfirmDeleteDialog({
  open,
  entityLabel,
  itemLabel,
  warningNote,
  errorMessage,
  deleting,
  onCancel,
  onConfirm,
}: ConfirmDeleteDialogProps) {
  return (
    <ModalDialog
      open={open}
      title={`Xác nhận xóa ${entityLabel}`}
      subtitle="Thao tác này không thể hoàn tác nếu bản ghi chưa bị tham chiếu."
      onClose={() => {
        if (!deleting) onCancel()
      }}
      footer={
        <div className="dialog-actions">
          <button
            type="button"
            className="btn btn--secondary"
            disabled={deleting}
            onClick={onCancel}
          >
            Hủy
          </button>
          <button
            type="button"
            className="btn btn--danger"
            disabled={deleting}
            onClick={onConfirm}
          >
            {deleting ? 'Đang xóa…' : 'Xác nhận xóa'}
          </button>
        </div>
      }
    >
      <div className="delete-confirm">
        <p className="delete-confirm__target">
          Bạn có chắc muốn xóa {entityLabel} <strong>{itemLabel}</strong>?
        </p>
        {warningNote && <p className="delete-confirm__note">{warningNote}</p>}
        {errorMessage && (
          <div className="form-error-banner" role="alert">
            <AlertCircleIcon size={16} />
            <span>{errorMessage}</span>
          </div>
        )}
      </div>
    </ModalDialog>
  )
}
