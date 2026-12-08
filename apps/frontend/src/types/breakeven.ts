import type { DataLabel, FeeBasis } from './catalog'

/** Proposed D3 statuses from docs/api/optimizer-contract-decisions.md (pending TV1 sign-off). */
export const BREAKEVEN_STATUSES = [
  'OK',
  'NO_BREAKEVEN',
  'INSUFFICIENT_DATA',
  'BARGE_RISK_INFEASIBLE',
  'BARGE_CAPACITY_INFEASIBLE',
] as const

export type BreakevenStatus = (typeof BREAKEVEN_STATUSES)[number]

/**
 * D11 fee applicability scope. Mapping of real fees into COMMON / ROAD / MULTIMODAL
 * is PENDING TV2 verification against real tariff schedules.
 */
export type BreakevenAppliesTo = 'ROAD' | 'MULTIMODAL' | 'COMMON' | 'PENDING'

export type ContainerProfile = '20ft' | '40ft' | 'mixed'
export type FixtureContainerScope = ContainerProfile | 'all'
export type BreakevenExecutionMode = 'input_check' | 'fixture_preview'

/** Proposed D11 itemized fee structure. */
export type BreakevenFeeItem = {
  item_id: string
  label: string
  applies_to: BreakevenAppliesTo
  basis: FeeBasis
  amount_vnd: string
  status: string
  container_type: '20ft' | '40ft' | 'all'
  source_id: string
}

/** Proposed D2/D3/D8/D9/D10 breakeven response contract (draft) + UI fixture metadata. */
export type BreakevenResponse = {
  contract_version: string
  data_status: DataLabel
  status: BreakevenStatus
  road_total_vnd: string | null
  multimodal_total_vnd: string | null
  breakeven_point: string | null
  breakeven_p_star: string | null
  p_star_confirmed?: boolean
  interpretation: string
  breakdown: BreakevenFeeItem[]
  missing_items: string[]
  fixture_container_scope?: FixtureContainerScope
  fixture_container_label?: string
  cost_scope_label?: string
}

export type MockBreakevenScenarioKey =
  | BreakevenStatus
  | 'HTTP_502_UNAVAILABLE'
  | 'HTTP_504_TIMEOUT'
