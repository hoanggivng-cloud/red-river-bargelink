import { shipmentLocationOptions } from '../../utils/shipmentLocationOptions'
import {
  parseNonNegativeInt,
  shipmentLocationPairError,
  validateShipmentForm,
  type ShipmentFieldErrors,
  type ShipmentFormValues,
} from '../../utils/shipmentFormValidation'
import { useState, type FormEvent } from 'react'
import { formatApiError } from '../../api/client'
import { useDataMode } from '../../context/useDataMode'
import {
  DATA_LABEL_META,
  DATA_LABELS,
  type DataLabel,
  type LocationRecord,
} from '../../types/catalog'
import type { ShipmentRecord } from '../../types/shipments'
import { isoToDatetimeLocalVn } from '../../utils/formatters'
import { AlertCircleIcon } from '../icons/AppIcons'
import { ModalDialog } from '../ui/ModalDialog'

type ShipmentFormModalProps = {
  open: boolean
  editing: ShipmentRecord | null
  locations: LocationRecord[]
  locationsError: string | null
  onClose: () => void
  onSaved: (record: ShipmentRecord, mode: 'create' | 'edit') => void
}

function toInitialValues(editing: ShipmentRecord | null): ShipmentFormValues {
  if (!editing) {
    return {
      referenceCode: '',
      originNodeId: '',
      destinationNodeId: '',
      containers20ft: '0',
      containers40ft: '0',
      readyAt: '',
      cutoffAt: '',
      dataLabel: '',
      sourceName: '',
      sourceUrl: '',
      sourceRetrievedAt: '',
    }
  }
  return {
    referenceCode: editing.referenceCode ?? '',
    originNodeId: editing.originNodeId,
    destinationNodeId: editing.destinationNodeId,
    containers20ft: String(editing.containers20ft),
    containers40ft: String(editing.containers40ft),
    readyAt: isoToDatetimeLocalVn(editing.readyAt),
    cutoffAt: isoToDatetimeLocalVn(editing.cutoffAt),
    dataLabel: editing.dataLabel,
    sourceName: editing.sourceName,
    sourceUrl: editing.sourceUrl ?? '',
    sourceRetrievedAt: isoToDatetimeLocalVn(editing.sourceRetrievedAt),
  }
}

