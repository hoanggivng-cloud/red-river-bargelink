import { useCallback, useEffect, useState } from 'react'
import {
  formatApiError,
  isAbortError,
  type PaginationMeta,
} from '../../api/client'
import { useDataMode } from '../../context/useDataMode'
import { useRecordDetail } from '../../hooks/useRecordDetail'
import {
  DATA_LABEL_META,
  DATA_LABELS,
  TRANSPORT_MODE_LABELS,
  TRANSPORT_MODES,
  type DataLabel,
  type LocationRecord,
  type RouteRecord,
  type TransportMode,
} from '../../types/catalog'
import { formatNullableMetric } from '../../utils/formatters'
import {
  ArrowRightIcon,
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
import { StateNotice } from '../ui/StateNotice'
import { StatusBadge } from '../ui/StatusBadge'
import { ProvenanceBlock } from './ProvenanceBlock'
import { useCatalogWriteAccess } from '../../context/useCatalogWriteAccess'
import { RouteFormModal } from './RouteFormModal'

type RoutesTabProps = {
  locationVersion: number
  onFeedback: (feedback: FeedbackMessage) => void
  onCatalogMutated?: () => void
}

const DEFAULT_META: PaginationMeta = {
  page: 1,
  limit: 20,
  total: 0,
  totalPages: 0,
}

export function RoutesTab({
  locationVersion,
  onFeedback,
  onCatalogMutated,
}: RoutesTabProps) {
  const { dataService, dataMode, mockSimulation } = useDataMode()
  const writeAccess = useCatalogWriteAccess()
  const [page, setPage] = useState(1)
  const [limit, setLimit] = useState(20)
  const [searchInput, setSearchInput] = useState('')
  const [appliedSearch, setAppliedSearch] = useState('')
  const [mode, setMode] = useState<TransportMode | ''>('')
  const [dataLabel, setDataLabel] = useState<DataLabel | ''>('')
  const [originNodeId, setOriginNodeId] = useState('')
  const [destinationNodeId, setDestinationNodeId] = useState('')
  const [reloadToken, setReloadToken] = useState(0)

  const [locations, setLocations] = useState<LocationRecord[]>([])
  const [locationsError, setLocationsError] = useState<string | null>(null)

  const queryKey = JSON.stringify({
    dataMode,
    mockSimulation: dataMode === 'mock' ? mockSimulation : undefined,
    page,
    limit,
    q: appliedSearch,
    mode,
    dataLabel,
    originNodeId,
    destinationNodeId,
    reloadToken,
  })
  const [settled, setSettled] = useState<{
    queryKey: string
    items: RouteRecord[]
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

  const detail = useRecordDetail(dataService.getRoute)
  const detailItem = detail.record
  const [formOpen, setFormOpen] = useState(false)
  const [editingItem, setEditingItem] = useState<RouteRecord | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<RouteRecord | null>(null)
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
      .listAllLocations(controller.signal)
      .then((list) => {
        if (!controller.signal.aborted) {
          setLocations(list)
          setLocationsError(null)
        }
      })
      .catch((error: unknown) => {
        if (isAbortError(error) || controller.signal.aborted) return
        setLocationsError(formatApiError(error).message)
      })
    return () => controller.abort()
  }, [dataService, locationVersion, reloadToken])

  useEffect(() => {
    const controller = new AbortController()

    dataService
      .listRoutes(
        {
          page,
          limit,
          q: appliedSearch || undefined,
          mode: mode || undefined,
          dataLabel: dataLabel || undefined,
          originNodeId: originNodeId || undefined,
          destinationNodeId: destinationNodeId || undefined,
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
  }, [
    dataService,
    queryKey,
    page,
    limit,
    appliedSearch,
    mode,
    dataLabel,
    originNodeId,
    destinationNodeId,
  ])

  const triggerReload = useCallback(() => {
    setReloadToken((n) => n + 1)
  }, [])

  const resetFilters = () => {
    setSearchInput('')
    setAppliedSearch('')
    setMode('')
    setDataLabel('')
    setOriginNodeId('')
    setDestinationNodeId('')
    setPage(1)
  }

  const handleSaved = (record: RouteRecord, action: 'create' | 'edit') => {
    setFormOpen(false)
    setEditingItem(null)
    onFeedback({
      kind: 'success',
      text:
        action === 'create'
          ? `Đã tạo tuyến ${record.code}.`
          : `Đã cập nhật tuyến ${record.code}.`,
    })
    triggerReload()
    onCatalogMutated?.()
  }

  const handleConfirmDelete = async () => {
    if (!deleteTarget || deleting) return
    setDeleting(true)
    setDeleteError(null)
    try {
      await dataService.deleteRoute(deleteTarget.id)
      const deletedCode = deleteTarget.code
      setDeleteTarget(null)
      if (detail.id === deleteTarget.id) detail.close()
      onFeedback({
        kind: 'success',
        text: `Đã xóa tuyến ${deletedCode}.`,
      })
      if (items.length === 1 && page > 1) {
        setPage((p) => p - 1)
      } else {
        triggerReload()
      }
      onCatalogMutated?.()
    } catch (error: unknown) {
      setDeleteError(formatApiError(error).message)
    } finally {
      setDeleting(false)
    }
  }

  const hasFilters = Boolean(
    appliedSearch || mode || dataLabel || originNodeId || destinationNodeId,
  )

  return (
    <div className="catalog-tab">
      <div className="catalog-toolbar">
        <div className="catalog-filters catalog-filters--routes">
          <input
            type="search"
            className="field-input"
            maxLength={100}
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Tìm mã tuyến hoặc tên/mã điểm đi, đến…"
            aria-label="Tìm tuyến vận tải"
          />
          <select
            className="field-select"
            value={mode}
            onChange={(e) => {
              setMode(e.target.value as TransportMode | '')
              setPage(1)
            }}
            aria-label="Lọc phương thức vận tải"
          >
            <option value="">Tất cả phương thức</option>
            {TRANSPORT_MODES.map((m) => (
              <option key={m} value={m}>
                {TRANSPORT_MODE_LABELS[m]}
              </option>
            ))}
          </select>
          <select
            className="field-select"
            value={dataLabel}
            onChange={(e) => {
              setDataLabel(e.target.value as DataLabel | '')
              setPage(1)
            }}
            aria-label="Lọc nhãn dữ liệu"
          >
            <option value="">Tất cả nhãn</option>
            {DATA_LABELS.map((l) => (
              <option key={l} value={l}>
                {l}
              </option>
            ))}
          </select>
          <select
            className="field-select"
            value={originNodeId}
            onChange={(e) => {
              setOriginNodeId(e.target.value)
              setPage(1)
            }}
            aria-label="Lọc điểm đi"
          >
            <option value="">Tất cả điểm đi</option>
            {locations.map((loc) => (
              <option key={loc.id} value={loc.id}>
                {loc.code} — {loc.name}
              </option>
            ))}
          </select>
          <select
            className="field-select"
            value={destinationNodeId}
            onChange={(e) => {
              setDestinationNodeId(e.target.value)
              setPage(1)
            }}
            aria-label="Lọc điểm đến"
          >
            <option value="">Tất cả điểm đến</option>
            {locations.map((loc) => (
              <option key={loc.id} value={loc.id}>
                {loc.code} — {loc.name}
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
            <span>Thêm tuyến</span>
          </button>
        </div>
      </div>

      {loading && (
        <StateNotice
          kind="loading"
          title="Đang tải danh sách tuyến vận tải…"
          description={
            dataMode === 'mock'
              ? 'Đang tải tuyến mô phỏng (synthetic).'
              : 'Đang tải tuyến vận tải đã lưu.'
          }
        />
      )}

      {!loading && loadError && (
        <StateNotice
          kind="error"
          title={loadError.title}
          description={
            loadError.isOffline
              ? `${loadError.message} Bạn vẫn có thể chuyển tab hoặc bấm Thử lại khi Backend sẵn sàng.`
              : loadError.message
          }
          actionLabel="Thử lại"
          onAction={triggerReload}
          meta={
            loadError.details.length > 0 ? (
              <span>{loadError.details.join(' · ')}</span>
            ) : undefined
          }
        />
      )}

      {!loading && !loadError && items.length === 0 && (
        <StateNotice
          kind="empty"
          title={
            hasFilters
              ? 'Không tìm thấy tuyến vận tải khớp bộ lọc'
              : 'Chưa có tuyến vận tải nào'
          }
          description={
            hasFilters
              ? 'Thử điều chỉnh từ khóa hoặc bộ lọc điểm đi/đến.'
              : writeAccess.canWrite
                ? 'Thêm tuyến đường bộ hoặc đường thủy dựa trên các địa điểm đã khai báo.'
                : 'Chưa có tuyến vận hành được duyệt. Các tuyến nghiên cứu (PENDING) nằm ở tab 4. Nghiên cứu TV2 và không được dùng cho kế hoạch vận hành.'
          }
          actionLabel={hasFilters ? 'Xóa bộ lọc' : writeAccess.canWrite ? 'Thêm tuyến' : undefined}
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
                  <th scope="col">Mã tuyến</th>
                  <th scope="col">Hành trình (Điểm đi → Điểm đến)</th>
                  <th scope="col">Phương thức</th>
                  <th scope="col">Khoảng cách</th>
                  <th scope="col">Thời gian</th>
                  <th scope="col">Nhãn &amp; Nguồn</th>
                  <th scope="col" className="col-actions">
                    Thao tác
                  </th>
                </tr>
              </thead>
              <tbody>
                {items.map((route) => {
                  const labelMeta = DATA_LABEL_META[route.dataLabel]
                  return (
                    <tr key={route.id}>
                      <td>
                        <code className="code-pill">{route.code}</code>
                      </td>
                      <td>
                        <div className="route-pair">
                          <span>
                            <strong>{route.originNode.code}</strong>{' '}
                            {route.originNode.name}
                          </span>
                          <ArrowRightIcon size={14} className="route-pair__arrow" />
                          <span>
                            <strong>{route.destinationNode.code}</strong>{' '}
                            {route.destinationNode.name}
                          </span>
                        </div>
                      </td>
                      <td>
                        <StatusBadge
                          tone={route.mode === 'waterway' ? 'info' : 'navy'}
                        >
                          {TRANSPORT_MODE_LABELS[route.mode]}
                        </StatusBadge>
                      </td>
                      <td className="cell-num">
                        {route.distanceKm === null ? (
                          <span className="text-muted">Chưa có dữ liệu</span>
                        ) : (
                          formatNullableMetric(route.distanceKm, 'km')
                        )}
                      </td>
                      <td className="cell-num">
                        {route.durationHours === null ? (
                          <span className="text-muted">Chưa có dữ liệu</span>
                        ) : (
                          formatNullableMetric(route.durationHours, 'giờ')
                        )}
                      </td>
                      <td>
                        <StatusBadge tone={labelMeta.tone}>
                          {route.dataLabel}
                        </StatusBadge>
                        <div className="cell-secondary">{route.sourceName}</div>
                      </td>
                      <td className="col-actions">
                        <div className="row-actions">
                          <button
                            type="button"
                            className="icon-btn"
                            title="Xem chi tiết"
                            aria-label={`Xem chi tiết ${route.code}`}
                            onClick={() => detail.open(route.id)}
                          >
                            <EyeIcon size={16} />
                          </button>
                          <button
                            type="button"
                            className="icon-btn"
                            disabled={!writeAccess.canWrite}
                            title={writeAccess.reason ?? 'Chỉnh sửa'}
                            aria-label={`Chỉnh sửa ${route.code}`}
                            onClick={() => {
                              setEditingItem(route)
                              setFormOpen(true)
                            }}
                          >
                            <EditIcon size={16} />
                          </button>
                          <button
                            type="button"
                            className="icon-btn icon-btn--danger"
                            disabled={!writeAccess.canWrite}
                            title={writeAccess.reason ?? 'Xóa'}
                            aria-label={`Xóa ${route.code}`}
                            onClick={() => {
                              setDeleteError(null)
                              setDeleteTarget(route)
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
        title={detailItem ? `Tuyến ${detailItem.code}` : 'Chi tiết tuyến'}
        subtitle="Chi tiết tuyến vận tải đã lưu"
        onClose={detail.close}
        footer={
          detailItem && (
            <div className="dialog-actions">
              <button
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
            description="Chi tiết tuyến sẽ hiển thị khi có phản hồi."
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
              <h3 className="detail-section__title">Thông tin tuyến</h3>
              <dl className="detail-list">
                <div className="detail-row">
                  <dt>ID (UUID)</dt>
                  <dd className="cell-mono">{detailItem.id}</dd>
                </div>
                <div className="detail-row">
                  <dt>Mã tuyến</dt>
                  <dd>{detailItem.code}</dd>
                </div>
                <div className="detail-row">
                  <dt>Điểm xuất phát</dt>
                  <dd>
                    {detailItem.originNode.code} — {detailItem.originNode.name}
                  </dd>
                </div>
                <div className="detail-row">
                  <dt>Điểm đến</dt>
                  <dd>
                    {detailItem.destinationNode.code} —{' '}
                    {detailItem.destinationNode.name}
                  </dd>
                </div>
                <div className="detail-row">
                  <dt>Phương thức</dt>
                  <dd>{TRANSPORT_MODE_LABELS[detailItem.mode]}</dd>
                </div>
                <div className="detail-row">
                  <dt>Khoảng cách</dt>
                  <dd>{formatNullableMetric(detailItem.distanceKm, 'km')}</dd>
                </div>
                <div className="detail-row">
                  <dt>Thời gian</dt>
                  <dd>
                    {formatNullableMetric(detailItem.durationHours, 'giờ')}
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
          </div>
        )}
      </ModalDialog>

      {formOpen && (
        <RouteFormModal
          key={editingItem?.id ?? 'new'}
          open={formOpen}
          editing={editingItem}
          locations={locations}
          locationsError={locationsError}
          onClose={() => {
            setFormOpen(false)
            setEditingItem(null)
          }}
          onSaved={handleSaved}
        />
      )}

      <ConfirmDeleteDialog
        open={deleteTarget !== null}
        entityLabel="tuyến vận tải"
        itemLabel={deleteTarget ? deleteTarget.code : ''}
        warningNote="Nếu tuyến đang gắn với Biểu phí hoặc Chuyến sà lan, Backend sẽ từ chối xóa (HTTP 409 Conflict)."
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
