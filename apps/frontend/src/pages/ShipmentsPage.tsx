import { useCallback, useEffect, useState } from 'react'
import {
  formatApiError,
  isAbortError,
  type PaginationMeta,
} from '../api/client'
import { useDataMode } from '../context/useDataMode'
import { useRecordDetail } from '../hooks/useRecordDetail'
import {
  ArrowRightIcon,
  EditIcon,
  EyeIcon,
  PlusIcon,
  RefreshIcon,
  TrashIcon,
} from '../components/icons/AppIcons'
import { ProvenanceBlock } from '../components/catalog/ProvenanceBlock'
import { ExcelImportModal } from '../components/shipments/ExcelImportModal'
import { ShipmentFormModal } from '../components/shipments/ShipmentFormModal'
import { ConfirmDeleteDialog } from '../components/ui/ConfirmDeleteDialog'
import {
  FeedbackBanner,
  type FeedbackMessage,
} from '../components/ui/FeedbackBanner'
import { KpiCard } from '../components/ui/KpiCard'
import { ModalDialog } from '../components/ui/ModalDialog'
import { PageHeader } from '../components/ui/PageHeader'
import { PaginationBar } from '../components/ui/PaginationBar'
import { SectionCard } from '../components/ui/SectionCard'
import { StateNotice } from '../components/ui/StateNotice'
import { StatusBadge } from '../components/ui/StatusBadge'
import {
  DATA_LABEL_META,
  DATA_LABELS,
  NODE_TYPE_LABELS,
  type DataLabel,
  type LocationRecord,
} from '../types/catalog'
import { formatShortEntityId } from '../utils/formatters'
import type {
  ExcelImportSuccessResponse,
  ShipmentRecord,
} from '../types/shipments'
import { useCatalogWriteAccess } from '../context/useCatalogWriteAccess'
import { ReadOnlyWriteNotice } from '../components/ui/ReadOnlyWriteNotice'
import { formatDateTimeVn } from '../utils/formatters'

const DEFAULT_META: PaginationMeta = {
  page: 1,
  limit: 20,
  total: 0,
  totalPages: 0,
}

export function ShipmentsPage() {
  const { dataMode, mockVersion } = useDataMode()
  return <ShipmentsWorkspace key={`${dataMode}-${mockVersion}`} />
}