export function ShipmentFormModal({
  open,
  editing,
  locations,
  locationsError,
  onClose,
  onSaved,
}: ShipmentFormModalProps) {
  const { dataService } = useDataMode()
  const [values, setValues] = useState<ShipmentFormValues>(() =>
    toInitialValues(editing),
  )
  const [fieldErrors, setFieldErrors] = useState<ShipmentFieldErrors>({})
  const [submitError, setSubmitError] = useState<{
    message: string
    details: string[]
  } | null>(null)
  const [submitting, setSubmitting] = useState(false)

  const setField = <K extends keyof ShipmentFormValues>(
    key: K,
    value: ShipmentFormValues[K],
  ) => {
    setValues((prev) => ({ ...prev, [key]: value }))
    setFieldErrors((prev) => {
      if (!prev[key] && !(key === 'containers20ft' || key === 'containers40ft')) {
        return prev
      }
      const next = { ...prev }
      delete next[key]
      if (key === 'containers20ft' || key === 'containers40ft') {
        delete next.containerSum
      }
      return next
    })
  }

  const previewN20 = parseNonNegativeInt(values.containers20ft)
  const previewN40 = parseNonNegativeInt(values.containers40ft)
  const previewCount =
    previewN20 !== null && previewN40 !== null ? previewN20 + previewN40 : null
  const previewTeu =
    previewN20 !== null && previewN40 !== null
      ? previewN20 + 2 * previewN40
      : null

  const {
    options: locationOptions,
    eligibleCount: selectableLocationCount,
    excludedCount,
    excluded: excludedLocations,
  } = shipmentLocationOptions(locations, editing)
  // Derived on every render so the message appears and clears immediately,
  // not only after a submit attempt.
  const locationPairError = shipmentLocationPairError(
    values.originNodeId,
    values.destinationNodeId,
  )
  const locationDescribedBy = locationPairError
    ? 'shipment-location-policy shipment-location-pair-error'
    : 'shipment-location-policy'

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault()
    if (submitting) return

    const { errors, parsed } = validateShipmentForm(values)
    setFieldErrors(errors)
    setSubmitError(null)
    if (!parsed) return

    setSubmitting(true)
    try {
      const saved = editing
        ? await dataService.updateShipment(editing.id, parsed)
        : await dataService.createShipment(parsed)
      onSaved(saved, editing ? 'edit' : 'create')
    } catch (error: unknown) {
      const formatted = formatApiError(error)
      setSubmitError({
        message: formatted.message,
        details: formatted.details,
      })
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <ModalDialog
      open={open}
      title={
        editing
          ? `Cập nhật lô hàng${editing.referenceCode ? `: ${editing.referenceCode}` : ''}`
          : 'Thêm lô hàng xuất khẩu mới'
      }
      subtitle="Chọn hai địa điểm khác nhau và nhập số lượng container. Thời gian hiển thị UTC+7."
      onClose={() => {
        if (!submitting) onClose()
      }}
      footer={
        <div className="dialog-actions">
          <button
            type="button"
            className="btn btn--secondary"
            disabled={submitting}
            onClick={onClose}
          >
            Hủy
          </button>
          <button
            type="submit"
            form="shipment-form"
            className="btn btn--primary"
            disabled={
              submitting ||
              selectableLocationCount < 2 ||
              locationPairError !== null
            }
          >
            {submitting
              ? 'Đang lưu…'
              : editing
                ? 'Lưu cập nhật'
                : 'Tạo lô hàng'}
          </button>
        </div>
      }
    >
      <form
        id="shipment-form"
        className="catalog-form"
        noValidate
        onSubmit={handleSubmit}
      >
        {locationsError && (
          <div className="form-error-banner" role="alert">
            <AlertCircleIcon size={16} />
            <span>
              Không tải được danh sách địa điểm: {locationsError}. Không thể lưu lô hàng khi thiếu địa điểm hợp lệ.
            </span>
          </div>
        )}

        {!locationsError && selectableLocationCount < 2 && (
          <div className="form-note">
            {selectableLocationCount===0?'Chưa có địa điểm đủ điều kiện vận hành.':'Cần tối thiểu 2 địa điểm đủ điều kiện vận hành khác nhau.'} Các điểm nghiên cứu vẫn có thể tra cứu trong Danh mục; không thể tạo lô với các điểm này.
          </div>
        )}

        {submitError && (
          <div className="form-error-banner" role="alert">
            <AlertCircleIcon size={16} />
            <div>
              <p>{submitError.message}</p>
              {submitError.details.length > 0 && (
                <ul>
                  {submitError.details.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}

        <label className="form-field">
          <span>Mã tham chiếu lô hàng (tùy chọn, tối đa 100 ký tự)</span>
          <input
            type="text"
            className="field-input"
            maxLength={100}
            value={values.referenceCode}
            disabled={submitting}
            onChange={(e) => setField('referenceCode', e.target.value)}
            placeholder="Ví dụ: LOT-2026W48-001 (để trống nếu không có)"
          />
          {fieldErrors.referenceCode && (
            <span className="field-error">{fieldErrors.referenceCode}</span>
          )}
        </label>

        <p className="field-hint" id="shipment-location-policy">Chỉ hiển thị địa điểm đủ điều kiện vận hành. {excludedCount>0&&`${excludedCount} địa điểm chưa đủ điều kiện trong dữ liệu đã tải được ẩn khỏi lựa chọn mới.`} {editing&&'Tham chiếu địa điểm cũ được giữ để xem; không tự thay thế. Backend vẫn kiểm tra tính hợp lệ khi lưu.'}</p>
        {excludedLocations.length > 0 && (
          <details className="field-hint" data-testid="excluded-locations">
            <summary>
              Xem {excludedLocations.length} địa điểm chưa đủ điều kiện và lý do
            </summary>
            <ul>
              {excludedLocations.map((loc) => (
                <li key={loc.id}>
                  {loc.code} · {loc.name} — {loc.reason}
                </li>
              ))}
            </ul>
            <p>
              Chỉ đọc. Tra cứu đầy đủ tại{' '}
              <a href="#/catalog">Danh mục địa điểm</a>.
            </p>
          </details>
        )}
        <div className="form-grid-2">
          <label className="form-field">
            <span>
              Điểm xuất phát <abbr title="Bắt buộc">*</abbr>
            </span>
            <select
              className="field-select"
              aria-describedby={locationDescribedBy}
              aria-invalid={locationPairError ? true : undefined}
              value={values.originNodeId}
              disabled={submitting || selectableLocationCount === 0}
              onChange={(e) => setField('originNodeId', e.target.value)}
            >
              <option value="">— Chọn điểm đi —</option>
              {locationOptions.map((opt) => (
                <option key={opt.id} value={opt.id} disabled={!opt.isSelectable}>
                  {opt.label}
                </option>
              ))}
            </select>
            {fieldErrors.originNodeId && (
              <span className="field-error">{fieldErrors.originNodeId}</span>
            )}
          </label>

          <label className="form-field">
            <span>
              Cảng / Điểm đến <abbr title="Bắt buộc">*</abbr>
            </span>
            <select
              className="field-select"
              aria-describedby={locationDescribedBy}
              aria-invalid={locationPairError ? true : undefined}
              value={values.destinationNodeId}
              disabled={submitting || selectableLocationCount === 0}
              onChange={(e) => setField('destinationNodeId', e.target.value)}
            >
              <option value="">— Chọn điểm đến —</option>
              {locationOptions.map((opt) => (
                <option key={opt.id} value={opt.id} disabled={!opt.isSelectable}>
                  {opt.label}
                </option>
              ))}
            </select>
            {fieldErrors.destinationNodeId && (
              <span className="field-error">
                {fieldErrors.destinationNodeId}
              </span>
            )}
          </label>
        </div>
        {locationPairError && (
          <span
            className="field-error"
            id="shipment-location-pair-error"
            role="alert"
          >
            {locationPairError}
          </span>
        )}

        <div className="form-grid-2">
          <label className="form-field">
            <span>
              Số container 20 ft <abbr title="Bắt buộc">*</abbr>
            </span>
            <input
              type="number"
              min="0"
              step="1"
              className="field-input cell-mono"
              value={values.containers20ft}
              disabled={submitting}
              onChange={(e) => setField('containers20ft', e.target.value)}
            />
            {fieldErrors.containers20ft && (
              <span className="field-error">{fieldErrors.containers20ft}</span>
            )}
          </label>

          <label className="form-field">
            <span>
              Số container 40 ft <abbr title="Bắt buộc">*</abbr>
            </span>
            <input
              type="number"
              min="0"
              step="1"
              className="field-input cell-mono"
              value={values.containers40ft}
              disabled={submitting}
              onChange={(e) => setField('containers40ft', e.target.value)}
            />
            {fieldErrors.containers40ft && (
              <span className="field-error">{fieldErrors.containers40ft}</span>
            )}
          </label>
        </div>

        <div className="teu-preview-bar" aria-live="polite">
          <div>
            <span>Tổng số container</span>
            <strong>{previewCount !== null ? previewCount : '—'}</strong>
          </div>
          <div>
            <span>Tổng quy đổi TEU (20ft×1 + 40ft×2)</span>
            <strong>{previewTeu !== null ? `${previewTeu} TEU` : '—'}</strong>
          </div>
        </div>
        {fieldErrors.containerSum && (
          <span className="field-error">{fieldErrors.containerSum}</span>
        )}

        <div className="form-grid-2">
          <label className="form-field">
            <span>
              Thời điểm hàng sẵn sàng (UTC+7) <abbr title="Bắt buộc">*</abbr>
            </span>
            <input
              type="datetime-local"
              className="field-input"
              value={values.readyAt}
              disabled={submitting}
              onChange={(e) => setField('readyAt', e.target.value)}
            />
            {fieldErrors.readyAt && (
              <span className="field-error">{fieldErrors.readyAt}</span>
            )}
          </label>

          <label className="form-field">
            <span>
              Thời điểm cut-off (UTC+7) <abbr title="Bắt buộc">*</abbr>
            </span>
            <input
              type="datetime-local"
              className="field-input"
              value={values.cutoffAt}
              disabled={submitting}
              onChange={(e) => setField('cutoffAt', e.target.value)}
            />
            {fieldErrors.cutoffAt && (
              <span className="field-error">{fieldErrors.cutoffAt}</span>
            )}
          </label>
        </div>

        <div className="form-grid-2">
          <label className="form-field">
            <span>
              Nhãn dữ liệu <abbr title="Bắt buộc">*</abbr>
            </span>
            <select
              className="field-select"
              value={values.dataLabel}
              disabled={submitting}
              onChange={(e) =>
                setField('dataLabel', e.target.value as DataLabel | '')
              }
            >
              <option value="">— Chọn nhãn dữ liệu —</option>
              {DATA_LABELS.map((label) => (
                <option key={label} value={label}>
                  {DATA_LABEL_META[label].label}
                </option>
              ))}
            </select>
            {fieldErrors.dataLabel && (
              <span className="field-error">{fieldErrors.dataLabel}</span>
            )}
          </label>

          <label className="form-field">
            <span>
              Tên nguồn <abbr title="Bắt buộc">*</abbr>
            </span>
            <input
              type="text"
              className="field-input"
              maxLength={200}
              value={values.sourceName}
              disabled={submitting}
              onChange={(e) => setField('sourceName', e.target.value)}
              placeholder="Tên đơn hàng / bộ dữ liệu / kịch bản"
            />
            {fieldErrors.sourceName && (
              <span className="field-error">{fieldErrors.sourceName}</span>
            )}
          </label>
        </div>

        <div className="form-grid-2">
          <label className="form-field">
            <span>URL nguồn (tùy chọn)</span>
            <input
              type="text"
              className="field-input"
              maxLength={1000}
              value={values.sourceUrl}
              disabled={submitting}
              onChange={(e) => setField('sourceUrl', e.target.value)}
              placeholder="https://... hoặc tham chiếu tài liệu"
            />
            {fieldErrors.sourceUrl && (
              <span className="field-error">{fieldErrors.sourceUrl}</span>
            )}
          </label>

          <label className="form-field">
            <span>Thời điểm lấy nguồn (UTC+7)</span>
            <input
              type="datetime-local"
              className="field-input"
              value={values.sourceRetrievedAt}
              disabled={submitting}
              onChange={(e) => setField('sourceRetrievedAt', e.target.value)}
            />
            {fieldErrors.sourceRetrievedAt && (
              <span className="field-error">
                {fieldErrors.sourceRetrievedAt}
              </span>
            )}
          </label>
        </div>
      </form>
    </ModalDialog>
  )
}
