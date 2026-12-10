import { apiGet } from './client'
import type {
  Tv2ResearchRouteRecord,
  Tv2SourceInventoryRecord,
} from '../types/tv2-research'

export function listTv2SourceInventory(
  signal?: AbortSignal,
): Promise<Tv2SourceInventoryRecord[]> {
  return apiGet<Tv2SourceInventoryRecord[]>('/tv2/source-inventory', signal)
}

export function listTv2ResearchRoutes(
  signal?: AbortSignal,
): Promise<Tv2ResearchRouteRecord[]> {
  return apiGet<Tv2ResearchRouteRecord[]>('/tv2/research/routes', signal)
}
