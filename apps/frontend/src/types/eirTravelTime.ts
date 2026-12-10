/** OCR 0.3-proposed travel-time wire contract used by the F10 demo only. */
export const OCR_TRAVEL_TIME_CONTRACT_VERSION = '0.3-proposed' as const

export const EIR_TRAVEL_EVENT_TYPES = [
  'GATE_OUT',
  'GATE_IN',
  'BARGE_LOAD',
  'BARGE_DISCHARGE',
] as const
export type EirTravelEventType = (typeof EIR_TRAVEL_EVENT_TYPES)[number]

export const EIR_TRAVEL_DATA_STATUSES = ['SYNTHETIC', 'CANDIDATE', 'VERIFIED'] as const
export type EirTravelDataStatus = (typeof EIR_TRAVEL_DATA_STATUSES)[number]

export const EIR_TRAVEL_SEASONS = ['DRY', 'FLOOD'] as const
export type EirTravelSeason = (typeof EIR_TRAVEL_SEASONS)[number] | null

export type EirTravelRequestRecord = {
  record_id: string
  status: 'pending' | 'confirmed' | 'rejected'
  container_number: string
  issuer_code: string
  transaction_type: EirTravelEventType
  event_time_utc: string
  vehicle_mode?: 'barge' | 'truck' | 'unknown'
  data_status: EirTravelDataStatus
  season?: EirTravelSeason
}

export type EirTravelTimeRequest = {
  records: EirTravelRequestRecord[]
  rules?: {
    min_hours?: number
    max_hours?: number
    min_samples?: number
  }
}

export type EirTravelTimePair = {
  container_number: string
  origin_record_id: string
  dest_record_id: string
  origin_node: string
  dest_node: string
  mode: 'BARGE' | 'TRUCK' | 'UNKNOWN'
  depart_utc: string
  arrive_utc: string
  travel_hours: number
  season: EirTravelSeason
  data_status: EirTravelDataStatus
}

export type EirTravelSummary = {
  origin_node: string
  dest_node: string
  mode: 'BARGE' | 'TRUCK' | 'UNKNOWN'
  season: EirTravelSeason
  data_status: EirTravelDataStatus
  n: number
  insufficient_data: boolean
  min_hours?: number | null
  mode_hours?: number | null
  max_hours?: number | null
  median_hours?: number | null
  p95_hours?: number | null
  histogram?: number[] | null
  histogram_edges?: number[] | null
}

export type EirTravelTimeResponse = {
  contract_version: typeof OCR_TRAVEL_TIME_CONTRACT_VERSION
  counts: {
    received: number
    confirmed: number
    not_confirmed: number
    paired: number
    excluded: number
  }
  pairs: EirTravelTimePair[]
  excluded: Array<{
    record_id: string
    reason:
      | 'NOT_CONFIRMED'
      | 'INVALID_CONTAINER'
      | 'DUPLICATE'
      | 'UNKNOWN_ISSUER'
      | 'NOT_APPLICABLE'
      | 'MISSING_COUNTERPART'
      | 'NEGATIVE_TIME'
      | 'OUT_OF_RANGE'
  }>
  summary: EirTravelSummary[]
}
