import { useState, type FormEvent } from 'react'
import { formatApiError } from '../../api/client'
import { useDataMode } from '../../context/useDataMode'
import {
  DATA_LABEL_META,
  DATA_LABELS,
  NODE_TYPE_LABELS,
  TRANSPORT_MODE_LABELS,
  TRANSPORT_MODES,
  type CreateRouteInput,
  type DataLabel,
  type LocationRecord,
  type RouteRecord,
  type TransportMode,
} from '../../types/catalog'
import {
  datetimeLocalVnToIso,
  isoToDatetimeLocalVn,
  isValidHttpUrl,
} from '../../utils/formatters'
import { AlertCircleIcon } from '../icons/AppIcons'
import { ModalDialog } from '../ui/ModalDialog'

type RouteFormModalProps = {
  open: boolean
  editing: RouteRecord | null
  locations: LocationRecord[]
  locationsError: string | null
  onClose: () => void
  onSaved: (record: RouteRecord, mode: 'create' | 'edit') => void
}

type FormValues = {
  code: string
  originNodeId: string
  destinationNodeId: string
  mode: TransportMode | ''
  distanceKm: string
  durationHours: string
  dataLabel: DataLabel | ''
  sourceName: string
  sourceUrl: string
  sourceRetrievedAt: string
}

type FieldErrors = Partial<Record<keyof FormValues, string>>

function toInitialValues(editing: RouteRecord | null): FormValues {
  if (!editing) {
    return {
      code: '',
      originNodeId: '',
      destinationNodeId: '',
      mode: '',
      distanceKm: '',
      durationHours: '',
      dataLabel: '',
      sourceName: '',
      sourceUrl: '',
      sourceRetrievedAt: '',
    }
  }
  return {
    code: editing.code,
    originNodeId: editing.originNodeId,
    destinationNodeId: editing.destinationNodeId,
    mode: editing.mode,
    distanceKm: editing.distanceKm !== null ? String(editing.distanceKm) : '',
    durationHours:
      editing.durationHours !== null ? String(editing.durationHours) : '',
    dataLabel: editing.dataLabel,
    sourceName: editing.sourceName,
    sourceUrl: editing.sourceUrl ?? '',
    sourceRetrievedAt: isoToDatetimeLocalVn(editing.sourceRetrievedAt),
  }
}

function hasMaxTwoDecimals(raw: string): boolean {
  return /^\d+(?:\.\d{1,2})?$/.test(raw)
}

function validateForm(values: FormValues): {
  errors: FieldErrors
  parsed?: CreateRouteInput
} {
  const errors: FieldErrors = {}
  const code = values.code.trim()
  const sourceName = values.sourceName.trim()
  const sourceUrl = values.sourceUrl.trim()
  const distText = values.distanceKm.trim()
  const durText = values.durationHours.trim()

  if (!code) errors.code = 'Vui lòng nhập mã tuyến.'
  else if (code.length > 64) errors.code = 'Mã tuyến tối đa 64 ký tự.'

  if (!values.originNodeId) errors.originNodeId = 'Vui lòng chọn điểm đi.'
  if (!values.destinationNodeId)
    errors.destinationNodeId = 'Vui lòng chọn điểm đến.'
  if (
    values.originNodeId &&
    values.destinationNodeId &&
    values.originNodeId === values.destinationNodeId
  ) {
    errors.destinationNodeId = 'Điểm đến phải khác điểm đi.'
  }

  if (!values.mode) errors.mode = 'Vui lòng chọn phương thức vận tải.'

  let distanceKm: number | null = null
  if (distText) {
    const num = Number(distText)
    if (
      !Number.isFinite(num) ||
      num < 0 ||
      num > 99_999_999.99 ||
      !hasMaxTwoDecimals(distText)
    ) {
      errors.distanceKm =
        'Khoảng cách phải từ 0 đến 99.999.999,99 và tối đa 2 chữ số thập phân.'
    } else {
      distanceKm = num
    }
  }

  let durationHours: number | null = null
  if (durText) {
    const num = Number(durText)
    if (
      !Number.isFinite(num) ||
      num <= 0 ||
      num > 999_999.99 ||
      !hasMaxTwoDecimals(durText)
    ) {
      errors.durationHours =
        'Thời gian phải > 0 (0.01 đến 999.999,99) và tối đa 2 chữ số thập phân.'
    } else {
      durationHours = num
    }
  }

  if (!values.dataLabel) errors.dataLabel = 'Vui lòng chọn nhãn dữ liệu.'
  if (!sourceName) errors.sourceName = 'Vui lòng nhập tên nguồn.'
  else if (sourceName.length > 200)
    errors.sourceName = 'Tên nguồn tối đa 200 ký tự.'

  if (sourceUrl) {
    if (sourceUrl.length > 1000) {
      errors.sourceUrl = 'URL nguồn tối đa 1000 ký tự.'
    } else if (!isValidHttpUrl(sourceUrl)) {
      errors.sourceUrl = 'URL nguồn phải bắt đầu bằng http:// hoặc https://.'
    }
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
    !values.mode ||
    !values.dataLabel
  ) {
    return { errors }
  }

  return {
    errors,
    parsed: {
      code,
      originNodeId: values.originNodeId,
      destinationNodeId: values.destinationNodeId,
      mode: values.mode,
      distanceKm,
      durationHours,
      dataLabel: values.dataLabel,
      sourceName,
      sourceUrl: sourceUrl || null,
      sourceRetrievedAt: retrievedIso,
    },
  }
}

