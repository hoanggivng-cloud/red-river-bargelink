import type { BadgeTone } from '../components/ui/StatusBadge'

export const NODE_TYPES = [
  'industrial_cluster',
  'icd',
  'seaport',
  'inland_port',
  'other',
] as const
export type NodeType = (typeof NODE_TYPES)[number]

export const TRANSPORT_MODES = ['road', 'waterway'] as const
export type TransportMode = (typeof TRANSPORT_MODES)[number]

export const FEE_KINDS = [
  'linehaul',
  'fixed_trip',
  'variable',
  'first_mile',
  'last_mile',
  'handling',
  'other',
] as const
export type FeeKind = (typeof FEE_KINDS)[number]

export const FEE_BASES = ['per_container', 'per_teu', 'per_trip'] as const
export type FeeBasis = (typeof FEE_BASES)[number]

export const DATA_LABELS = ['real', 'estimated', 'synthetic'] as const
export type DataLabel = (typeof DATA_LABELS)[number]

export type Tv2CoordinateProvenance = {
  sourceRecordId: string
  sourceArtifact: string
  sourceArtifactSha256: string
  sourceBranch: string
  sourceCommit: string
  sourceStatus: string
  coordinateRole: string
  sourceCoordinate: string
  sourceReference: string
  derivationMethod: string
  verificationMethod: string
  researchApprovalStatus: string
  researchApprovalDate: string
  ownerDecisionDate: string
  verificationStatus: string
  fieldVerified: boolean
  logisticsReady: boolean
  conditionCode: string | null
  useConditions: string
  limitations: string
}

export const NODE_TYPE_LABELS: Record<NodeType, string> = {
  industrial_cluster: 'Cụm KCN',
  icd: 'ICD (Cảng cạn)',
  seaport: 'Cảng biển',
  inland_port: 'Cảng thủy nội địa',
  other: 'Khác',
}

export const TRANSPORT_MODE_LABELS: Record<TransportMode, string> = {
  road: 'Đường bộ (Xe tải)',
  waterway: 'Đường thủy (Sà lan)',
}

export const FEE_KIND_LABELS: Record<FeeKind, string> = {
  linehaul: 'Cước chặng chính',
  fixed_trip: 'Phí cố định chuyến',
  variable: 'Biến phí',
  first_mile: 'Chặng đầu (KCN → ICD)',
  last_mile: 'Chặng cuối',
  handling: 'Nâng hạ / Xếp dỡ',
  other: 'Phí khác',
}

export const FEE_BASIS_LABELS: Record<FeeBasis, string> = {
  per_container: 'VND / container',
  per_teu: 'VND / TEU',
  per_trip: 'VND / chuyến',
}

export const DATA_LABEL_META: Record<
  DataLabel,
  { label: string; tone: BadgeTone }
> = {
  real: { label: 'real (Thực tế)', tone: 'success' },
  estimated: { label: 'estimated (Ước lượng)', tone: 'warning' },
  synthetic: { label: 'synthetic (Mô phỏng)', tone: 'info' },
}

export type LocationRecord = {
  id: string
  code: string
  name: string
  nodeType: NodeType
  province: string | null
  address: string | null
  longitude: number
  latitude: number
  isActive: boolean
  dataLabel: DataLabel
  sourceName: string
  sourceUrl: string | null
  sourceRetrievedAt: string | null
  tv2Provenance?: Tv2CoordinateProvenance | null
  createdAt: string
  updatedAt: string
}

export type CreateLocationInput = {
  code: string
  name: string
  nodeType: NodeType
  province?: string | null
  address?: string | null
  longitude: number
  latitude: number
  isActive?: boolean
  dataLabel: DataLabel
  sourceName: string
  sourceUrl?: string | null
  sourceRetrievedAt?: string | null
}

export type UpdateLocationInput = Partial<CreateLocationInput>

export type ListLocationsQuery = {
  page?: number
  limit?: number
  q?: string
  nodeType?: NodeType
}

export type RouteLocationSummary = {
  id: string
  code: string
  name: string
  nodeType: NodeType
  province: string | null
}

export type RouteRecord = {
  id: string
  code: string
  originNodeId: string
  destinationNodeId: string
  originNode: RouteLocationSummary
  destinationNode: RouteLocationSummary
  mode: TransportMode
  distanceKm: number | null
  durationHours: number | null
  dataLabel: DataLabel
  sourceName: string
  sourceUrl: string | null
  sourceRetrievedAt: string | null
  createdAt: string
  updatedAt: string
}

export type CreateRouteInput = {
  code: string
  originNodeId: string
  destinationNodeId: string
  mode: TransportMode
  distanceKm?: number | null
  durationHours?: number | null
  dataLabel: DataLabel
  sourceName: string
  sourceUrl?: string | null
  sourceRetrievedAt?: string | null
}

export type UpdateRouteInput = Partial<CreateRouteInput>

export type ListRoutesQuery = {
  page?: number
  limit?: number
  q?: string
  mode?: TransportMode
  dataLabel?: DataLabel
  originNodeId?: string
  destinationNodeId?: string
}

export type TariffRouteSummary = {
  id: string
  code: string
  mode: TransportMode
}

export type TariffRecord = {
  id: string
  code: string
  name: string
  mode: TransportMode
  feeKind: FeeKind
  basis: FeeBasis
  amountVnd: string
  routeId: string | null
  route: TariffRouteSummary | null
  validFrom: string
  validTo: string | null
  dataLabel: DataLabel
  sourceName: string
  sourceUrl: string | null
  sourceRetrievedAt: string | null
  createdAt: string
  updatedAt: string
}

export type CreateTariffInput = {
  code: string
  name: string
  mode: TransportMode
  feeKind: FeeKind
  basis: FeeBasis
  amountVnd: string
  routeId?: string | null
  validFrom: string
  validTo?: string | null
  dataLabel: DataLabel
  sourceName: string
  sourceUrl?: string | null
  sourceRetrievedAt?: string | null
}

export type UpdateTariffInput = Partial<CreateTariffInput>

export type ListTariffsQuery = {
  page?: number
  limit?: number
  q?: string
  mode?: TransportMode
  feeKind?: FeeKind
  basis?: FeeBasis
  dataLabel?: DataLabel
  routeId?: string
  validAt?: string
}
