import { useState, type FormEvent } from 'react'
import { formatApiError } from '../../api/client'
import { useDataMode } from '../../context/useDataMode'
import {
  DATA_LABEL_META,
  DATA_LABELS,
  FEE_BASES,
  FEE_BASIS_LABELS,
  FEE_KIND_LABELS,
  FEE_KINDS,
  TRANSPORT_MODE_LABELS,
  TRANSPORT_MODES,
  type CreateTariffInput,
  type DataLabel,
  type FeeBasis,
  type FeeKind,
  type RouteRecord,
  type TariffRecord,
  type TransportMode,
} from '../../types/catalog'
import {
  datetimeLocalVnToIso,
  formatVndString,
  isoToDatetimeLocalVn,
  isValidHttpUrl,
} from '../../utils/formatters'
import { AlertCircleIcon } from '../icons/AppIcons'
import { ModalDialog } from '../ui/ModalDialog'

type TariffFormModalProps = {
  open: boolean
  editing: TariffRecord | null
  routes: RouteRecord[]
  routesError: string | null
  onClose: () => void
  onSaved: (record: TariffRecord, mode: 'create' | 'edit') => void
}

type FormValues = {
  code: string
  name: string
  mode: TransportMode | ''
  feeKind: FeeKind | ''
  basis: FeeBasis | ''
  amountVnd: string
  routeId: string
  validFrom: string
  validTo: string
  dataLabel: DataLabel | ''
  sourceName: string
  sourceUrl: string
  sourceRetrievedAt: string
}

type FieldErrors = Partial<Record<keyof FormValues, string>>

function toInitialValues(editing: TariffRecord | null): FormValues {
  if (!editing) {
    return {
      code: '',
      name: '',
      mode: '',
      feeKind: '',
      basis: '',
      amountVnd: '',
      routeId: '',
      validFrom: '',
      validTo: '',
      dataLabel: '',
      sourceName: '',
      sourceUrl: '',
      sourceRetrievedAt: '',
    }
  }
  return {
    code: editing.code,
    name: editing.name,
    mode: editing.mode,
    feeKind: editing.feeKind,
    basis: editing.basis,
    amountVnd: editing.amountVnd,
    routeId: editing.routeId ?? '',
    validFrom: isoToDatetimeLocalVn(editing.validFrom),
    validTo: isoToDatetimeLocalVn(editing.validTo),
    dataLabel: editing.dataLabel,
    sourceName: editing.sourceName,
    sourceUrl: editing.sourceUrl ?? '',
    sourceRetrievedAt: isoToDatetimeLocalVn(editing.sourceRetrievedAt),
  }
}

