import type { DataLabel } from '../types/catalog'
import {
  POSTGRES_INTEGER_MAX,
  type CreateShipmentInput,
} from '../types/shipments'
import { datetimeLocalVnToIso } from './formatters'

export type ShipmentFormValues = {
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

export type ShipmentFieldErrors = Partial<
  Record<keyof ShipmentFormValues | 'containerSum' | 'locationPair', string>
>

export const SAME_LOCATION_ERROR =
  'Điểm xuất phát và điểm đến phải khác nhau.'

/**
 * Live (pre-submit) check for the endpoint pair. Only fires once both IDs are
 * chosen; the Backend keeps its own authoritative distinct-endpoint rule.
 */
export function shipmentLocationPairError(
  originNodeId: string,
  destinationNodeId: string,
): string | null {
  return originNodeId &&
    destinationNodeId &&
    originNodeId === destinationNodeId
    ? SAME_LOCATION_ERROR
    : null
}

export function parseNonNegativeInt(raw: string): number | null {
  const trimmed = raw.trim()
  if (!/^\d+$/.test(trimmed)) return null
  const num = Number(trimmed)
  if (!Number.isSafeInteger(num) || num < 0 || num > POSTGRES_INTEGER_MAX) {
    return null
  }
  return num
}

export function validateShipmentForm(values: ShipmentFormValues): {
  errors: ShipmentFieldErrors
  parsed?: CreateShipmentInput
} {
  const errors: ShipmentFieldErrors = {}
  const referenceCode = values.referenceCode.trim()
  const sourceName = values.sourceName.trim()
  const sourceUrl = values.sourceUrl.trim()

  if (referenceCode.length > 100) {
    errors.referenceCode = 'Mã tham chiếu tối đa 100 ký tự.'
  }

  if (!values.originNodeId) errors.originNodeId = 'Vui lòng chọn điểm đi.'
  if (!values.destinationNodeId)
    errors.destinationNodeId = 'Vui lòng chọn điểm đến.'
  const pairError = shipmentLocationPairError(
    values.originNodeId,
    values.destinationNodeId,
  )
  if (pairError) errors.locationPair = pairError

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
