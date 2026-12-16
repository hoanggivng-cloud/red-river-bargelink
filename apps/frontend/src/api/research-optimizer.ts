import { apiPost } from './client'

export type ResearchObjective = 'cheapest' | 'balanced' | 'green'

export type ResearchF5Assignment = {
  shipment_id: string
  option: 'ROAD' | 'MULTIMODAL'
  trip_id: string | null
  assignment_cost_vnd: string
  co2e_kg: string
  miss_probability: string | null
}

export type ResearchF5Response = {
  contract_version: string
  input_schema_version: string
  optimization_mode: ResearchObjective
  objective_params: Record<string, number>
  solve_status: 'OPTIMAL' | 'INFEASIBLE' | 'TIMEOUT'
  pipeline_status: 'COMPLETE' | 'NO_PLAN'
  total_cost_vnd: string | null
  total_kgco2e: string | null
  assignments: ResearchF5Assignment[]
}

export type ResearchF4Response = {
  contract_version: string
  status: string
  data_status: 'synthetic' | 'estimated' | 'real'
  recommendation: string | null
  road_cost_vnd: string | null
  multimodal_cost_vnd: string | null
  delta_vnd: string | null
  breakeven_containers_continuous: { ratio: string; ratio_decimal: string } | null
  breakeven_min_containers: number | null
}

export function solveResearchF5(input: {
  optimization_mode: ResearchObjective
  epsilon_kgco2e?: number
  delta_vnd?: number
}): Promise<ResearchF5Response> {
  return apiPost(
    '/optimizer-research/f5/solve',
    input,
    undefined,
    65_000,
  )
}

export function calculateResearchF4(): Promise<ResearchF4Response> {
  return apiPost('/optimizer-research/f4/breakeven', {}, undefined, 20_000)
}
