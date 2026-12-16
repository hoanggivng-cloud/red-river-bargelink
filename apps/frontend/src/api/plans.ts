import {
  ApiClientError,
  apiGet,
  buildQueryString,
  type PaginatedResponse,
} from './client'
import type {
  PlanAssignmentRecord,
  PlanDetailRecord,
  PlanStatus,
  PlanSummaryRecord,
} from '../types/planning'

export type ListPlansQuery = {
  page?: number
  limit?: number
  status?: PlanStatus
}

export type ListPlanAllocationsQuery = {
  page?: number
  limit?: number
}

/** Existing NestJS Read API: GET /api/v1/plans (apps/backend/src/plans/plans.controller.ts). */
export function listPlans(
  query: ListPlansQuery = {},
  signal?: AbortSignal,
): Promise<PaginatedResponse<PlanSummaryRecord>> {
  const qs = buildQueryString({
    page: query.page,
    limit: query.limit,
    status: query.status,
  })
  return apiGet<PaginatedResponse<PlanSummaryRecord>>(`/plans${qs}`, signal)
}

/** Existing NestJS Read API: GET /api/v1/plans/:id. */
export async function getPlanDetail(
  id: string,
  signal?: AbortSignal,
): Promise<PlanDetailRecord> {
  const plan = await apiGet<PlanDetailRecord>(
    `/plans/${encodeURIComponent(id)}`,
    signal,
  )
  if (
    typeof plan?.id !== 'string' ||
    plan.id.toLowerCase() !== id.toLowerCase() ||
    !Array.isArray(plan.assignments)
  ) {
    throw new ApiClientError({
      kind: 'response',
      message: 'Chi tiết Backend trả về sai Plan ID hoặc thiếu danh sách phân bổ.',
    })
  }
  return plan
}

/** Existing NestJS Read API: GET /api/v1/plans/:id/allocations. */
export function listPlanAllocations(
  id: string,
  query: ListPlanAllocationsQuery = {},
  signal?: AbortSignal,
): Promise<PaginatedResponse<PlanAssignmentRecord>> {
  const qs = buildQueryString({
    page: query.page,
    limit: query.limit,
  })
  return apiGet<PaginatedResponse<PlanAssignmentRecord>>(
    `/plans/${encodeURIComponent(id)}/allocations${qs}`,
    signal,
  )
}