function ShipmentsWorkspace() {
  const { dataService, dataMode, mockSimulation } = useDataMode()
  const writeAccess = useCatalogWriteAccess()
  const [page, setPage] = useState(1)
  const [limit, setLimit] = useState(20)
  const [searchInput, setSearchInput] = useState('')
  const [appliedSearch, setAppliedSearch] = useState('')
  const [originNodeId, setOriginNodeId] = useState('')
  const [destinationNodeId, setDestinationNodeId] = useState('')
  const [dataLabel, setDataLabel] = useState<DataLabel | ''>('')
  const [reloadToken, setReloadToken] = useState(0)

  const [locations, setLocations] = useState<LocationRecord[]>([])
  const [locationsError, setLocationsError] = useState<string | null>(null)

  const queryKey = JSON.stringify({
    dataMode,
    mockSimulation: dataMode === 'mock' ? mockSimulation : undefined,
    page,
    limit,
    q: appliedSearch,
    originNodeId,
    destinationNodeId,
    dataLabel,
    reloadToken,
  })
  const [settled, setSettled] = useState<{
    queryKey: string
    items: ShipmentRecord[]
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

  const [feedback, setFeedback] = useState<FeedbackMessage | null>(null)
  const [formOpen, setFormOpen] = useState(false)
  const [editingItem, setEditingItem] = useState<ShipmentRecord | null>(null)
  const [importOpen, setImportOpen] = useState(false)

  const detail = useRecordDetail(dataService.getShipment)

  const [deleteTarget, setDeleteTarget] = useState<ShipmentRecord | null>(null)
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
  }, [dataService, reloadToken, mockSimulation])

  useEffect(() => {
    const controller = new AbortController()

    dataService
      .listShipments(
        {
          page,
          limit,
          q: appliedSearch || undefined,
          originNodeId: originNodeId || undefined,
          destinationNodeId: destinationNodeId || undefined,
          dataLabel: dataLabel || undefined,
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
    originNodeId,
    destinationNodeId,
    dataLabel,
  ])

  const triggerReload = useCallback(() => {
    setReloadToken((n) => n + 1)
  }, [])

  const resetFilters = () => {
    setSearchInput('')
    setAppliedSearch('')
    setOriginNodeId('')
    setDestinationNodeId('')
    setDataLabel('')
    setPage(1)
  }

  const handleSaved = (record: ShipmentRecord, mode: 'create' | 'edit') => {
    setFormOpen(false)
    setEditingItem(null)
    const label = record.referenceCode ?? formatShortEntityId(record.id)
    setFeedback({
      kind: 'success',
      text:
        mode === 'create'
          ? `Đã tạo lô hàng ${label} (${record.containerCount} cont / ${record.teuTotal} TEU).`
          : `Đã cập nhật lô hàng ${label} (${record.containerCount} cont / ${record.teuTotal} TEU).`,
    })
    if (detail.id === record.id) detail.open(record.id)
    triggerReload()
  }

  const handleImported = (result: ExcelImportSuccessResponse) => {
    setImportOpen(false)
    setFeedback({
      kind: 'success',
      text: dataMode === 'mock'
        ? `Đã mô phỏng nhập bảng tính (${result.totalRows} dòng mẫu).`
        : `Đã nhập bảng tính (${result.totalRows} dòng: ${result.rowCounts.Shipments} lô hàng, ${result.rowCounts.Locations} địa điểm, ${result.rowCounts.Routes} tuyến, ${result.rowCounts.Tariffs} biểu phí).`,
    })
    triggerReload()
  }

  const handleConfirmDelete = async () => {
    if (!deleteTarget || deleting) return
    setDeleting(true)
    setDeleteError(null)
    try {
      await dataService.deleteShipment(deleteTarget.id)
      const label = deleteTarget.referenceCode ?? formatShortEntityId(deleteTarget.id)
      setDeleteTarget(null)
      if (detail.id === deleteTarget.id) detail.close()
      setFeedback({
        kind: 'success',
        text: `Đã xóa lô hàng ${label}.`,
      })
      if (items.length === 1 && page > 1) {
        setPage((p) => p - 1)
      } else {
        triggerReload()
      }
    } catch (error: unknown) {
      setDeleteError(formatApiError(error).message)
    } finally {
      setDeleting(false)
    }
  }

  const hasFilters = Boolean(
    appliedSearch || originNodeId || destinationNodeId || dataLabel,
  )

  const pageContainerTotal = items.reduce(
    (sum, item) => sum + item.containerCount,
    0,
  )
  const pageTeuTotal = items.reduce((sum, item) => sum + item.teuTotal, 0)

  const { loading: detailLoading, record: detailRecord, error: detailError } = detail

  return (
    <div className="page-stack">
      <PageHeader
        title="Quản lý lô hàng"
        subtitle="Nhập và quản lý lô hàng container 20/40 ft theo từng KCN Bắc Ninh, quy đổi TEU và import từ Excel."
        stageLabel={
          dataMode === 'mock' ? 'Dữ liệu mô phỏng' : 'Đang kết nối dữ liệu'
        }
        stageTone={dataMode === 'mock' ? 'warning' : 'success'}
        actions={
          <div className="action-row">
            <button
              type="button"
              className="btn btn--secondary"
              onClick={() => setImportOpen(true)}
            >
              Import Excel (.xlsx)
            </button>
            <button
              disabled={!writeAccess.canWrite}
              title={writeAccess.reason ?? undefined}
              type="button"
              className="btn btn--primary"
              onClick={() => {
                setEditingItem(null)
                setFormOpen(true)
              }}
            >
              <PlusIcon size={15} />
              <span>Thêm lô hàng</span>
            </button>
          </div>
        }
      />

      <ReadOnlyWriteNotice scope="Lô hàng" />

      <FeedbackBanner
        feedback={feedback}
        onDismiss={() => setFeedback(null)}
      />

      <div className="kpi-grid">
        <KpiCard
          label="Tổng số lô theo bộ lọc"
          value={loading || loadError ? '—' : meta.total}
          unit="lô"
          accent="navy"
          hint={dataMode === 'mock' ? 'Dữ liệu mô phỏng (synthetic)' : 'Danh sách đã lưu'}
        />
        <KpiCard
          label="Lô trên trang hiện tại"
          value={loading || loadError ? '—' : items.length}
          unit="lô"
          accent="teal"
          hint={`Trang ${meta.page} / ${Math.max(1, meta.totalPages)}`}
        />
        <KpiCard
          label="Số container trên trang"
          value={loading || loadError ? '—' : pageContainerTotal}
          unit="container"
          accent="cyan"
          hint="Tổng container theo trang đang xem"
        />
        <KpiCard
          label="Quy đổi TEU trên trang"
          value={loading || loadError ? '—' : pageTeuTotal}
          unit="TEU"
          accent="amber"
          hint="20 ft = 1 TEU · 40 ft = 2 TEU"
        />
      </div>

      <SectionCard
        title="Danh sách lô hàng"
        description={dataMode === 'mock' ? 'Dữ liệu mô phỏng · synthetic · thời gian UTC+7.' : 'Danh sách đã lưu; thời gian hiển thị UTC+7.'}
        headerRight={
          dataMode === 'mock' ? (
            <StatusBadge tone="warning" dot>
              Dữ liệu mô phỏng · synthetic
            </StatusBadge>
          ) : (
            <StatusBadge tone="info">Dữ liệu từ Backend</StatusBadge>
          )
        }
      >
        <div className="catalog-toolbar">
          <div className="catalog-filters">
            <input
              type="search"
              className="field-input"
              maxLength={100}
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Tìm mã tham chiếu hoặc mã/tên điểm đi, đến…"
              aria-label="Tìm lô hàng"
            />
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
            <select
              className="field-select"
              value={dataLabel}
              onChange={(e) => {
                setDataLabel(e.target.value as DataLabel | '')
                setPage(1)
              }}
              aria-label="Lọc nhãn dữ liệu"
            >
              <option value="">Tất cả nhãn dữ liệu</option>
              {DATA_LABELS.map((l) => (
                <option key={l} value={l}>
                  {l}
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
          </div>
        </div>

        <div className="catalog-tab">
          {loading && (
            <StateNotice
              kind="loading"
              title="Đang tải danh sách lô hàng…"
              description={
                dataMode === 'mock'
                  ? 'Đang tải danh sách mô phỏng (synthetic).'
                  : 'Đang tải danh sách đã lưu.'
              }
            />
          )}

          {!loading && loadError && (
            <StateNotice
              kind="error"
              title={loadError.title}
              description={
                loadError.isOffline
                  ? `${loadError.message} Bạn vẫn có thể kiểm tra cấu trúc form/import hoặc bấm Thử lại khi Backend sẵn sàng.`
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
                  ? 'Không tìm thấy lô hàng khớp bộ lọc'
                  : 'Chưa có lô hàng nào trong cơ sở dữ liệu'
              }
              description={
                hasFilters
                  ? 'Thử điều chỉnh từ khóa, điểm đi/đến hoặc nhãn dữ liệu.'
                  : writeAccess.canWrite
                    ? 'Nhấn "Thêm lô hàng" hoặc dùng "Import Excel (.xlsx)"; bước kiểm tra trước không ghi dữ liệu.'
                    : 'Máy chủ đang ở chế độ chỉ đọc nên chưa thể thêm lô hàng.'
              }
              actionLabel={hasFilters ? 'Xóa bộ lọc' : writeAccess.canWrite ? 'Thêm lô hàng' : undefined}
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
                      <th scope="col">Mã tham chiếu</th>
                      <th scope="col">Điểm đi → Điểm đến</th>
                      <th scope="col">20 ft / 40 ft</th>
                      <th scope="col">Tổng TEU</th>
                      <th scope="col">Sẵn sàng (UTC+7)</th>
                      <th scope="col">Cut-off (UTC+7)</th>
                      <th scope="col">Nhãn dữ liệu</th>
                      <th scope="col" className="col-actions">
                        Thao tác
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {items.map((shipment) => {
                      const labelMeta = DATA_LABEL_META[shipment.dataLabel]
                      return (
                        <tr key={shipment.id}>
                          <td>
                            {shipment.referenceCode ? (
                              <code className="code-pill">
                                {shipment.referenceCode}
                              </code>
                            ) : (
                              <span className="text-muted">Chưa đặt mã</span>
                            )}
                          </td>
                          <td>
                            <div className="route-pair">
                              <span className="route-pair__location">
                                <strong>{shipment.originNode.code}</strong>{' '}
                                <span>{shipment.originNode.name}</span>
                              </span>
                              <ArrowRightIcon
                                size={14}
                                className="route-pair__arrow"
                              />
                              <span className="route-pair__location">
                                <strong>{shipment.destinationNode.code}</strong>{' '}
                                <span>{shipment.destinationNode.name}</span>
                              </span>
                            </div>
                          </td>
                          <td className="cell-num">
                            <div>
                              {shipment.containers20ft} /{' '}
                              {shipment.containers40ft}
                            </div>
                            <div className="cell-secondary">
                              Tổng: {shipment.containerCount} cont
                            </div>
                          </td>
                          <td className="cell-num">
                            <strong>{shipment.teuTotal} TEU</strong>
                          </td>
                          <td className="cell-num">
                            {formatDateTimeVn(shipment.readyAt)}
                          </td>
                          <td className="cell-num">
                            {formatDateTimeVn(shipment.cutoffAt)}
                          </td>
                          <td>
                            <StatusBadge tone={labelMeta.tone}>
                              {shipment.dataLabel}
                            </StatusBadge>
                          </td>
                          <td className="col-actions">
                            <div className="row-actions">
                              <button
                                type="button"
                                className="icon-btn"
                                title="Xem chi tiết"
                                aria-label={`Xem chi tiết ${shipment.referenceCode ?? shipment.id}`}
                                onClick={() => detail.open(shipment.id)}
                              >
                                <EyeIcon size={16} />
                              </button>
                              <button
                                type="button"
                                className="icon-btn"
                                disabled={!writeAccess.canWrite}
                                title={writeAccess.reason ?? 'Chỉnh sửa'}
                                aria-label={`Chỉnh sửa ${shipment.referenceCode ?? shipment.id}`}
                                onClick={() => {
                                  setEditingItem(shipment)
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
                                aria-label={`Xóa ${shipment.referenceCode ?? shipment.id}`}
                                onClick={() => {
                                  setDeleteError(null)
                                  setDeleteTarget(shipment)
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
        </div>
      </SectionCard>

      <ModalDialog
        open={detail.id !== null}
        variant="drawer"
        title={
          detailRecord
            ? `Lô hàng ${detailRecord.referenceCode ?? formatShortEntityId(detailRecord.id)}`
            : 'Chi tiết lô hàng'
        }
        subtitle={
          dataMode === 'mock'
            ? 'Dữ liệu mô phỏng · synthetic'
            : 'Chi tiết lô hàng đã lưu'
        }
        onClose={detail.close}
        footer={
          detailRecord && (
            <div className="dialog-actions">
              <button
                disabled={!writeAccess.canWrite}
                title={writeAccess.reason ?? undefined}
                type="button"
                className="btn btn--secondary"
                onClick={() => {
                  const target = detailRecord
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
        {detailLoading && (
          <StateNotice
            kind="loading"
            title="Đang tải chi tiết lô hàng…"
            description={
              dataMode === 'mock'
                ? 'Đang tải chi tiết mô phỏng.'
                : 'Đang tải chi tiết lô hàng đã lưu.'
            }
          />
        )}

        {!detailLoading && detailError && (
          <StateNotice
            kind="error"
            title="Không tải được chi tiết lô hàng"
            description={detailError.message}
            actionLabel="Thử lại"
            onAction={() => {
              if (detail.id) detail.open(detail.id)
            }}
          />
        )}

        {!detailLoading && !detailError && detailRecord && (
          <div className="detail-stack">
            <div className="detail-section">
              <h3 className="detail-section__title">Thông tin lô hàng</h3>
              <dl className="detail-list">
                <div className="detail-row">
                  <dt>ID (UUID)</dt>
                  <dd className="cell-mono">{detailRecord.id}</dd>
                </div>
                <div className="detail-row">
                  <dt>Mã tham chiếu</dt>
                  <dd>{detailRecord.referenceCode ?? 'Chưa đặt mã'}</dd>
                </div>
                <div className="detail-row">
                  <dt>Điểm xuất phát</dt>
                  <dd>
                    {detailRecord.originNode.code} —{' '}
                    {detailRecord.originNode.name} (
                    {NODE_TYPE_LABELS[detailRecord.originNode.nodeType]})
                  </dd>
                </div>
                <div className="detail-row">
                  <dt>Cảng / Điểm đến</dt>
                  <dd>
                    {detailRecord.destinationNode.code} —{' '}
                    {detailRecord.destinationNode.name} (
                    {NODE_TYPE_LABELS[detailRecord.destinationNode.nodeType]})
                  </dd>
                </div>
                <div className="detail-row">
                  <dt>Container 20 ft / 40 ft</dt>
                  <dd className="cell-num">
                    {detailRecord.containers20ft} × 20 ft ·{' '}
                    {detailRecord.containers40ft} × 40 ft
                  </dd>
                </div>
                <div className="detail-row">
                  <dt>
                    Tổng số container (
                    {dataMode === 'mock' ? 'Mock' : 'API'})
                  </dt>
                  <dd className="cell-num">{detailRecord.containerCount}</dd>
                </div>
                <div className="detail-row">
                  <dt>Tổng TEU ({dataMode === 'mock' ? 'Mock' : 'API'})</dt>
                  <dd className="cell-num">{detailRecord.teuTotal} TEU</dd>
                </div>
                <div className="detail-row">
                  <dt>Sẵn sàng lúc (UTC+7)</dt>
                  <dd className="cell-num">
                    {formatDateTimeVn(detailRecord.readyAt)}
                  </dd>
                </div>
                <div className="detail-row">
                  <dt>Cut-off lúc (UTC+7)</dt>
                  <dd className="cell-num">
                    {formatDateTimeVn(detailRecord.cutoffAt)}
                  </dd>
                </div>
              </dl>
            </div>

            <ProvenanceBlock
              dataLabel={detailRecord.dataLabel}
              sourceName={detailRecord.sourceName}
              sourceUrl={detailRecord.sourceUrl}
              sourceRetrievedAt={detailRecord.sourceRetrievedAt}
              createdAt={detailRecord.createdAt}
              updatedAt={detailRecord.updatedAt}
            />
          </div>
        )}
      </ModalDialog>

      {formOpen && (
        <ShipmentFormModal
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

      {importOpen && (
        <ExcelImportModal
          open={importOpen}
          onClose={() => setImportOpen(false)}
          onImported={handleImported}
        />
      )}

      <ConfirmDeleteDialog
        open={deleteTarget !== null}
        entityLabel="lô hàng"
        itemLabel={
          deleteTarget
            ? (deleteTarget.referenceCode ?? formatShortEntityId(deleteTarget.id))
            : ''
        }
        warningNote="Nếu lô hàng đã được tham chiếu trong Kế hoạch phân bổ hoặc Phiếu EIR, Backend sẽ từ chối xóa (HTTP 409 Conflict)."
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
