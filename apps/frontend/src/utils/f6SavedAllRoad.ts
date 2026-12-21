import type { SavedAllRoadResponse } from '../api/savedAllRoad'
import type { F6PlanResultBundle, PlanDetailRecord } from '../types/planning'
import { savedAllRoadView } from './savedAllRoadView'

export function buildF6SavedAllRoad(
  response: SavedAllRoadResponse,
  plan: PlanDetailRecord,
  milp: F6PlanResultBundle,
): F6PlanResultBundle {
  // Apply the same plan, snapshot, input and calculator checks used in F7.
  savedAllRoadView(response, plan)
  const comparison = response.result!.comparison.all_road
  const bindings = (plan.inputSnapshot.uuidBindings as { shipments?: Record<string, unknown> } | undefined)?.shipments
  const byShipment = new Map<string, { cost: string; co2: string }>()
  let totalCost = 0n
  let totalCo2 = 0
  for (const row of comparison.assignments) {
    const id = bindings && Object.hasOwn(bindings, row.shipment_id) ? bindings[row.shipment_id] : null
    const cost = row.assignment_cost_vnd
    const co2 = row.co2e_kg
    if (row.option !== 'ROAD' || row.trip_id !== null || typeof id !== 'string' ||
        byShipment.has(id.toLowerCase()) || typeof cost !== 'string' || !/^\d+$/.test(cost) ||
        typeof co2 !== 'string' || !/^\d+(?:\.\d+)?$/.test(co2) || !Number.isFinite(Number(co2))) {
      throw Error('Phân bổ ALL_ROAD thiếu dữ liệu hoặc không khớp lô trong snapshot.')
    }
    byShipment.set(id.toLowerCase(), { cost, co2 })
    totalCost += BigInt(cost)
    totalCo2 += Number(co2)
  }
  const metrics = comparison.metrics
  if (milp.planId !== plan.id || byShipment.size !== milp.allocations.length ||
      totalCost.toString() !== metrics.total_cost_vnd ||
      !Number.isFinite(Number(metrics.total_co2e_kg)) ||
      Math.abs(totalCo2 - Number(metrics.total_co2e_kg)) > 1e-6) {
    throw Error('Tổng đối chứng hoặc số lô không khớp cache ALL_ROAD.')
  }
  const allocations = milp.allocations.map(row => {
    const value = byShipment.get(row.shipmentId.toLowerCase())
    if (!value || row.shipmentMatchSource !== 'plan_input_snapshot') {
      throw Error('Không ghép được lô ALL_ROAD với snapshot đã lưu.')
    }
    byShipment.delete(row.shipmentId.toLowerCase())
    return {
      ...row,
      mode: 'truck' as const,
      intermediateNode: null,
      bargeTripId: null,
      bargeTripSummary: null,
      routeId: null,
      routeSummary: null,
      missProbability: null,
      costVnd: value.cost,
      co2eKg: value.co2,
    }
  })
  return {
    ...milp,
    allocations,
    totalCostVnd: metrics.total_cost_vnd,
    totalCo2eKg: metrics.total_co2e_kg,
    solverStatus: null,
    solverVersion: null,
    terminationReason: null,
    diagnosticSummary: null,
    validatorViolationsCount: null,
  }
}
