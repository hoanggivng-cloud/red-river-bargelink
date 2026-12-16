import type mockRequest from '../data/mockEirTravelRequest.json'
import type mockResponse from '../data/mockEirTravelResponse.json'
import { parseStrictUtcTimestamp } from './eirValidation'
import { isoToDatetimeLocalVn } from './formatters'

/**
 * Travel-time contract of the bundled TV3 example (docs/api/ocr-contract.md, v0.3-proposed,
 * pending TV5 approval). It replaces v0.2-proposed and is not backward compatible, so a v0.2
 * example is rejected instead of being reinterpreted. The F3 extract types keep their own version.
 */
export const OCR_TRAVEL_TIME_CONTRACT_VERSION = '0.3-proposed' as const

/**
 * The contract pairs gate events with gate events and barge load with barge discharge; the node
 * is the issuer plus the event's node kind (`*_GATE` or `*_BERTH`). A berth leg is always BARGE.
 */
const MEASUREMENT_BOUNDARIES = {
  GATE_TO_GATE: { origin: 'GATE_OUT', destination: 'GATE_IN', nodeKind: 'GATE', modes: ['TRUCK', 'BARGE', 'UNKNOWN'] },
  BERTH_TO_BERTH: { origin: 'BARGE_LOAD', destination: 'BARGE_DISCHARGE', nodeKind: 'BERTH', modes: ['BARGE'] },
} as const

export type EirMeasurementBoundary = keyof typeof MEASUREMENT_BOUNDARIES

type ExamplePair = Omit<(typeof mockResponse.pairs)[number], 'season'> & { season?: string | null }
type ExampleGroup = Omit<(typeof mockResponse.summary)[number], 'season'> & { season?: string | null }
type ExampleResponse = Omit<typeof mockResponse, 'pairs' | 'summary'> & {
  pairs: ExamplePair[]
  summary: ExampleGroup[]
}

export type EirTravelTimeFilters = {
  port: string
  season: string
  fromDate: string
  toDate: string
}

type ExampleSample = {
  key: string
  originNode: string
  /** Destination node of the leg (`*_GATE` or `*_BERTH`), as reported by TV3. */
  port: string
  mode: string
  boundary: EirMeasurementBoundary
  season: string | null
  arrivalUtc: string
  arrivalDateVn: string
  hours: number
}

type ExampleGroupStatistics = {
  originNode: string
  port: string
  mode: string
  boundary: EirMeasurementBoundary
  season: string | null
  n: number
  insufficientData: boolean
}

type ExampleStatistics = {
  kind: 'ready'
  version: string
  counts: typeof mockResponse.counts
  exclusions: string[]
  samples: ExampleSample[]
  groups: ExampleGroupStatistics[]
}

type InvalidExample = { kind: 'invalid'; message: string }

function invalid(message: string): InvalidExample {
  return { kind: 'invalid', message }
}

function groupKey(originNode: string, port: string, mode: string, season: string | null | undefined): string {
  return JSON.stringify([originNode, port, mode, season ?? null])
}

function boundaryOf(originEvent: string, destinationEvent: string): EirMeasurementBoundary | null {
  for (const [boundary, rule] of Object.entries(MEASUREMENT_BOUNDARIES)) {
    if (rule.origin === originEvent && rule.destination === destinationEvent) return boundary as EirMeasurementBoundary
  }
  return null
}

function nodeOf(issuer: string, boundary: EirMeasurementBoundary): string {
  return `${issuer}_${MEASUREMENT_BOUNDARIES[boundary].nodeKind}`
}

function modeMatches(boundary: EirMeasurementBoundary, mode: string): boolean {
  return (MEASUREMENT_BOUNDARIES[boundary].modes as readonly string[]).includes(mode)
}

