import { useState, type FormEvent } from 'react'
import { formatApiError } from '../../api/client'
import { useDataMode } from '../../context/useDataMode'
import {
  DATA_LABEL_META,
  DATA_LABELS,
  NODE_TYPE_LABELS,
  NODE_TYPES,
  type CreateLocationInput,
  type DataLabel,
  type LocationRecord,
  type NodeType,
  type UpdateLocationInput,
} from '../../types/catalog'
import {
  datetimeLocalVnToIso,
  isoToDatetimeLocalVn,
  isValidHttpUrl,
} from '../../utils/formatters'
import { AlertCircleIcon } from '../icons/AppIcons'
import { ModalDialog } from '../ui/ModalDialog'

type LocationFormModalProps = {
  open: boolean
  editing: LocationRecord | null
  onClose: () => void
  onSaved: (record: LocationRecord, mode: 'create' | 'edit') => void
}

type FormValues = {
  code: string
  name: string
  nodeType: NodeType | ''
  province: string
  address: string
  latitude: string
  longitude: string
  isActive: boolean
  dataLabel: DataLabel | ''
  sourceName: string
  sourceUrl: string
  sourceRetrievedAt: string
}

type FieldErrors = Partial<Record<keyof FormValues, string>>

function toInitialValues(editing: LocationRecord | null): FormValues {
  if (!editing) {
    return {
      code: '',
      name: '',
      nodeType: '',
      province: '',
      address: '',
      latitude: '',
      longitude: '',
      isActive: true,
      dataLabel: '',
      sourceName: '',
      sourceUrl: '',
      sourceRetrievedAt: '',
    }
  }
  return {
    code: editing.code,
    name: editing.name,
    nodeType: editing.nodeType,
    province: editing.province ?? '',
    address: editing.address ?? '',
    latitude: String(editing.latitude),
    longitude: String(editing.longitude),
    isActive: editing.isActive,
    dataLabel: editing.dataLabel,
    sourceName: editing.sourceName,
    sourceUrl: editing.sourceUrl ?? '',
    sourceRetrievedAt: isoToDatetimeLocalVn(editing.sourceRetrievedAt),
  }
}

function validateForm(values: FormValues): {
  errors: FieldErrors
  parsed?: CreateLocationInput
} {
  const errors: FieldErrors = {}
  const code = values.code.trim()
  const name = values.name.trim()
  const province = values.province.trim()
  const address = values.address.trim()
  const sourceName = values.sourceName.trim()
  const sourceUrl = values.sourceUrl.trim()

  if (!code) errors.code = 'Vui lòng nhập mã địa điểm.'
  else if (code.length > 64) errors.code = 'Mã tối đa 64 ký tự.'

  if (!name) errors.name = 'Vui lòng nhập tên địa điểm.'
  else if (name.length > 200) errors.name = 'Tên tối đa 200 ký tự.'

  if (!values.nodeType) errors.nodeType = 'Vui lòng chọn loại địa điểm.'

  if (province.length > 100) errors.province = 'Tỉnh/thành tối đa 100 ký tự.'
  if (address.length > 500) errors.address = 'Địa chỉ tối đa 500 ký tự.'

  const latText = values.latitude.trim()
  const lonText = values.longitude.trim()
  const lat = Number(latText)
  const lon = Number(lonText)

  if (!latText) {
    errors.latitude = 'Vui lòng nhập vĩ độ (WGS84).'
  } else if (!Number.isFinite(lat) || lat < -90 || lat > 90) {
    errors.latitude = 'Vĩ độ phải là số hợp lệ trong [-90, 90].'
  }

  if (!lonText) {
    errors.longitude = 'Vui lòng nhập kinh độ (WGS84).'
  } else if (!Number.isFinite(lon) || lon < -180 || lon > 180) {
    errors.longitude = 'Kinh độ phải là số hợp lệ trong [-180, 180].'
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
    !values.nodeType ||
    !values.dataLabel
  ) {
    return { errors }
  }

  return {
    errors,
    parsed: {
      code,
      name,
      nodeType: values.nodeType,
      province: province || null,
      address: address || null,
      latitude: lat,
      longitude: lon,
      isActive: values.isActive,
      dataLabel: values.dataLabel,
      sourceName,
      sourceUrl: sourceUrl || null,
      sourceRetrievedAt: retrievedIso,
    },
  }
}

