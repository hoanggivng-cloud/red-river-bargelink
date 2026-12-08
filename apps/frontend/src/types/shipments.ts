import type { ImportIssue, ImportRowCounts } from '../api/client'
import type { DataLabel, RouteLocationSummary } from './catalog'

export const POSTGRES_INTEGER_MAX = 2_147_483_647

export type ShipmentRecord = {
  id: string
  referenceCode: string | null
  originNodeId: string
  destinationNodeId: string
  originNode: RouteLocationSummary
  destinationNode: RouteLocationSummary
  containers20ft: number
  containers40ft: number
  containerCount: number
  teuTotal: number
  readyAt: string
  cutoffAt: string
  dataLabel: DataLabel
  sourceName: string
  sourceUrl: string | null
  sourceRetrievedAt: string | null
  createdAt: string
  updatedAt: string
}

export type CreateShipmentInput = {
  referenceCode?: string | null
  originNodeId: string
  destinationNodeId: string
  containers20ft: number
  containers40ft: number
  readyAt: string
  cutoffAt: string
  dataLabel: DataLabel
  sourceName: string
  sourceUrl?: string | null
  sourceRetrievedAt?: string | null
}

export type UpdateShipmentInput = Partial<CreateShipmentInput>

export type ListShipmentsQuery = {
  page?: number
  limit?: number
  q?: string
  originNodeId?: string
  destinationNodeId?: string
  dataLabel?: DataLabel
}

export type ExcelImportSuccessResponse = {
  dryRun: boolean
  status: 'validated' | 'imported'
  rowCounts: ImportRowCounts
  totalRows: number
  errors: ImportIssue[]
}