function validateForm(values: FormValues): {
  errors: FieldErrors
  parsed?: CreateTariffInput
} {
  const errors: FieldErrors = {}
  const code = values.code.trim()
  const name = values.name.trim()
  const amountVnd = values.amountVnd.trim()
  const sourceName = values.sourceName.trim()
  const sourceUrl = values.sourceUrl.trim()

  if (!code) errors.code = 'Vui lòng nhập mã biểu phí.'
  else if (code.length > 64) errors.code = 'Mã biểu phí tối đa 64 ký tự.'

  if (!name) errors.name = 'Vui lòng nhập tên biểu phí.'
  else if (name.length > 200) errors.name = 'Tên biểu phí tối đa 200 ký tự.'

  if (!values.mode) errors.mode = 'Vui lòng chọn phương thức vận tải.'
  if (!values.feeKind) errors.feeKind = 'Vui lòng chọn loại phí.'
  if (!values.basis) errors.basis = 'Vui lòng chọn cơ sở tính phí.'

  if (!amountVnd) {
    errors.amountVnd = 'Vui lòng nhập số tiền VND nguyên.'
  } else if (!/^\d{1,18}$/.test(amountVnd)) {
    errors.amountVnd =
      'Số tiền VND phải là chuỗi chữ số nguyên dương/0 (tối đa 18 chữ số, không dấu phẩy hay thập phân).'
  }

  const validFromIso = datetimeLocalVnToIso(values.validFrom)
  if (!values.validFrom.trim()) {
    errors.validFrom = 'Vui lòng chọn thời điểm bắt đầu hiệu lực.'
  } else if (!validFromIso) {
    errors.validFrom = 'Thời điểm hiệu lực từ không hợp lệ.'
  }

  let validToIso: string | null = null
  if (values.validTo.trim()) {
    validToIso = datetimeLocalVnToIso(values.validTo)
    if (!validToIso) {
      errors.validTo = 'Thời điểm hết hiệu lực không hợp lệ.'
    } else if (
      validFromIso &&
      new Date(validToIso).getTime() <= new Date(validFromIso).getTime()
    ) {
      errors.validTo = 'Hiệu lực đến phải sau Hiệu lực từ.'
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
    !values.feeKind ||
    !values.basis ||
    !values.dataLabel ||
    !validFromIso
  ) {
    return { errors }
  }

  return {
    errors,
    parsed: {
      code,
      name,
      mode: values.mode,
      feeKind: values.feeKind,
      basis: values.basis,
      amountVnd,
      routeId: values.routeId || null,
      validFrom: validFromIso,
      validTo: validToIso,
      dataLabel: values.dataLabel,
      sourceName,
      sourceUrl: sourceUrl || null,
      sourceRetrievedAt: retrievedIso,
    },
  }
}

export function TariffFormModal({
  open,
  editing,
  routes,
  routesError,
  onClose,
  onSaved,
}: TariffFormModalProps) {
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
        ? await dataService.updateTariff(editing.id, parsed)
        : await dataService.createTariff(parsed)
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

  const routeOptions = (() => {
    const byId = new Map<string, { id: string; label: string }>()
    for (const r of routes) {
      byId.set(r.id, {
        id: r.id,
        label: `${r.code} (${r.originNode.code} → ${r.destinationNode.code})`,
      })
    }
    if (editing?.route && !byId.has(editing.route.id)) {
      byId.set(editing.route.id, {
        id: editing.route.id,
        label: editing.route.code,
      })
    }
    return [...byId.values()]
  })()

  const amountPreview = /^\d{1,18}$/.test(values.amountVnd.trim())
    ? formatVndString(values.amountVnd.trim())
    : null

  return (
    <ModalDialog
      open={open}
      title={editing ? `Cập nhật biểu phí: ${editing.code}` : 'Thêm biểu phí mới'}
      subtitle="Bám sát CreateTariffDto / UpdateTariffDto. Số tiền lưu nguyên tối đa 18 chữ số (string)."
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
            form="tariff-form"
            className="btn btn--primary"
            disabled={submitting}
          >
            {submitting
              ? 'Đang lưu…'
              : editing
                ? 'Lưu cập nhật'
                : 'Tạo biểu phí'}
          </button>
        </div>
      }
    >
      <form
        id="tariff-form"
        className="catalog-form"
        noValidate
        onSubmit={handleSubmit}
      >
        {routesError && (
          <div className="form-note">
            Lưu ý: Chưa tải được danh sách tuyến từ API ({routesError}). Bạn vẫn
            có thể tạo biểu phí không gắn tuyến cụ thể.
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
              Mã biểu phí <abbr title="Bắt buộc">*</abbr>
            </span>
            <input
              type="text"
              className="field-input"
              maxLength={64}
              value={values.code}
              disabled={submitting}
              onChange={(e) => setField('code', e.target.value)}
              placeholder="Ví dụ: HICT_LIFT_20FT"
            />
            {fieldErrors.code && (
              <span className="field-error">{fieldErrors.code}</span>
            )}
          </label>

          <label className="form-field">
            <span>
              Tên biểu phí <abbr title="Bắt buộc">*</abbr>
            </span>
            <input
              type="text"
              className="field-input"
              maxLength={200}
              value={values.name}
              disabled={submitting}
              onChange={(e) => setField('name', e.target.value)}
              placeholder="Ví dụ: Phí nâng hạ bãi - xe 20ft TC-HICT"
            />
            {fieldErrors.name && (
              <span className="field-error">{fieldErrors.name}</span>
            )}
          </label>
        </div>

        <div className="form-grid-3">
          <label className="form-field">
            <span>
              Phương thức <abbr title="Bắt buộc">*</abbr>
            </span>
            <select
              className="field-select"
              value={values.mode}
              disabled={submitting}
              onChange={(e) =>
                setField('mode', e.target.value as TransportMode | '')
              }
            >
              <option value="">— Chọn —</option>
              {TRANSPORT_MODES.map((m) => (
                <option key={m} value={m}>
                  {TRANSPORT_MODE_LABELS[m]}
                </option>
              ))}
            </select>
            {fieldErrors.mode && (
              <span className="field-error">{fieldErrors.mode}</span>
            )}
          </label>

          <label className="form-field">
            <span>
              Loại phí <abbr title="Bắt buộc">*</abbr>
            </span>
            <select
              className="field-select"
              value={values.feeKind}
              disabled={submitting}
              onChange={(e) =>
                setField('feeKind', e.target.value as FeeKind | '')
              }
            >
              <option value="">— Chọn —</option>
              {FEE_KINDS.map((k) => (
                <option key={k} value={k}>
                  {FEE_KIND_LABELS[k]}
                </option>
              ))}
            </select>
            {fieldErrors.feeKind && (
              <span className="field-error">{fieldErrors.feeKind}</span>
            )}
          </label>

          <label className="form-field">
            <span>
              Cơ sở tính phí <abbr title="Bắt buộc">*</abbr>
            </span>
            <select
              className="field-select"
              value={values.basis}
              disabled={submitting}
              onChange={(e) =>
                setField('basis', e.target.value as FeeBasis | '')
              }
            >
              <option value="">— Chọn —</option>
              {FEE_BASES.map((b) => (
                <option key={b} value={b}>
                  {FEE_BASIS_LABELS[b]}
                </option>
              ))}
            </select>
            {fieldErrors.basis && (
              <span className="field-error">{fieldErrors.basis}</span>
            )}
          </label>
        </div>

        <div className="form-grid-2">
          <label className="form-field">
            <span>
              Số tiền VND (chuỗi số nguyên) <abbr title="Bắt buộc">*</abbr>
            </span>
            <input
              type="text"
              inputMode="numeric"
              className="field-input cell-mono"
              maxLength={18}
              value={values.amountVnd}
              disabled={submitting}
              onChange={(e) => setField('amountVnd', e.target.value)}
              placeholder="Ví dụ: 1242000"
            />
            {amountPreview && (
              <span className="field-hint">
                Hiển thị chính xác: <strong>{amountPreview}</strong>{' '}
                {values.basis ? `(${FEE_BASIS_LABELS[values.basis]})` : ''}
              </span>
            )}
            {fieldErrors.amountVnd && (
              <span className="field-error">{fieldErrors.amountVnd}</span>
            )}
          </label>

          <label className="form-field">
            <span>Tuyến áp dụng (tùy chọn)</span>
            <select
              className="field-select"
              value={values.routeId}
              disabled={submitting}
              onChange={(e) => setField('routeId', e.target.value)}
            >
              <option value="">Áp dụng chung (không gắn tuyến)</option>
              {routeOptions.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="form-grid-2">
          <label className="form-field">
            <span>
              Hiệu lực từ (UTC+7) <abbr title="Bắt buộc">*</abbr>
            </span>
            <input
              type="datetime-local"
              className="field-input"
              value={values.validFrom}
              disabled={submitting}
              onChange={(e) => setField('validFrom', e.target.value)}
            />
            {fieldErrors.validFrom && (
              <span className="field-error">{fieldErrors.validFrom}</span>
            )}
          </label>

          <label className="form-field">
            <span>Hiệu lực đến (UTC+7, bỏ trống = vô thời hạn)</span>
            <input
              type="datetime-local"
              className="field-input"
              value={values.validTo}
              disabled={submitting}
              onChange={(e) => setField('validTo', e.target.value)}
            />
            {fieldErrors.validTo && (
              <span className="field-error">{fieldErrors.validTo}</span>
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
              placeholder="Số quyết định / biểu phí công bố"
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
