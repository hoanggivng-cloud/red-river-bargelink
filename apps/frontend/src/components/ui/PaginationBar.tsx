import type { PaginationMeta } from '../../api/client'
import { ChevronLeftIcon, ChevronRightIcon } from '../icons/AppIcons'

type PaginationBarProps = {
  meta: PaginationMeta
  disabled?: boolean
  onPageChange: (page: number) => void
  onLimitChange: (limit: number) => void
}

export function PaginationBar({
  meta,
  disabled = false,
  onPageChange,
  onLimitChange,
}: PaginationBarProps) {
  const safeTotalPages = Math.max(1, meta.totalPages)

  return (
    <div className="pagination-bar" aria-label="Phân trang danh sách">
      <div className="pagination-bar__info">
        <span>
          Trang <strong>{meta.page}</strong> / {safeTotalPages} · Tổng{' '}
          <strong>{meta.total}</strong> bản ghi
        </span>
      </div>

      <div className="pagination-bar__controls">
        <label className="pagination-bar__size">
          <span>Hiển thị</span>
          <select
            className="field-select field-select--compact"
            value={meta.limit}
            disabled={disabled}
            onChange={(event) => onLimitChange(Number(event.target.value))}
          >
            <option value={10}>10 / trang</option>
            <option value={20}>20 / trang</option>
            <option value={50}>50 / trang</option>
            <option value={100}>100 / trang</option>
          </select>
        </label>

        <div className="pagination-bar__buttons">
          <button
            type="button"
            className="btn btn--secondary btn--sm"
            disabled={disabled || meta.page <= 1}
            onClick={() => onPageChange(meta.page - 1)}
            aria-label="Trang trước"
          >
            <ChevronLeftIcon size={15} />
            <span>Trước</span>
          </button>
          <button
            type="button"
            className="btn btn--secondary btn--sm"
            disabled={disabled || meta.page >= safeTotalPages}
            onClick={() => onPageChange(meta.page + 1)}
            aria-label="Trang sau"
          >
            <span>Sau</span>
            <ChevronRightIcon size={15} />
          </button>
        </div>
      </div>
    </div>
  )
}
