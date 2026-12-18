import { apiGet, apiPost } from './client'
import type { TlcComparisonResponse } from '../components/comparison/ExperimentalCostComparison'

export type SavedAllRoadResponse = {
  planId: string; snapshotSha256: string | null; calculatorVersion: string
  status: 'MISSING_DATA' | 'DISABLED' | 'NOT_COMPUTED' | 'AVAILABLE'
  reasons: string[]; canCompute: boolean; createdAt?: string; responseSha256?: string
  result?: { plan_id: string; snapshot_sha256: string; context_sha256: string; input_sha256: string;
    calculator_version: string; implementation_sha256: string; comparison: TlcComparisonResponse['comparison'] & { cost_model_id: string } }
}
export const readSavedAllRoad = (id: string, signal?: AbortSignal) =>
  apiGet<SavedAllRoadResponse>(`/research-planning/plans/${encodeURIComponent(id)}/all-road`, signal)
export const computeSavedAllRoad = (id: string, signal?: AbortSignal) =>
  apiPost<SavedAllRoadResponse>(`/research-planning/plans/${encodeURIComponent(id)}/all-road`, {}, signal, 25000)
