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
  FEE_BASES,
  FEE_BASIS_LABELS,
  FEE_KIND_LABELS,
  FEE_KINDS,
  TRANSPORT_MODE_LABELS,
  TRANSPORT_MODES,
  type DataLabel,
  type FeeBasis,
  type FeeKind,
  type RouteRecord,
  type TariffRecord,
  type TransportMode,
} from '../../types/catalog'
import {
  datetimeLocalVnToIso,
  formatDateTimeVn,
  formatVndString,
} from '../../utils/formatters'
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
import { StateNotice } from '../ui/StateNotice'
import { StatusBadge } from '../ui/StatusBadge'
import { ProvenanceBlock } from './ProvenanceBlock'
import { useCatalogWriteAccess } from '../../context/useCatalogWriteAccess'
import { TariffFormModal } from './TariffFormModal'

type TariffsTabProps = {
  routeVersion: number
  onFeedback: (feedback: FeedbackMessage) => void
}

const DEFAULT_META: PaginationMeta = {
  page: 1,
  limit: 20,
  total: 0,
  totalPages: 0,
}

export function TariffsTab({ routeVersion, onFeedback }: TariffsTabProps) {
  const { dataService, dataMode, mockSimulation } = useDataMode()
  const writeAccess = useCatalogWriteAccess()
  const [page, setPage] = useState(1)
  const [limit, setLimit] = useState(20)
  const [searchInput, setSearchInput] = useState('')
  const [appliedSearch, setAppliedSearch] = useState('')
  const [mode, setMode] = useState<TransportMode | ''>('')
  const [feeKind, setFeeKind] = useState<FeeKind | ''>('')
  const [basis, setBasis] = useState<FeeBasis | ''>('')
  const [dataLabel, setDataLabel] = useState<DataLabel | ''>('')
  const [routeId, setRouteId] = useState('')
  const [validAtInput, setValidAtInput] = useState('')
  const [reloadToken, setReloadToken] = useState(0)

  const [routes, setRoutes] = useState<RouteRecord[]>([])
  const [routesError, setRoutesError] = useState<string | null>(null)

  const queryKey = JSON.stringify({
    dataMode,
    mockSimulation: dataMode === 'mock' ? mockSimulation : undefined,
    page,
    limit,
    q: appliedSearch,
    mode,
    feeKind,
    basis,
    dataLabel,
    routeId,
    validAtInput,
    reloadToken,
  })
  const [settled, setSettled] = useState<{
    queryKey: string
    items: TariffRecord[]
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

  const detail = useRecordDetail(dataService.getTariff)
  const detailItem = detail.record
  const [formOpen, setFormOpen] = useState(false)
  const [editingItem, setEditingItem] = useState<TariffRecord | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<TariffRecord | null>(null)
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
      .listAllRoutes(controller.signal)
      .then((list) => {
        if (!controller.signal.aborted) {
          setRoutes(list)
          setRoutesError(null)
        }
      })
      .catch((error: unknown) => {
        if (isAbortError(error) || controller.signal.aborted) return
        setRoutesError(formatApiError(error).message)
      })
    return () => controller.abort()
  }, [dataService, routeVersion, reloadToken])

  useEffect(() => {
    const controller = new AbortController()
    const validAtIso = validAtInput ? datetimeLocalVnToIso(validAtInput) : null

    dataService
      .listTariffs(
        {
          page,
          limit,
          q: appliedSearch || undefined,
          mode: mode || undefined,
          feeKind: feeKind || undefined,
          basis: basis || undefined,
          dataLabel: dataLabel || undefined,
          routeId: routeId || undefined,
          validAt: validAtIso ?? undefined,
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
    feeKind,
    basis,
    dataLabel,
    routeId,
    validAtInput,
  ])

  const triggerReload = useCallback(() => {
    setReloadToken((n) => n + 1)
  }, [])

  const resetFilters = () => {
    setSearchInput('')
    setAppliedSearch('')
    setMode('')
    setFeeKind('')
    setBasis('')
    setDataLabel('')
    setRouteId('')
    setValidAtInput('')
    setPage(1)
  }

  const handleSaved = (record: TariffRecord, action: 'create' | 'edit') => {
    setFormOpen(false)
    setEditingItem(null)
    onFeedback({
      kind: 'success',
      text:
        action === 'create'
          ? `Đã tạo biểu phí ${record.code} (${record.name}).`
          : `Đã cập nhật biểu phí ${record.code} (${record.name}).`,
    })
    triggerReload()
  }

  const handleConfirmDelete = async () => {
    if (!deleteTarget || deleting) return
    setDeleting(true)
    setDeleteError(null)
    try {
      await dataService.deleteTariff(deleteTarget.id)
      const deletedCode = deleteTarget.code
      setDeleteTarget(null)
      if (detail.id === deleteTarget.id) detail.close()
      onFeedback({
        kind: 'success',
        text: `Đã xóa biểu phí ${deletedCode}.`,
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
    appliedSearch ||
      mode ||
      feeKind ||
      basis ||
      dataLabel ||
      routeId ||
      validAtInput,
  )

  return (
    <div className="catalog-tab">
      <div className="catalog-toolbar">
        <div className="catalog-filters catalog-filters--tariffs">
          <input
            type="search"
            className="field-input"
            maxLength={100}
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Tìm theo mã hoặc tên biểu phí…"
            aria-label="Tìm biểu phí"
          />
          <select
            className="field-select"
            value={mode}
            onChange={(e) => {
              setMode(e.target.value as TransportMode | '')
              setPage(1)
            }}
            aria-label="Lọc phương thức"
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
            value={feeKind}
            onChange={(e) => {
              setFeeKind(e.target.value as FeeKind | '')
              setPage(1)
            }}
            aria-label="Lọc loại phí"
          >
            <option value="">Tất cả loại phí</option>
            {FEE_KINDS.map((k) => (
              <option key={k} value={k}>
                {FEE_KIND_LABELS[k]}
              </option>
            ))}
          </select>
          <select
            className="field-select"
            value={basis}
            onChange={(e) => {
              setBasis(e.target.value as FeeBasis | '')
              setPage(1)
            }}
            aria-label="Lọc cơ sở tính phí"
          >
            <option value="">Tất cả cơ sở tính</option>
            {FEE_BASES.map((b) => (
              <option key={b} value={b}>
                {FEE_BASIS_LABELS[b]}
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
            value={routeId}
            onChange={(e) => {
              setRouteId(e.target.value)
              setPage(1)
            }}
            aria-label="Lọc tuyến áp dụng"
          >
            <option value="">Tất cả tuyến</option>
            {routes.map((r) => (
              <option key={r.id} value={r.id}>
                {r.code}
              </option>
            ))}
          </select>
          <input
            type="datetime-local"
            className="field-input"
            value={validAtInput}
            onChange={(e) => {
              setValidAtInput(e.target.value)
              setPage(1)
            }}
            aria-label="Hiệu lực tại thời điểm (UTC+7)"
            title="Lọc biểu phí có hiệu lực tại thời điểm chọn (UTC+7)"
          />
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
            <span>Thêm biểu phí</span>
          </button>
        </div>
      </div>

      {loading && (
        <StateNotice
          kind="loading"
          title="Đang tải danh sách biểu phí…"
          description={
            dataMode === 'mock'
              ? 'Đang tải biểu phí mô phỏng (synthetic).'
              : 'Đang tải biểu phí đã lưu.'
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
              ? 'Không tìm thấy biểu phí khớp bộ lọc'
              : 'Chưa có biểu phí nào'
          }
          description={
            hasFilters
              ? 'Thử điều chỉnh từ khóa, loại phí, cơ sở tính hoặc thời điểm hiệu lực.'
              : writeAccess.canWrite
                ? 'Khai báo mức phí, đơn vị tính, thời hạn hiệu lực và nguồn chứng từ.'
                : 'Chưa có biểu phí vận hành được duyệt. Biểu phí nghiên cứu TV2 vẫn chờ xác minh nguồn và không được dùng cho tính toán vận hành.'
          }
          actionLabel={hasFilters ? 'Xóa bộ lọc' : writeAccess.canWrite ? 'Thêm biểu phí' : undefined}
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
                  <th scope="col">Mã &amp; Tên biểu phí</th>
                  <th scope="col">Loại &amp; Phương thức</th>
                  <th scope="col">Số tiền &amp; Đơn vị</th>
                  <th scope="col">Tuyến áp dụng</th>
                  <th scope="col">Hiệu lực (UTC+7)</th>
                  <th scope="col">Nhãn &amp; Nguồn</th>
                  <th scope="col" className="col-actions">
                    Thao tác
                  </th>
                </tr>
              </thead>
              <tbody>
                {items.map((tariff) => {
                  const labelMeta = DATA_LABEL_META[tariff.dataLabel]
                  return (
                    <tr key={tariff.id}>
                      <td>
                        <code className="code-pill">{tariff.code}</code>
                        <div className="cell-primary">{tariff.name}</div>
                      </td>
                      <td>
                        <div>{FEE_KIND_LABELS[tariff.feeKind]}</div>
                        <div className="cell-secondary">
                          {TRANSPORT_MODE_LABELS[tariff.mode]}
                        </div>
                      </td>
                      <td>
                        <div className="cell-num cell-amount">
                          {formatVndString(tariff.amountVnd)}
                        </div>
                        <StatusBadge tone="navy">
                          {FEE_BASIS_LABELS[tariff.basis]}
                        </StatusBadge>
                      </td>
                      <td>
                        {tariff.route ? (
                          <code className="code-pill">{tariff.route.code}</code>
                        ) : (
                          <span className="text-muted">Áp dụng chung</span>
                        )}
                      </td>
                      <td className="cell-num">
                        <div>Từ: {formatDateTimeVn(tariff.validFrom)}</div>
                        <div className="cell-secondary">
                          Đến:{' '}
                          {tariff.validTo
                            ? formatDateTimeVn(tariff.validTo)
                            : 'Vô thời hạn'}
                        </div>
                      </td>
                      <td>
                        <StatusBadge tone={labelMeta.tone}>
                          {tariff.dataLabel}
                        </StatusBadge>
                        <div className="cell-secondary">{tariff.sourceName}</div>
                      </td>
                      <td className="col-actions">
                        <div className="row-actions">
                          <button
                            type="button"
                            className="icon-btn"
                            title="Xem chi tiết"
                            aria-label={`Xem chi tiết ${tariff.code}`}
                            onClick={() => detail.open(tariff.id)}
                          >
                            <EyeIcon size={16} />
                          </button>
                          <button
                            type="button"
                            className="icon-btn"
                            disabled={!writeAccess.canWrite}
                            title={writeAccess.reason ?? 'Chỉnh sửa'}
                            aria-label={`Chỉnh sửa ${tariff.code}`}
                            onClick={() => {
                              setEditingItem(tariff)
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
                            aria-label={`Xóa ${tariff.code}`}
                            onClick={() => {
                              setDeleteError(null)
                              setDeleteTarget(tariff)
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
        title={detailItem ? `${detailItem.code} — ${detailItem.name}` : 'Chi tiết biểu phí'}
        subtitle="Chi tiết biểu phí và thời hạn hiệu lực"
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
            description="Chi tiết biểu phí sẽ hiển thị khi có phản hồi."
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
              <h3 className="detail-section__title">Thông tin biểu phí</h3>
              <dl className="detail-list">
                <div className="detail-row">
                  <dt>ID (UUID)</dt>
                  <dd className="cell-mono">{detailItem.id}</dd>
                </div>
                <div className="detail-row">
                  <dt>Mã biểu phí</dt>
                  <dd>{detailItem.code}</dd>
                </div>
                <div className="detail-row">
                  <dt>Tên biểu phí</dt>
                  <dd>{detailItem.name}</dd>
                </div>
                <div className="detail-row">
                  <dt>Phương thức</dt>
                  <dd>{TRANSPORT_MODE_LABELS[detailItem.mode]}</dd>
                </div>
                <div className="detail-row">
                  <dt>Loại phí</dt>
                  <dd>{FEE_KIND_LABELS[detailItem.feeKind]}</dd>
                </div>
                <div className="detail-row">
                  <dt>Cơ sở tính phí</dt>
                  <dd>
                    {FEE_BASIS_LABELS[detailItem.basis]} (<code>{detailItem.basis}</code>)
                  </dd>
                </div>
                <div className="detail-row">
                  <dt>Số tiền</dt>
                  <dd className="cell-mono">
                    {formatVndString(detailItem.amountVnd)} (raw:{' '}
                    <code>{detailItem.amountVnd}</code>)
                  </dd>
                </div>
                <div className="detail-row">
                  <dt>Tuyến áp dụng</dt>
                  <dd>
                    {detailItem.route
                      ? `${detailItem.route.code} (${TRANSPORT_MODE_LABELS[detailItem.route.mode]})`
                      : 'Áp dụng chung (routeId = null)'}
                  </dd>
                </div>
                <div className="detail-row">
                  <dt>Hiệu lực từ (UTC+7)</dt>
                  <dd>{formatDateTimeVn(detailItem.validFrom)}</dd>
                </div>
                <div className="detail-row">
                  <dt>Hiệu lực đến (UTC+7)</dt>
                  <dd>
                    {detailItem.validTo
                      ? formatDateTimeVn(detailItem.validTo)
                      : 'Vô thời hạn (null)'}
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
        <TariffFormModal
          key={editingItem?.id ?? 'new'}
          open={formOpen}
          editing={editingItem}
          routes={routes}
          routesError={routesError}
          onClose={() => {
            setFormOpen(false)
            setEditingItem(null)
          }}
          onSaved={handleSaved}
        />
      )}

      <ConfirmDeleteDialog
        open={deleteTarget !== null}
        entityLabel="biểu phí"
        itemLabel={
          deleteTarget ? `${deleteTarget.code} (${deleteTarget.name})` : ''
        }
        warningNote="Nếu biểu phí đang bị ràng buộc dữ liệu khác, Backend sẽ từ chối xóa (HTTP 409 Conflict)."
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