export function RouteFormModal({
  open,
  editing,
  locations,
  locationsError,
  onClose,
  onSaved,
}: RouteFormModalProps) {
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
      if (!prev[key]) return prev
      const next = { ...prev }
      delete next[key]
      return next
    })
  }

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
        ? await dataService.updateRoute(editing.id, parsed)
        : await dataService.createRoute(parsed)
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

  // Include current editing origin/destination even if locations list is partial or offline.
  const locationOptions = (() => {
    const byId = new Map<string, { id: string; label: string }>()
    for (const loc of locations) {
      byId.set(loc.id, {
        id: loc.id,
        label: `${loc.code} — ${loc.name} (${NODE_TYPE_LABELS[loc.nodeType]})`,
      })
    }
    if (editing) {
      for (const node of [editing.originNode, editing.destinationNode]) {
        if (!byId.has(node.id)) {
          byId.set(node.id, {
            id: node.id,
            label: `${node.code} — ${node.name} (${NODE_TYPE_LABELS[node.nodeType]})`,
          })
        }
      }
    }
    return [...byId.values()]
  })()

  return (
    <ModalDialog
      open={open}
      title={editing ? `Cập nhật tuyến: ${editing.code}` : 'Thêm tuyến vận tải mới'}
      subtitle="Bám sát CreateRouteDto / UpdateRouteDto. Điểm đi và điểm đến lấy từ /api/v1/locations."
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
            form="route-form"
            className="btn btn--primary"
            disabled={submitting || locationOptions.length < 2}
          >
            {submitting
              ? 'Đang lưu…'
              : editing
                ? 'Lưu cập nhật'
                : 'Tạo tuyến'}
          </button>
        </div>
      }
    >
      <form
        id="route-form"
        className="catalog-form"
        noValidate
        onSubmit={handleSubmit}
      >
        {locationsError && (
          <div className="form-error-banner" role="alert">
            <AlertCircleIcon size={16} />
            <span>
              Không tải được danh sách địa điểm từ API: {locationsError}
            </span>
          </div>
        )}

        {!locationsError && locationOptions.length < 2 && (
          <div className="form-note">
            Cần tối thiểu 2 địa điểm thực trong danh mục Địa điểm trước khi tạo
            tuyến vận tải mới.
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

        <div className="form-grid-2">
          <label className="form-field">
            <span>
              Mã tuyến <abbr title="Bắt buộc">*</abbr>
            </span>
            <input
              type="text"
              className="field-input"
              maxLength={64}
              value={values.code}
              disabled={submitting}
              onChange={(e) => setField('code', e.target.value)}
              placeholder="Ví dụ: ROAD_KCN001_PORT001"
            />
            {fieldErrors.code && (
              <span className="field-error">{fieldErrors.code}</span>
            )}
          </label>

          <label className="form-field">
            <span>
              Phương thức vận tải <abbr title="Bắt buộc">*</abbr>
            </span>
            <select
              className="field-select"
              value={values.mode}
              disabled={submitting}
              onChange={(e) =>
                setField('mode', e.target.value as TransportMode | '')
              }
            >
              <option value="">— Chọn phương thức —</option>
              {TRANSPORT_MODES.map((mode) => (
                <option key={mode} value={mode}>
                  {TRANSPORT_MODE_LABELS[mode]}
                </option>
              ))}
            </select>
            {fieldErrors.mode && (
              <span className="field-error">{fieldErrors.mode}</span>
            )}
          </label>
        </div>

        <div className="form-grid-2">
          <label className="form-field">
            <span>
              Điểm xuất phát <abbr title="Bắt buộc">*</abbr>
            </span>
            <select
              className="field-select"
              value={values.originNodeId}
              disabled={submitting || locationOptions.length === 0}
              onChange={(e) => setField('originNodeId', e.target.value)}
            >
              <option value="">— Chọn điểm đi —</option>
              {locationOptions.map((opt) => (
                <option key={opt.id} value={opt.id}>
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
              Điểm đến <abbr title="Bắt buộc">*</abbr>
            </span>
            <select
              className="field-select"
              value={values.destinationNodeId}
              disabled={submitting || locationOptions.length === 0}
              onChange={(e) => setField('destinationNodeId', e.target.value)}
            >
              <option value="">— Chọn điểm đến —</option>
              {locationOptions.map((opt) => (
                <option key={opt.id} value={opt.id}>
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
            <span>Khoảng cách (km, bỏ trống nếu chưa có)</span>
            <input
              type="number"
              step="0.01"
              min="0"
              className="field-input"
              value={values.distanceKm}
              disabled={submitting}
              onChange={(e) => setField('distanceKm', e.target.value)}
              placeholder="Ví dụ: 16.82"
            />
            {fieldErrors.distanceKm && (
              <span className="field-error">{fieldErrors.distanceKm}</span>
            )}
          </label>

          <label className="form-field">
            <span>Thời gian (giờ &gt; 0, bỏ trống nếu chưa có)</span>
            <input
              type="number"
              step="0.01"
              min="0.01"
              className="field-input"
              value={values.durationHours}
              disabled={submitting}
              onChange={(e) => setField('durationHours', e.target.value)}
              placeholder="Ví dụ: 1.50"
            />
            {fieldErrors.durationHours && (
              <span className="field-error">{fieldErrors.durationHours}</span>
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
              placeholder="Tên nguồn / phương pháp tính tuyến"
            />
            {fieldErrors.sourceName && (
              <span className="field-error">{fieldErrors.sourceName}</span>
            )}
          </label>
        </div>

        <div className="form-grid-2">
          <label className="form-field">
            <span>URL nguồn (http/https)</span>
            <input
              type="url"
              className="field-input"
              maxLength={1000}
              value={values.sourceUrl}
              disabled={submitting}
              onChange={(e) => setField('sourceUrl', e.target.value)}
              placeholder="https://..."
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
