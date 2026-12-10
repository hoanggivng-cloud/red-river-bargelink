import type {
  EirTravelDataStatus,
  EirTravelEventType,
  EirTravelRequestRecord,
  EirTravelSeason,
  EirTravelSummary,
  EirTravelTimeRequest,
  EirTravelTimeResponse,
} from '../types/eirTravelTime'
import { OCR_TRAVEL_TIME_CONTRACT_VERSION } from '../types/eirTravelTime'
import { parseStrictUtcTimestamp } from './eirValidation'
import { isoToDatetimeLocalVn } from './formatters'

export type EirTravelTimeFilters = {
  originNode: string
  destNode: string
  mode: string
  season: string
  dataStatus: string
  fromDate: string
  toDate: string
}

type ExampleSample = {
  key: string
  container_number: string
  origin_node: string
  dest_node: string
  mode: EirTravelTimeResponse['pairs'][number]['mode']
  season: EirTravelSeason
  data_status: EirTravelDataStatus
  depart_utc: string
  arrive_utc: string
  arrivalDateVn: string
  travel_hours: number
}

type ExampleStatistics = {
  kind: 'ready'
  version: typeof OCR_TRAVEL_TIME_CONTRACT_VERSION
  counts: EirTravelTimeResponse['counts']
  exclusions: EirTravelTimeResponse['excluded']
  samples: ExampleSample[]
  groups: Array<EirTravelSummary & { sampleCount?: number }>
}

type InvalidExample = { kind: 'invalid'; message: string }

function invalid(message: string): InvalidExample {
  return { kind: 'invalid', message }
}

function tupleKey(values: unknown[]): string {
  return JSON.stringify(values)
}

/** Returns the only legal origin/destination event pair class for OCR 0.3. */
export function travelEventPairKind(
  origin: EirTravelEventType,
  destination: EirTravelEventType,
): 'GATE' | 'BERTH' | null {
  if (origin === 'GATE_OUT' && destination === 'GATE_IN') return 'GATE'
  if (origin === 'BARGE_LOAD' && destination === 'BARGE_DISCHARGE') return 'BERTH'
  return null
}

function expectedMode(origin: EirTravelRequestRecord): EirTravelTimeResponse['pairs'][number]['mode'] {
  if (origin.transaction_type === 'BARGE_LOAD') return 'BARGE'
  if (origin.vehicle_mode === 'barge') return 'BARGE'
  if (origin.vehicle_mode === 'truck') return 'TRUCK'
  return 'UNKNOWN'
}

function expectedNode(record: EirTravelRequestRecord, kind: 'GATE' | 'BERTH'): string {
  return `${record.issuer_code}_${kind}`
}

function expectedDataStatus(a: EirTravelDataStatus, b: EirTravelDataStatus): EirTravelDataStatus {
  const weakestFirst: EirTravelDataStatus[] = ['SYNTHETIC', 'CANDIDATE', 'VERIFIED']
  return weakestFirst[Math.min(weakestFirst.indexOf(a), weakestFirst.indexOf(b))]
}

export function eirTravelTimeGroupKey(pair: Pick<EirTravelTimeResponse['pairs'][number],
  'origin_node' | 'dest_node' | 'mode' | 'season' | 'data_status'>): string {
  return tupleKey([pair.origin_node, pair.dest_node, pair.mode, pair.season, pair.data_status])
}