/** Verifies the bundled TV3 Mock example. The supplied pairings and statistics are kept as-is. */
export function prepareEirTravelTimeExample(
  request: typeof mockRequest,
  response: ExampleResponse,
): ExampleStatistics | InvalidExample {
  if (response.contract_version !== OCR_TRAVEL_TIME_CONTRACT_VERSION) {
    return invalid('Phiên bản ví dụ thống kê khác phiên bản OCR của TV3.')
  }
  const records = new Map(request.records.map((row) => [row.record_id, row]))
  if (records.size !== request.records.length) return invalid('Ví dụ chứa mã bản ghi EIR trùng nhau.')
  if (request.records.some((row) => row.data_status !== 'SYNTHETIC') ||
      response.pairs.some((pair) => pair.data_status !== 'SYNTHETIC') ||
      response.summary.some((row) => row.data_status !== 'SYNTHETIC')) {
    return invalid('Ví dụ F10 trong Mock Mode chỉ tiếp nhận dữ liệu synthetic của TV3.')
  }
  if (request.records.some((row) => typeof row.event_time_utc !== 'string' || !parseStrictUtcTimestamp(row.event_time_utc))) {
    return invalid('Ví dụ chứa bản ghi EIR thiếu thời điểm hoặc có timestamp không hợp lệ.')
  }

  const handledRecords = new Set<string>()
  for (const item of response.excluded) {
    if (!records.has(item.record_id) || handledRecords.has(item.record_id)) {
      return invalid('Danh sách bản ghi bị loại thiếu đối chiếu hoặc có bản ghi trùng.')
    }
    handledRecords.add(item.record_id)
  }

  const samples: ExampleSample[] = []
  const groupCounts = new Map<string, number>()
  for (const pair of response.pairs) {
    const origin = records.get(pair.origin_record_id)
    const destination = records.get(pair.dest_record_id)
    if (!origin || !destination) return invalid('Thiếu chứng từ đối ứng cho cặp EIR của ví dụ.')
    if (origin.status !== 'confirmed' || destination.status !== 'confirmed') {
      return invalid('Ví dụ ghép cặp với bản ghi EIR chưa xác nhận.')
    }
    if (origin === destination || handledRecords.has(origin.record_id) || handledRecords.has(destination.record_id)) {
      return invalid('Bản ghi EIR bị dùng trùng trong kết quả ghép cặp của ví dụ.')
    }
    if (!Number.isFinite(pair.travel_hours) || pair.travel_hours < 0 || pair.arrive_utc < pair.depart_utc) {
      return invalid('Ví dụ có thời gian vận chuyển âm hoặc không hợp lệ.')
    }
    const boundary = boundaryOf(origin.transaction_type, destination.transaction_type)
    if (!boundary || !modeMatches(boundary, pair.mode) ||
        pair.origin_node !== nodeOf(origin.issuer_code, boundary) || pair.dest_node !== nodeOf(destination.issuer_code, boundary)) {
      return invalid('Cặp EIR của ví dụ trộn sự kiện cổng và bến, hoặc node/phương thức không khớp sự kiện nguồn.')
    }
    if (origin.container_number !== pair.container_number || destination.container_number !== pair.container_number ||
        origin.event_time_utc !== pair.depart_utc || destination.event_time_utc !== pair.arrive_utc) {
      return invalid('Cặp EIR của ví dụ không khớp với định danh, sự kiện hoặc timestamp nguồn.')
    }
    handledRecords.add(origin.record_id)
    handledRecords.add(destination.record_id)
    samples.push({
      key: destination.record_id,
      originNode: pair.origin_node,
      port: pair.dest_node,
      mode: pair.mode,
      boundary,
      season: pair.season ?? null,
      arrivalUtc: pair.arrive_utc,
      arrivalDateVn: isoToDatetimeLocalVn(pair.arrive_utc).slice(0, 10),
      hours: pair.travel_hours,
    })
    const key = groupKey(pair.origin_node, pair.dest_node, pair.mode, pair.season)
    groupCounts.set(key, (groupCounts.get(key) ?? 0) + 1)
  }

  const { counts } = response
  const confirmedCount = request.records.filter((row) => row.status === 'confirmed').length
  if (records.size !== counts.received || handledRecords.size !== counts.received || counts.confirmed !== confirmedCount ||
      counts.not_confirmed !== counts.received - confirmedCount || counts.paired !== samples.length ||
      counts.excluded !== response.excluded.length) {
    return invalid('Số bản ghi và cặp EIR không khớp với tổng hợp của TV3.')
  }

  const groups: ExampleGroupStatistics[] = []
  for (const row of response.summary) {
    const key = groupKey(row.origin_node, row.dest_node, row.mode, row.season)
    const sample = samples.find((item) => groupKey(item.originNode, item.port, item.mode, item.season) === key)
    if (!sample || groupCounts.get(key) !== row.n) return invalid('Số mẫu của nhóm tuyến và mùa không khớp với các cặp EIR.')
    groupCounts.delete(key)
    groups.push({
      originNode: row.origin_node,
      port: row.dest_node,
      mode: row.mode,
      boundary: sample.boundary,
      season: row.season ?? null,
      n: row.n,
      insufficientData: row.insufficient_data,
    })
  }
  if (groupCounts.size > 0) return invalid('Ví dụ thiếu nhóm thống kê của các cặp EIR đã cung cấp.')

  return { kind: 'ready', version: response.contract_version, counts, exclusions: response.excluded.map((row) => row.reason), samples, groups }
}

export function filterEirTravelTimeExample(example: ExampleStatistics, filters: EirTravelTimeFilters) {
  const invalidRange = Boolean(filters.fromDate && filters.toDate && filters.fromDate > filters.toDate)
  const samples = invalidRange ? [] : example.samples.filter((sample) =>
    (!filters.port || sample.port === filters.port) &&
    (!filters.season || sample.season === filters.season) &&
    (!filters.fromDate || sample.arrivalDateVn >= filters.fromDate) &&
    (!filters.toDate || sample.arrivalDateVn <= filters.toDate),
  )
  const counts = new Map<string, number>()
  for (const sample of samples) {
    const key = groupKey(sample.originNode, sample.port, sample.mode, sample.season)
    counts.set(key, (counts.get(key) ?? 0) + 1)
  }
  const groups = example.groups.flatMap((group) => {
    const sampleCount = counts.get(groupKey(group.originNode, group.port, group.mode, group.season))
    return sampleCount === undefined ? [] : [{ ...group, sampleCount }]
  })
  return { samples, groups, invalidRange }
}
