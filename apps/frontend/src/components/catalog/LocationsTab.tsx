import { useCallback, useEffect, useState } from 'react'
import {
  formatApiError,
  isAbortError,
  type PaginationMeta,
} from '../../api/client'
import { useDataMode } from '../../context/useDataMode'
import { useRecordDetail } from '../../hooks/useRecordDetail'
import {
  NODE_TYPE_LABELS,
  NODE_TYPES,
  type LocationRecord,
  type NodeType,
} from '../../types/catalog'
import { formatCoordinates } from '../../utils/formatters'
import {
  EditIcon,
  EyeIcon,
  PlusIcon,
  RefreshIcon,
  TrashIcon,
} from '../icons/AppIcons'
import { ConfirmDeleteDialog } from '../ui/ConfirmDeleteDialog'
import type { FeedbackMessage } from '../ui/FeedbackBanner'
import { ModalDialog } from '../ui/ModalDialog'
import { PaginationBar } from '../ui/PaginationBar'
import { CopyErrorButton } from '../ui/CopyErrorButton'
import { StateNotice } from '../ui/StateNotice'
import { StatusBadge } from '../ui/StatusBadge'
import { LocationFormModal } from './LocationFormModal'
import { ProvenanceBlock } from './ProvenanceBlock'
import { Tv2CoordinateProvenanceBlock } from './Tv2CoordinateProvenanceBlock'
import { useCatalogWriteAccess } from '../../context/useCatalogWriteAccess'

type LocationsTabProps = {
  onFeedback: (feedback: FeedbackMessage) => void
  onCatalogMutated?: () => void
}

const DEFAULT_META: PaginationMeta = {
  page: 1,
  limit: 20,
  total: 0,
  totalPages: 0,
}