function validRequest(request: EirTravelTimeRequest): boolean {
  if (!request || !Array.isArray(request.records)) return false
  if (request.rules && (
    (request.rules.min_hours !== undefined && !Number.isFinite(request.rules.min_hours)) ||
    (request.rules.max_hours !== undefined && !Number.isFinite(request.rules.max_hours)) ||
    (request.rules.min_samples !== undefined && !Number.isInteger(request.rules.min_samples)) ||
    (request.rules.min_hours !== undefined && request.rules.min_hours < 0) ||
    (request.rules.max_hours !== undefined && request.rules.max_hours <= 0) ||
    (request.rules.min_samples !== undefined && request.rules.min_samples < 1) ||
    (request.rules.min_hours !== undefined && request.rules.max_hours !== undefined && request.rules.min_hours > request.rules.max_hours)
  )) return false
  const recordIds = new Set<string>()
  return request.records.every((record) => {
    if (!record || typeof record.record_id !== 'string' || !record.record_id || recordIds.has(record.record_id)) return false
    recordIds.add(record.record_id)
    return typeof record.container_number === 'string' &&
      typeof record.issuer_code === 'string' &&
      ['pending', 'confirmed', 'rejected'].includes(record.status) &&
      ['GATE_OUT', 'GATE_IN', 'BARGE_LOAD', 'BARGE_DISCHARGE'].includes(record.transaction_type) &&
      (record.vehicle_mode === undefined || ['barge', 'truck', 'unknown'].includes(record.vehicle_mode)) &&
      ['SYNTHETIC', 'CANDIDATE', 'VERIFIED'].includes(record.data_status) &&
      (record.season === undefined || record.season === null || record.season === 'DRY' || record.season === 'FLOOD') &&
      typeof record.event_time_utc === 'string' && Boolean(parseStrictUtcTimestamp(record.event_time_utc))
  })
}

