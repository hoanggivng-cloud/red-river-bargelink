/** Formats an integer VND decimal string without converting to JS Number. */
export function formatVndString(amountVnd: string): string {
  const trimmed = amountVnd.trim()
  if (!/^\d+$/.test(trimmed)) return amountVnd
  const normalized = trimmed.replace(/^0+(?=\d)/, '')
  const grouped = normalized.replace(/\B(?=(\d{3})+(?!\d))/g, '.')
  return `${grouped} VND`
}

export function formatNullableMetric(
  value: number | null,
  unit: string,
): string {
  if (value === null || value === undefined) {
    return 'Chưa có dữ liệu'
  }
  return `${value} ${unit}`
}

export function formatCoordinates(latitude: number, longitude: number): string {
  return `${latitude.toFixed(6)}, ${longitude.toFixed(6)}`
}

export function formatDateTimeVn(isoString: string | null): string {
  if (!isoString) return 'Chưa ghi nhận'
  const date = new Date(isoString)
  if (Number.isNaN(date.getTime())) return isoString
  return new Intl.DateTimeFormat('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date)
}

/** Converts an ISO-8601 timestamp into YYYY-MM-DDTHH:mm in Asia/Ho_Chi_Minh for <input type="datetime-local">. */
export function isoToDatetimeLocalVn(isoString: string | null): string {
  if (!isoString) return ''
  const date = new Date(isoString)
  if (Number.isNaN(date.getTime())) return ''
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(date)

  const get = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)?.value ?? '00'
  const hour = get('hour') === '24' ? '00' : get('hour')
  return `${get('year')}-${get('month')}-${get('day')}T${hour}:${get('minute')}`
}

/** Converts <input type="datetime-local"> value (assumed Asia/Ho_Chi_Minh +07:00) into strict UTC ISO-8601. */
export function datetimeLocalVnToIso(localValue: string): string | null {
  const trimmed = localValue.trim()
  if (!trimmed) return null
  const match = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(
    trimmed,
  )
  if (!match) return null
  const seconds = match[4] ?? '00'
  const isoWithOffset = `${match[1]}T${match[2]}:${match[3]}:${seconds}+07:00`
  const parsed = new Date(isoWithOffset)
  if (Number.isNaN(parsed.getTime())) return null
  return parsed.toISOString()
}

export function isValidHttpUrl(value: string): boolean {
  try {
    const parsed = new URL(value)
    return parsed.protocol === 'http:' || parsed.protocol === 'https:'
  } catch {
    return false
  }
}

/**
 * Formats an entity UUID (Plan, Shipment, BargeTrip) without prefix collisions (`00000000`).
 * Concise domain IDs (e.g. `SYN_KCN001_20`, `SYN_J1`) are returned verbatim.
 */
export function formatShortEntityId(entityId: string): string {
  const trimmed = entityId.trim()
  if (trimmed.length < 24 || !trimmed.includes('-')) return trimmed
  const head = trimmed.slice(0, 4)
  const tail = trimmed.slice(-4)
  return head === '0000' ? `#…${tail}` : `${head}…${tail}`
}
