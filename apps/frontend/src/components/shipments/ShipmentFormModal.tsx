import { useState, type FormEvent } from 'react'
import { formatApiError } from '../../api/client'
import { useDataMode } from '../../context/useDataMode'
import {
  DATA_LABEL_META,
  DATA_LABELS,
  NODE_TYPE_LABELS,
  type DataLabel,
  type LocationRecord,
} from '../../types/catalog'
import {
  POSTGRES_INTEGER_MAX,
  type CreateShipmentInput,
  type ShipmentRecord,
} from '../../types/shipments'
import {
  datetimeLocalVnToIso,
  isoToDatetimeLocalVn,
} from '../../utils/formatters'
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

type FormValues = {
  referenceCode: string
  originNodeId: string
  destinationNodeId: string
  containers20ft: string
  containers40ft: string
  readyAt: string
  cutoffAt: string
  dataLabel: DataLabel | ''
  sourceName: string
  sourceUrl: string
  sourceRetrievedAt: string
}

type FieldErrors = Partial<Record<keyof FormValues | 'containerSum', string>>

function isShipmentLocationSelectable(location: LocationRecord): boolean {
  const provenance = location.tv2Provenance
  if (!provenance) return true
  return (
    provenance.verificationStatus !== 'PENDING' &&
    provenance.fieldVerified &&
    provenance.logisticsReady
  )
}

function toInitialValues(editing: ShipmentRecord | null): FormValues {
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

function parseNonNegativeInt(raw: string): number | null {
  const trimmed = raw.trim()
  if (!/^\d+$/.test(trimmed)) return null
  const num = Number(trimmed)
  if (!Number.isSafeInteger(num) || num < 0 || num > POSTGRES_INTEGER_MAX) {
    return null
  }
  return num
}

function validateForm(values: FormValues): {
  errors: FieldErrors
  parsed?: CreateShipmentInput
} {
  const errors: FieldErrors = {}
  const referenceCode = values.referenceCode.trim()
  const sourceName = values.sourceName.trim()
  const sourceUrl = values.sourceUrl.trim()

  if (referenceCode.length > 100) {
    errors.referenceCode = 'Mã tham chiếu tối đa 100 ký tự.'
  }

  if (!values.originNodeId) errors.originNodeId = 'Vui lòng chọn điểm đi.'
  if (!values.destinationNodeId)
    errors.destinationNodeId = 'Vui lòng chọn điểm đến.'
  if (
    values.originNodeId &&
    values.destinationNodeId &&
    values.originNodeId === values.destinationNodeId
  ) {
    errors.destinationNodeId = 'Điểm đến phải khác điểm xuất phát.'
  }

  const n20 = parseNonNegativeInt(values.containers20ft)
  const n40 = parseNonNegativeInt(values.containers40ft)
  if (n20 === null) {
    errors.containers20ft =
      'Số container 20 ft phải là số nguyên không âm (0 – 2.147.483.647).'
  }
  if (n40 === null) {
    errors.containers40ft =
      'Số container 40 ft phải là số nguyên không âm (0 – 2.147.483.647).'
  }
  if (n20 !== null && n40 !== null && n20 + n40 <= 0) {
    errors.containerSum =
      'Tổng số container (20 ft + 40 ft) phải lớn hơn 0.'
  }

  const readyIso = datetimeLocalVnToIso(values.readyAt)
  if (!values.readyAt.trim()) {
    errors.readyAt = 'Vui lòng chọn thời điểm hàng sẵn sàng.'
  } else if (!readyIso) {
    errors.readyAt = 'Thời điểm hàng sẵn sàng không hợp lệ.'
  }

  const cutoffIso = datetimeLocalVnToIso(values.cutoffAt)
  if (!values.cutoffAt.trim()) {
    errors.cutoffAt = 'Vui lòng chọn thời điểm cut-off.'
  } else if (!cutoffIso) {
    errors.cutoffAt = 'Thời điểm cut-off không hợp lệ.'
  } else if (
    readyIso &&
    new Date(cutoffIso).getTime() <= new Date(readyIso).getTime()
  ) {
    errors.cutoffAt = 'Thời điểm cut-off phải sau thời điểm hàng sẵn sàng.'
  }

  if (!values.dataLabel) errors.dataLabel = 'Vui lòng chọn nhãn dữ liệu.'
  if (!sourceName) errors.sourceName = 'Vui lòng nhập tên nguồn.'
  else if (sourceName.length > 200)
    errors.sourceName = 'Tên nguồn tối đa 200 ký tự.'

  if (sourceUrl.length > 1000) {
    errors.sourceUrl = 'URL nguồn tối đa 1000 ký tự.'
  }

  let retrievedIso: string | null = null
  if (values.sourceRetrievedAt.trim()) {
    retrievedIso = datetimeLocalVnToIso(values.sourceRetrievedAt)
    if (!retrievedIso) {
      errors.sourceRetrievedAt = 'Thời điểm lấy nguồn không hợp lệ.'
    }
  }

  if (
    Object.keys(errors).length > 0 ||
    n20 === null ||
    n40 === null ||
    !readyIso ||
    !cutoffIso ||
    !values.dataLabel
  ) {
    return { errors }
  }

  return {
    errors,
    parsed: {
      referenceCode: referenceCode || null,
      originNodeId: values.originNodeId,
      destinationNodeId: values.destinationNodeId,
      containers20ft: n20,
      containers40ft: n40,
      readyAt: readyIso,
      cutoffAt: cutoffIso,
      dataLabel: values.dataLabel,
      sourceName,
      sourceUrl: sourceUrl || null,
      sourceRetrievedAt: retrievedIso,
    },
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
  const [values, setValues] = useState<FormValues>(() =>
    toInitialValues(editing),
  )
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({})
  const [submitError, setSubmitError] = useState<{
    message: string
    details: string[]
  } | null>(null)
  const [submitting, setSubmitting] = useState(false)

  const setField = <K extends keyof FormValues>(key: K, value: FormValues[K]) => {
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

  const locationOptions = (() => {
    const byId = new Map<
      string,
      { id: string; label: string; isSelectable: boolean }
    >()
    for (const loc of locations) {
      const isSelectable = isShipmentLocationSelectable(loc)
      byId.set(loc.id, {
        id: loc.id,
        label: `${loc.code} · ${loc.name} · ${NODE_TYPE_LABELS[loc.nodeType]}${isSelectable ? '' : ' · TV2 nghiên cứu — chưa đủ điều kiện, chỉ xem'}`,
        isSelectable,
      })
    }
    if (editing) {
      for (const node of [editing.originNode, editing.destinationNode]) {
        if (!byId.has(node.id)) {
          byId.set(node.id, {
            id: node.id,
            label: `${node.code} · ${node.name} · ${NODE_TYPE_LABELS[node.nodeType]} · TV2 nghiên cứu — chưa đủ điều kiện, chỉ xem`,
            isSelectable: false,
          })
        }
      }
    }
    return [...byId.values()]
  })()
  const selectableLocationCount = locationOptions.filter(
    (option) => option.isSelectable,
  ).length

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault()
    if (submitting) return

    const { errors, parsed } = validateForm(values)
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
            disabled={submitting || selectableLocationCount < 2}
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
            Cần tối thiểu 2 địa điểm đủ điều kiện trong Danh mục Địa điểm. Các
            điểm TV2 PENDING/chưa sẵn sàng không thể dùng cho lô hàng.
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

        <div className="form-grid-2">
          <label className="form-field">
            <span>
              Điểm xuất phát <abbr title="Bắt buộc">*</abbr>
            </span>
            <select
              className="field-select"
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