/** Validates and displays the bundled OCR 0.3 demo response without recomputing or converting it. */
export function prepareEirTravelTimeExample(
  request: EirTravelTimeRequest,
  response: EirTravelTimeResponse,
): ExampleStatistics | InvalidExample {
  if (!validRequest(request)) return invalid('Yêu cầu F10 không đúng cấu trúc OCR 0.3 hoặc có dữ liệu trùng/không hợp lệ.')
  if (!response || response.contract_version !== OCR_TRAVEL_TIME_CONTRACT_VERSION) {
    return invalid('Phiên bản kết quả F10 không phải OCR 0.3-proposed.')
  }
  if (!response.counts || !Array.isArray(response.pairs) || !Array.isArray(response.excluded) || !Array.isArray(response.summary)) {
    return invalid('Kết quả F10 thiếu trường bắt buộc của OCR 0.3.')
  }

  const records = new Map(request.records.map((row) => [row.record_id, row]))
  const handledRecords = new Set<string>()
  const samples: ExampleSample[] = []
  const expectedGroups = new Map<string, number>()

  for (const item of response.excluded) {
    if (!item || !records.has(item.record_id) || handledRecords.has(item.record_id)) {
      return invalid('Danh sách bản ghi bị loại thiếu đối chiếu hoặc có bản ghi trùng.')
    }
    handledRecords.add(item.record_id)
  }

  for (const pair of response.pairs) {
    if (!pair || !Number.isFinite(pair.travel_hours) || pair.travel_hours < 0 ||
        !parseStrictUtcTimestamp(pair.depart_utc) || !parseStrictUtcTimestamp(pair.arrive_utc) ||
        pair.arrive_utc < pair.depart_utc) {
      return invalid('Cặp F10 có thời gian hoặc trường bắt buộc không hợp lệ.')
    }
    const origin = records.get(pair.origin_record_id)
    const destination = records.get(pair.dest_record_id)
    if (!origin || !destination) return invalid('Thiếu bản ghi nguồn cho cặp thời gian OCR 0.3.')
    const kind = travelEventPairKind(origin.transaction_type, destination.transaction_type)
    if (!kind || origin.status !== 'confirmed' || destination.status !== 'confirmed' ||
        origin.record_id === destination.record_id ||
        handledRecords.has(origin.record_id) || handledRecords.has(destination.record_id)) {
      return invalid('Cặp F10 không đúng loại sự kiện hoặc dùng bản ghi chưa xác nhận/trùng.')
    }
    if (origin.container_number !== pair.container_number || destination.container_number !== pair.container_number ||
        origin.event_time_utc !== pair.depart_utc || destination.event_time_utc !== pair.arrive_utc ||
        pair.origin_node !== expectedNode(origin, kind) || pair.dest_node !== expectedNode(destination, kind) ||
        pair.mode !== expectedMode(origin) ||
        pair.season !== (destination.season ?? origin.season ?? null) ||
        pair.data_status !== expectedDataStatus(origin.data_status, destination.data_status)) {
      return invalid('Cặp F10 không khớp với sự kiện, node, mode, timestamp hoặc provenance nguồn.')
    }
    handledRecords.add(origin.record_id)
    handledRecords.add(destination.record_id)
    samples.push({
      key: pair.dest_record_id,
      container_number: pair.container_number,
      origin_node: pair.origin_node,
      dest_node: pair.dest_node,
      mode: pair.mode,
      season: pair.season,
      data_status: pair.data_status,
      depart_utc: pair.depart_utc,
      arrive_utc: pair.arrive_utc,
      arrivalDateVn: isoToDatetimeLocalVn(pair.arrive_utc).slice(0, 10),
      travel_hours: pair.travel_hours,
    })
    const key = eirTravelTimeGroupKey(pair)
    expectedGroups.set(key, (expectedGroups.get(key) ?? 0) + 1)
  }

  const counts = response.counts
  const confirmedCount = request.records.filter((row) => row.status === 'confirmed').length
  if (![counts.received, counts.confirmed, counts.not_confirmed, counts.paired, counts.excluded].every(Number.isInteger) ||
      records.size !== counts.received || handledRecords.size !== counts.received ||
      counts.confirmed !== confirmedCount || counts.not_confirmed !== counts.received - confirmedCount ||
      counts.paired !== samples.length || counts.excluded !== response.excluded.length) {
    return invalid('Số bản ghi và cặp F10 không khớp với phần tổng hợp OCR 0.3.')
  }

  const groups: ExampleStatistics['groups'] = []
  for (const row of response.summary) {
    if (!row || !Number.isInteger(row.n) || row.n < 0 || typeof row.insufficient_data !== 'boolean') {
      return invalid('Nhóm tổng hợp F10 thiếu trường hoặc giá trị không hợp lệ.')
    }
    const key = eirTravelTimeGroupKey(row)
    if (expectedGroups.get(key) !== row.n) return invalid('Nhóm F10 không khớp đủ node, mode, season, data_status và số cặp.')
    expectedGroups.delete(key)
    groups.push({ ...row })
  }
  if (expectedGroups.size > 0) return invalid('Kết quả F10 thiếu nhóm của một hay nhiều cặp thời gian.')

  return {
    kind: 'ready',
    version: OCR_TRAVEL_TIME_CONTRACT_VERSION,
    counts,
    exclusions: response.excluded.map((row) => ({ ...row })),
    samples,
    groups,
  }
}

export function filterEirTravelTimeExample(example: ExampleStatistics, filters: EirTravelTimeFilters) {
  const invalidRange = Boolean(filters.fromDate && filters.toDate && filters.fromDate > filters.toDate)
  const samples = invalidRange ? [] : example.samples.filter((sample) =>
    (!filters.originNode || sample.origin_node === filters.originNode) &&
    (!filters.destNode || sample.dest_node === filters.destNode) &&
    (!filters.mode || sample.mode === filters.mode) &&
    (!filters.season || sample.season === filters.season) &&
    (!filters.dataStatus || sample.data_status === filters.dataStatus) &&
    (!filters.fromDate || sample.arrivalDateVn >= filters.fromDate) &&
    (!filters.toDate || sample.arrivalDateVn <= filters.toDate),
  )
  const counts = new Map<string, number>()
  for (const sample of samples) {
    const key = eirTravelTimeGroupKey(sample)
    counts.set(key, (counts.get(key) ?? 0) + 1)
  }
  const groups = example.groups.flatMap((group) => {
    const sampleCount = counts.get(eirTravelTimeGroupKey(group))
    return sampleCount === undefined ? [] : [{ ...group, sampleCount }]
  })
  return { samples, groups, invalidRange }
}
