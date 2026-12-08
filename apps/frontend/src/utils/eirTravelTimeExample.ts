import type mockRequest from '../data/mockEirTravelRequest.json'
import type mockResponse from '../data/mockEirTravelResponse.json'
import { OCR_CONTRACT_VERSION } from '../types/eir'
import { parseStrictUtcTimestamp } from './eirValidation'
import { isoToDatetimeLocalVn } from './formatters'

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
  port: string
  season: string | null
  arrivalUtc: string
  arrivalDateVn: string
  hours: number
}

type ExampleStatistics = {
  kind: 'ready'
  version: string
  counts: typeof mockResponse.counts
  exclusions: string[]
  samples: ExampleSample[]
  groups: Array<{ port: string; season: string | null; n: number; insufficientData: boolean }>
}

type InvalidExample = { kind: 'invalid'; message: string }

function invalid(message: string): InvalidExample {
  return { kind: 'invalid', message }
}

function groupKey(port: string, season: string | null | undefined): string {
  return JSON.stringify([port, season ?? null])
}

/** Verifies the bundled TV3 Mock example. The supplied pairings and statistics are kept as-is. */
export function prepareEirTravelTimeExample(
  request: typeof mockRequest,
  response: ExampleResponse,
): ExampleStatistics | InvalidExample {
  if (response.contract_version !== OCR_CONTRACT_VERSION) {
    return invalid('Phiên bản ví dụ thống kê khác phiên bản OCR của TV3.')
  }
  const records = new Map(request.records.map((row) => [row.record_id, row]))
  if (records.size !== request.records.length) return invalid('Ví dụ chứa mã bản ghi EIR trùng nhau.')
  if (request.records.some((row) => row.data_label !== 'synthetic') ||
      response.pairs.some((pair) => pair.data_label !== 'synthetic') ||
      response.summary.some((row) => row.data_label !== 'synthetic')) {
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
    if (origin.transaction_type !== 'GATE_OUT' || destination.transaction_type !== 'GATE_IN' ||
        origin.issuer_code !== pair.origin_issuer || destination.issuer_code !== pair.dest_issuer ||
        origin.container_number !== pair.container_number || destination.container_number !== pair.container_number ||
        origin.event_time_utc !== pair.depart_utc || destination.event_time_utc !== pair.arrive_utc) {
      return invalid('Cặp EIR của ví dụ không khớp với định danh, sự kiện hoặc timestamp nguồn.')
    }
    handledRecords.add(origin.record_id)
    handledRecords.add(destination.record_id)
    samples.push({
      key: destination.record_id,
      port: pair.dest_issuer,
      season: pair.season ?? null,
      arrivalUtc: pair.arrive_utc,
      arrivalDateVn: isoToDatetimeLocalVn(pair.arrive_utc).slice(0, 10),
      hours: pair.travel_hours,
    })
    const key = groupKey(pair.dest_issuer, pair.season)
    groupCounts.set(key, (groupCounts.get(key) ?? 0) + 1)
  }

  const { counts } = response
  const confirmedCount = request.records.filter((row) => row.status === 'confirmed').length
  if (records.size !== counts.received || handledRecords.size !== counts.received || counts.confirmed !== confirmedCount ||
      counts.not_confirmed !== counts.received - confirmedCount || counts.paired !== samples.length ||
      counts.excluded !== response.excluded.length) {
    return invalid('Số bản ghi và cặp EIR không khớp với tổng hợp của TV3.')
  }

  const groups: ExampleStatistics['groups'] = []
  for (const row of response.summary) {
    const key = groupKey(row.dest_issuer, row.season)
    if (groupCounts.get(key) !== row.n) return invalid('Số mẫu của nhóm cảng và mùa không khớp với các cặp EIR.')
    groupCounts.delete(key)
    groups.push({ port: row.dest_issuer, season: row.season ?? null, n: row.n, insufficientData: row.insufficient_data })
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
    const key = groupKey(sample.port, sample.season)
    counts.set(key, (counts.get(key) ?? 0) + 1)
  }
  const groups = example.groups.flatMap((group) => {
    const sampleCount = counts.get(groupKey(group.port, group.season))
    return sampleCount === undefined ? [] : [{ ...group, sampleCount }]
  })
  return { samples, groups, invalidRange }
}