export function LocationFormModal({
  open,
  editing,
  onClose,
  onSaved,
}: LocationFormModalProps) {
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
      if (editing) {
        // Send longitude and latitude together as required by LocationsService.validateUpdateInput.
        const payload: UpdateLocationInput = {
          code: parsed.code,
          name: parsed.name,
          nodeType: parsed.nodeType,
          province: parsed.province,
          address: parsed.address,
          longitude: parsed.longitude,
          latitude: parsed.latitude,
          isActive: parsed.isActive,
          dataLabel: parsed.dataLabel,
          sourceName: parsed.sourceName,
          sourceUrl: parsed.sourceUrl,
          sourceRetrievedAt: parsed.sourceRetrievedAt,
        }
        const saved = await dataService.updateLocation(editing.id, payload)
        onSaved(saved, 'edit')
      } else {
        const saved = await dataService.createLocation(parsed)
        onSaved(saved, 'create')
      }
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
      title={editing ? `Cập nhật địa điểm: ${editing.code}` : 'Thêm địa điểm mới'}
      subtitle="Nhập thông tin địa điểm, tọa độ WGS84 và nguồn dữ liệu có thể truy vết."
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
            form="location-form"
            className="btn btn--primary"
            disabled={submitting}
          >
            {submitting
              ? 'Đang lưu…'
              : editing
                ? 'Lưu cập nhật'
                : 'Tạo địa điểm'}
          </button>
        </div>
      }
    >
      <form
        id="location-form"
        className="catalog-form"
        noValidate
        onSubmit={handleSubmit}
      >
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

        <div className="form-note">
          Lưu ý: Không tự nhập tọa độ phỏng đoán hoặc đánh dấu điểm chưa xác
          minh thực địa là dữ liệu vận hành đã duyệt.
        </div>

        <div className="form-grid-2">
          <label className="form-field">
            <span>
              Mã địa điểm <abbr title="Bắt buộc">*</abbr>
            </span>
            <input
              type="text"
              className="field-input"
              maxLength={64}
              value={values.code}
              disabled={submitting}
              onChange={(e) => setField('code', e.target.value)}
              placeholder="Ví dụ: KCN_QUE_VO_I"
            />
            {fieldErrors.code && (
              <span className="field-error">{fieldErrors.code}</span>
            )}
          </label>

          <label className="form-field">
            <span>
              Loại địa điểm <abbr title="Bắt buộc">*</abbr>
            </span>
            <select
              className="field-select"
              value={values.nodeType}
              disabled={submitting}
              onChange={(e) =>
                setField('nodeType', e.target.value as NodeType | '')
              }
            >
              <option value="">— Chọn loại địa điểm —</option>
              {NODE_TYPES.map((type) => (
                <option key={type} value={type}>
                  {NODE_TYPE_LABELS[type]}
                </option>
              ))}
            </select>
            {fieldErrors.nodeType && (
              <span className="field-error">{fieldErrors.nodeType}</span>
            )}
          </label>
        </div>

        <label className="form-field">
          <span>
            Tên địa điểm <abbr title="Bắt buộc">*</abbr>
          </span>
          <input
            type="text"
            className="field-input"
            maxLength={200}
            value={values.name}
            disabled={submitting}
            onChange={(e) => setField('name', e.target.value)}
            placeholder="Ví dụ: KCN Quế Võ I"
          />
          {fieldErrors.name && (
            <span className="field-error">{fieldErrors.name}</span>
          )}
        </label>

        <div className="form-grid-2">
          <label className="form-field">
            <span>Tỉnh / Thành phố</span>
            <input
              type="text"
              className="field-input"
              maxLength={100}
              value={values.province}
              disabled={submitting}
              onChange={(e) => setField('province', e.target.value)}
              placeholder="Ví dụ: Bắc Ninh"
            />
            {fieldErrors.province && (
              <span className="field-error">{fieldErrors.province}</span>
            )}
          </label>

          <label className="form-field">
            <span>Địa chỉ chi tiết</span>
            <input
              type="text"
              className="field-input"
              maxLength={500}
              value={values.address}
              disabled={submitting}
              onChange={(e) => setField('address', e.target.value)}
              placeholder="Địa chỉ ghi nhận theo nguồn"
            />
            {fieldErrors.address && (
              <span className="field-error">{fieldErrors.address}</span>
            )}
          </label>
        </div>

        <div className="form-grid-2">
          <label className="form-field">
            <span>
              Vĩ độ (Latitude, WGS84) <abbr title="Bắt buộc">*</abbr>
            </span>
            <input
              type="number"
              step="any"
              className="field-input"
              value={values.latitude}
              disabled={submitting}
              onChange={(e) => setField('latitude', e.target.value)}
              placeholder="-90 đến 90"
            />
            {fieldErrors.latitude && (
              <span className="field-error">{fieldErrors.latitude}</span>
            )}
          </label>

          <label className="form-field">
            <span>
              Kinh độ (Longitude, WGS84) <abbr title="Bắt buộc">*</abbr>
            </span>
            <input
              type="number"
              step="any"
              className="field-input"
              value={values.longitude}
              disabled={submitting}
              onChange={(e) => setField('longitude', e.target.value)}
              placeholder="-180 đến 180"
            />
            {fieldErrors.longitude && (
              <span className="field-error">{fieldErrors.longitude}</span>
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
              placeholder="Tên đơn vị / tài liệu / bộ kịch bản"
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

        <label className="checkbox-field">
          <input
            type="checkbox"
            checked={values.isActive}
            disabled={submitting}
            onChange={(e) => setField('isActive', e.target.checked)}
          />
          <span>
            Kích hoạt bản ghi danh mục (<code>isActive</code> — khác với trạng
            thái xác minh <code>logistics_ready</code>)
          </span>
        </label>
      </form>
    </ModalDialog>
  )
}