export function LocationsTab({
  onFeedback,
  onCatalogMutated,
}: LocationsTabProps) {
  const { dataService, dataMode, mockSimulation } = useDataMode()
  const writeAccess = useCatalogWriteAccess()
  const [page, setPage] = useState(1)
  const [limit, setLimit] = useState(20)
  const [searchInput, setSearchInput] = useState('')
  const [appliedSearch, setAppliedSearch] = useState('')
  const [nodeType, setNodeType] = useState<NodeType | ''>('')
  const [reloadToken, setReloadToken] = useState(0)

  const queryKey = JSON.stringify({
    dataMode,
    mockSimulation: dataMode === 'mock' ? mockSimulation : undefined,
    page,
    limit,
    q: appliedSearch,
    nodeType,
    reloadToken,
  })
  const [settled, setSettled] = useState<{
    queryKey: string
    items: LocationRecord[]
    meta: PaginationMeta
    error: {
      isOffline: boolean
      title: string
      message: string
      details: string[]
    } | null
  }>({
    queryKey: '',
    items: [],
    meta: DEFAULT_META,
    error: null,
  })

  const loading = settled.queryKey !== queryKey
  const items = settled.items
  const meta = settled.meta
  const loadError = loading ? null : settled.error

  const detail = useRecordDetail(dataService.getLocation)
  const detailItem = detail.record
  const [formOpen, setFormOpen] = useState(false)
  const [editingItem, setEditingItem] = useState<LocationRecord | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<LocationRecord | null>(null)
  const [deleteError, setDeleteError] = useState<string | null>(null)
  const [deleting, setDeleting] = useState(false)

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const next = searchInput.trim()
      if (next !== appliedSearch) {
        setAppliedSearch(next)
        setPage(1)
      }
    }, 300)
    return () => window.clearTimeout(timer)
  }, [searchInput, appliedSearch])

  useEffect(() => {
    const controller = new AbortController()

    dataService
      .listLocations(
        {
          page,
          limit,
          q: appliedSearch || undefined,
          nodeType: nodeType || undefined,
        },
        controller.signal,
      )
      .then((res) => {
        if (controller.signal.aborted) return
        setSettled({
          queryKey,
          items: res.data,
          meta: res.meta,
          error: null,
        })
      })
      .catch((error: unknown) => {
        if (isAbortError(error) || controller.signal.aborted) return
        setSettled((prev) => ({
          ...prev,
          queryKey,
          error: formatApiError(error),
        }))
      })

    return () => controller.abort()
  }, [dataService, queryKey, page, limit, appliedSearch, nodeType])

  const triggerReload = useCallback(() => {
    setReloadToken((n) => n + 1)
  }, [])

  const resetFilters = () => {
    setSearchInput('')
    setAppliedSearch('')
    setNodeType('')
    setPage(1)
  }

  const handleSaved = (record: LocationRecord, mode: 'create' | 'edit') => {
    setFormOpen(false)
    setEditingItem(null)
    onFeedback({
      kind: 'success',
      text:
        mode === 'create'
          ? `Đã tạo địa điểm ${record.code} (${record.name}).`
          : `Đã cập nhật địa điểm ${record.code} (${record.name}).`,
    })
    triggerReload()
    onCatalogMutated?.()
  }

  const handleConfirmDelete = async () => {
    if (!deleteTarget || deleting) return
    setDeleting(true)
    setDeleteError(null)
    try {
      await dataService.deleteLocation(deleteTarget.id)
      const deletedCode = deleteTarget.code
      setDeleteTarget(null)
      if (detail.id === deleteTarget.id) detail.close()
      onFeedback({
        kind: 'success',
        text: `Đã xóa địa điểm ${deletedCode}.`,
      })
      if (items.length === 1 && page > 1) {
        setPage((p) => p - 1)
      } else {
        triggerReload()
      }
      onCatalogMutated?.()
    } catch (error: unknown) {
      const formatted = formatApiError(error)
      setDeleteError(formatted.message)
    } finally {
      setDeleting(false)
    }
  }

  const hasFilters = Boolean(appliedSearch || nodeType)

  return (
    <div className="catalog-tab">
      <div className="catalog-toolbar">
        <div className="catalog-filters">
          <input
            type="search"
            className="field-input"
            maxLength={100}
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Tìm theo mã hoặc tên địa điểm…"
            aria-label="Tìm địa điểm"
          />
          <select
            className="field-select"
            value={nodeType}
            onChange={(e) => {
              setNodeType(e.target.value as NodeType | '')
              setPage(1)
            }}
            aria-label="Lọc theo loại địa điểm"
          >
            <option value="">Tất cả loại địa điểm</option>
            {NODE_TYPES.map((type) => (
              <option key={type} value={type}>
                {NODE_TYPE_LABELS[type]}
              </option>
            ))}
          </select>
          {hasFilters && (
            <button
              type="button"
              className="btn btn--secondary btn--sm"
              onClick={resetFilters}
            >
              Xóa bộ lọc
            </button>
          )}
        </div>

        <div className="catalog-actions">
          <button
            type="button"
            className="btn btn--secondary btn--sm"
            disabled={loading}
            onClick={triggerReload}
          >
            <RefreshIcon size={14} className={loading ? 'spin' : undefined} />
            <span>Làm mới</span>
          </button>
          <button
            hidden={writeAccess.visible === false}
              disabled={!writeAccess.canWrite}
            title={writeAccess.reason ?? undefined}
            type="button"
            className="btn btn--primary btn--sm"
            onClick={() => {
              setEditingItem(null)
              setFormOpen(true)
            }}
          >
            <PlusIcon size={15} />
            <span>Thêm địa điểm</span>
          </button>
        </div>
      </div>

      {loading && (
        <StateNotice
          kind="loading"
          title="Đang tải danh mục địa điểm…"
          description={
            dataMode === 'mock'
              ? 'Đang tải địa điểm mô phỏng (synthetic).'
              : 'Đang tải địa điểm đã lưu.'
          }
        />
      )}

      {!loading && loadError && (
        <StateNotice
          kind="error"
          title={loadError.isOffline ? 'Không tải được dữ liệu' : loadError.title}
          description={
            loadError.isOffline
              ? 'Không kết nối được máy chủ. Kiểm tra kết nối rồi bấm Thử lại.'
              : loadError.message
          }
          actionLabel="Thử lại"
          onAction={triggerReload}
          meta={
            loadError.details.length > 0 ? (
              <CopyErrorButton details={loadError.details} />
            ) : undefined
          }
        />
      )}

      {!loading && !loadError && items.length === 0 && (
        <StateNotice
          kind="empty"
          title={
            hasFilters
              ? 'Không tìm thấy địa điểm khớp bộ lọc'
              : 'Chưa có địa điểm nào'
          }
          description={
            hasFilters
              ? 'Thử đổi từ khóa tìm kiếm hoặc bỏ lọc loại địa điểm.'
              : writeAccess.canWrite
                ? 'Thêm địa điểm KCN, ICD hoặc cảng đích khi có đủ thông tin nguồn và tọa độ.'
                : 'Máy chủ đang ở chế độ chỉ đọc nên chưa thể thêm địa điểm.'
          }
          actionLabel={hasFilters ? 'Xóa bộ lọc' : writeAccess.canWrite ? 'Thêm địa điểm' : undefined}
          onAction={
            hasFilters
              ? resetFilters
              : () => {
                  setEditingItem(null)
                  setFormOpen(true)
                }
          }
        />
      )}

      {!loading && !loadError && items.length > 0 && (
        <>
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th scope="col">Địa điểm</th>
                  <th scope="col">Loại</th>
                  <th scope="col">Tỉnh / Thành</th>
                  <th scope="col">Tọa độ</th>
                  <th scope="col" className="col-actions">
                    Thao tác
                  </th>
                </tr>
              </thead>
              <tbody>
                {items.map((loc) => {
                  return (
                    <tr key={loc.id}>
                      <td>
                        <div className="cell-primary">{loc.name}</div>
                        <div className="cell-secondary">{loc.code}</div>
                      </td>
                      <td>{NODE_TYPE_LABELS[loc.nodeType]}</td>
                      <td>
                        {loc.province ?? (
                          <span className="text-muted">Chưa có</span>
                        )}
                      </td>
                      <td className="cell-mono">
                        {formatCoordinates(loc.latitude, loc.longitude)}
                      </td>
                      <td className="col-actions">
                        <div className="row-actions">
                          <button
                            type="button"
                            className="icon-btn"
                            data-tip="Xem chi tiết"
                            aria-label={`Xem chi tiết ${loc.code}`}
                            onClick={() => detail.open(loc.id)}
                          >
                            <EyeIcon size={16} />
                          </button>
                          <button
                            type="button"
                            className="icon-btn"
                            hidden={writeAccess.visible === false}
              disabled={!writeAccess.canWrite}
                            data-tip="Chỉnh sửa"
                            title={writeAccess.reason ?? undefined}
                            aria-label={`Chỉnh sửa ${loc.code}`}
                            onClick={() => {
                              setEditingItem(loc)
                              setFormOpen(true)
                            }}
                          >
                            <EditIcon size={16} />
                          </button>
                          <button
                            type="button"
                            className="icon-btn icon-btn--danger"
                            hidden={writeAccess.visible === false}
              disabled={!writeAccess.canWrite}
                            data-tip="Xóa"
                            title={writeAccess.reason ?? undefined}
                            aria-label={`Xóa ${loc.code}`}
                            onClick={() => {
                              setDeleteError(null)
                              setDeleteTarget(loc)
                            }}
                          >
                            <TrashIcon size={16} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>

          <PaginationBar
            meta={meta}
            disabled={loading}
            onPageChange={(nextPage) => setPage(nextPage)}
            onLimitChange={(nextLimit) => {
              setLimit(nextLimit)
              setPage(1)
            }}
          />
        </>
      )}

      <ModalDialog
        open={detail.id !== null}
        variant="drawer"
        title={detailItem ? `${detailItem.code} — ${detailItem.name}` : 'Chi tiết địa điểm'}
        subtitle="Chi tiết địa điểm và truy vết nguồn"
        onClose={detail.close}
        footer={
          detailItem && (
            <div className="dialog-actions">
              <button
                hidden={writeAccess.visible === false}
              disabled={!writeAccess.canWrite}
                title={writeAccess.reason ?? undefined}
                type="button"
                className="btn btn--secondary"
                onClick={() => {
                  const target = detailItem
                  detail.close()
                  setEditingItem(target)
                  setFormOpen(true)
                }}
              >
                <EditIcon size={15} />
                <span>Chỉnh sửa</span>
              </button>
              <button
                type="button"
                className="btn btn--primary"
                onClick={detail.close}
              >
                Đóng
              </button>
            </div>
          )
        }
      >
        {detail.loading && (
          <StateNotice
            kind="loading"
            title="Đang tải chi tiết…"
            description="Chi tiết địa điểm sẽ hiển thị khi có phản hồi."
          />
        )}
        {detail.error && (
          <StateNotice
            kind="error"
            title={detail.error.title}
            description={detail.error.message}
            actionLabel="Thử lại"
            onAction={() => {
              if (detail.id) detail.open(detail.id)
            }}
          />
        )}
        {detailItem && (
          <div className="detail-stack">
            <div className="detail-section">
              <h3 className="detail-section__title">Thông tin địa điểm</h3>
              <dl className="detail-list">
                <div className="detail-row">
                  <dt>ID (UUID)</dt>
                  <dd className="cell-mono">{detailItem.id}</dd>
                </div>
                <div className="detail-row">
                  <dt>Mã</dt>
                  <dd>{detailItem.code}</dd>
                </div>
                <div className="detail-row">
                  <dt>Tên</dt>
                  <dd>{detailItem.name}</dd>
                </div>
                <div className="detail-row">
                  <dt>Loại nút</dt>
                  <dd>{NODE_TYPE_LABELS[detailItem.nodeType]}</dd>
                </div>
                <div className="detail-row">
                  <dt>Tỉnh / Thành</dt>
                  <dd>{detailItem.province ?? 'Chưa có dữ liệu'}</dd>
                </div>
                <div className="detail-row">
                  <dt>Địa chỉ</dt>
                  <dd>{detailItem.address ?? 'Chưa có dữ liệu'}</dd>
                </div>
                <div className="detail-row">
                  <dt>Vĩ độ (Latitude)</dt>
                  <dd className="cell-mono">{detailItem.latitude}</dd>
                </div>
                <div className="detail-row">
                  <dt>Kinh độ (Longitude)</dt>
                  <dd className="cell-mono">{detailItem.longitude}</dd>
                </div>
                <div className="detail-row">
                  <dt>Trạng thái danh mục (isActive)</dt>
                  <dd>
                    <StatusBadge
                      tone={detailItem.isActive ? 'success' : 'neutral'}
                    >
                      {detailItem.isActive ? 'Đang bật (isActive=true)' : 'Tạm ngưng (isActive=false)'}
                    </StatusBadge>
                  </dd>
                </div>
                <div className="detail-row">
                  <dt>Xác minh tọa độ &amp; logistics_ready</dt>
                  <dd>
                    <StatusBadge tone="warning">
                      Chưa xác minh (PENDING)
                    </StatusBadge>
                    <div className="cell-secondary">
                      isActive chỉ phản ánh trạng thái bản ghi danh mục, không
                      đồng nghĩa tọa độ cổng hoặc quyền xe container đã được
                      TV2 xác minh.
                    </div>
                  </dd>
                </div>
              </dl>
            </div>

            <ProvenanceBlock
              dataLabel={detailItem.dataLabel}
              sourceName={detailItem.sourceName}
              sourceUrl={detailItem.sourceUrl}
              sourceRetrievedAt={detailItem.sourceRetrievedAt}
              createdAt={detailItem.createdAt}
              updatedAt={detailItem.updatedAt}
            />
            {detailItem.tv2Provenance && (
              <Tv2CoordinateProvenanceBlock provenance={detailItem.tv2Provenance} />
            )}
          </div>
        )}
      </ModalDialog>

      {formOpen && (
        <LocationFormModal
          key={editingItem?.id ?? 'new'}
          open={formOpen}
          editing={editingItem}
          onClose={() => {
            setFormOpen(false)
            setEditingItem(null)
          }}
          onSaved={handleSaved}
        />
      )}

      <ConfirmDeleteDialog
        open={deleteTarget !== null}
        entityLabel="địa điểm"
        itemLabel={
          deleteTarget ? `${deleteTarget.code} (${deleteTarget.name})` : ''
        }
        warningNote="Địa điểm đang dùng trong tuyến hoặc lô hàng thì không xóa được."
        errorMessage={deleteError}
        deleting={deleting}
        onCancel={() => {
          setDeleteTarget(null)
          setDeleteError(null)
        }}
        onConfirm={handleConfirmDelete}
      />
    </div>
  )
}
