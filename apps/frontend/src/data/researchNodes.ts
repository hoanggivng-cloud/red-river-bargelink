import type { DataLabel } from '../types/catalog'

export type F6MapNodeRole =
  | 'kcn'
  | 'icd_gate'
  | 'icd_berth'
  | 'port_gate'
  | 'port_berth'
  | 'other'

export type F6MapNodeMetadata = {
  code: string
  name: string
  role: F6MapNodeRole
  latitude: number
  longitude: number
  coordinateCrs: string
  coordinateRole: string
  researchApprovalStatus: string
  verificationStatus: 'PENDING' | 'PARTIALLY_VERIFIED' | 'UNVERIFIED'
  logisticsReady: boolean
  spatialScope: string
  dataLabel: DataLabel
  sourceName: string
  evidencePath: string
}

/**
 * Exact 12 WGS84 nodes verified in TV2 `data/research/identity-routing-v1-2026-11-22/nodes.csv`.
 * All records intentionally retain `verificationStatus: 'PENDING'` and `logisticsReady: false`.
 */
export const TV2_RESEARCH_NODES: readonly F6MapNodeMetadata[] = [
  {
    code: 'KCN001',
    name: 'KCN Quế Võ I',
    role: 'kcn',
    latitude: 21.154216,
    longitude: 106.130375,
    coordinateCrs: 'EPSG:4326',
    coordinateRole: 'REFERENCE_ACCESS_POINT',
    researchApprovalStatus: 'RESEARCH_APPROVED',
    verificationStatus: 'PENDING',
    logisticsReady: false,
    spatialScope: 'SELECTED_POINT_ONLY',
    dataLabel: 'synthetic',
    sourceName: 'TV2 identity-routing-v1-2026-11-22/nodes.csv',
    evidencePath: 'data/validation/identity/kcn001-2026-11-22.md',
  },
  {
    code: 'KCN002',
    name: 'KCN Quế Võ II',
    role: 'kcn',
    latitude: 21.124054,
    longitude: 106.222169,
    coordinateCrs: 'EPSG:4326',
    coordinateRole: 'REFERENCE_ACCESS_POINT',
    researchApprovalStatus: 'RESEARCH_APPROVED',
    verificationStatus: 'PENDING',
    logisticsReady: false,
    spatialScope: 'SELECTED_POINT_ONLY',
    dataLabel: 'synthetic',
    sourceName: 'TV2 identity-routing-v1-2026-11-22/nodes.csv',
    evidencePath: 'data/validation/identity/kcn002-2026-11-22.md',
  },
  {
    code: 'KCN003',
    name: 'KCN Quế Võ III',
    role: 'kcn',
    latitude: 21.138441,
    longitude: 106.178677,
    coordinateCrs: 'EPSG:4326',
    coordinateRole: 'REFERENCE_ACCESS_POINT',
    researchApprovalStatus: 'RESEARCH_APPROVED',
    verificationStatus: 'PENDING',
    logisticsReady: false,
    spatialScope: 'SELECTED_POINT_ONLY',
    dataLabel: 'synthetic',
    sourceName: 'TV2 identity-routing-v1-2026-11-22/nodes.csv',
    evidencePath: 'data/validation/identity/kcn003-2026-11-22.md',
  },
  {
    code: 'KCN004',
    name: 'KCN Yên Phong',
    role: 'kcn',
    latitude: 21.202861,
    longitude: 106.000222,
    coordinateCrs: 'EPSG:4326',
    coordinateRole: 'REFERENCE_ACCESS_POINT',
    researchApprovalStatus: 'RESEARCH_APPROVED',
    verificationStatus: 'PENDING',
    logisticsReady: false,
    spatialScope: 'SELECTED_POINT_ONLY',
    dataLabel: 'synthetic',
    sourceName: 'TV2 identity-routing-v1-2026-11-22/nodes.csv',
    evidencePath: 'data/validation/identity/kcn004-2026-11-22.md',
  },
  {
    code: 'KCN005',
    name: 'KCN Yên Phong II – phân khu C (Viglacera)',
    role: 'kcn',
    latitude: 21.209353,
    longitude: 105.963097,
    coordinateCrs: 'EPSG:4326',
    coordinateRole: 'REFERENCE_ACCESS_POINT',
    researchApprovalStatus: 'RESEARCH_APPROVED',
    verificationStatus: 'PENDING',
    logisticsReady: false,
    spatialScope: 'YEN_PHONG_II_C_ONLY',
    dataLabel: 'synthetic',
    sourceName: 'TV2 identity-routing-v1-2026-11-22/nodes.csv',
    evidencePath: 'data/validation/identity/kcn005-2026-11-22.md',
  },
  {
    code: 'KCN006',
    name: 'KCN Tiên Sơn',
    role: 'kcn',
    latitude: 21.119255,
    longitude: 105.999263,
    coordinateCrs: 'EPSG:4326',
    coordinateRole: 'REFERENCE_ACCESS_POINT',
    researchApprovalStatus: 'RESEARCH_APPROVED',
    verificationStatus: 'PENDING',
    logisticsReady: false,
    spatialScope: 'SELECTED_POINT_ONLY',
    dataLabel: 'synthetic',
    sourceName: 'TV2 identity-routing-v1-2026-11-22/nodes.csv',
    evidencePath: 'data/validation/identity/kcn006-2026-11-22.md',
  },
  {
    code: 'KCN007',
    name: 'KCN Đại Đồng - Hoàn Sơn',
    role: 'kcn',
    latitude: 21.101399,
    longitude: 105.988489,
    coordinateCrs: 'EPSG:4326',
    coordinateRole: 'REFERENCE_ACCESS_POINT',
    researchApprovalStatus: 'RESEARCH_APPROVED',
    verificationStatus: 'PENDING',
    logisticsReady: false,
    spatialScope: 'SELECTED_POINT_ONLY',
    dataLabel: 'synthetic',
    sourceName: 'TV2 identity-routing-v1-2026-11-22/nodes.csv',
    evidencePath: 'data/validation/identity/kcn007-2026-11-22.md',
  },
  {
    code: 'KCN008',
    name: 'KCN Nam Sơn - Hạp Lĩnh',
    role: 'kcn',
    latitude: 21.130999,
    longitude: 106.098371,
    coordinateCrs: 'EPSG:4326',
    coordinateRole: 'REFERENCE_ACCESS_POINT',
    researchApprovalStatus: 'RESEARCH_APPROVED',
    verificationStatus: 'PENDING',
    logisticsReady: false,
    spatialScope: 'SELECTED_POINT_ONLY',
    dataLabel: 'synthetic',
    sourceName: 'TV2 identity-routing-v1-2026-11-22/nodes.csv',
    evidencePath: 'data/validation/identity/kcn008-2026-11-22.md',
  },
  {
    code: 'ICD001_GATE',
    name: 'ICD Tân Cảng Quế Võ (Cổng xe tải)',
    role: 'icd_gate',
    latitude: 21.118366,
    longitude: 106.257466,
    coordinateCrs: 'EPSG:4326',
    coordinateRole: 'PROPOSED_TRUCK_GATE',
    researchApprovalStatus: 'RESEARCH_APPROVED',
    verificationStatus: 'PENDING',
    logisticsReady: false,
    spatialScope: 'SELECTED_POINT_ONLY',
    dataLabel: 'synthetic',
    sourceName: 'TV2 identity-routing-v1-2026-11-22/nodes.csv',
    evidencePath: 'data/validation/identity/icd001-gate-2026-11-22.md',
  },
  {
    code: 'ICD001_BERTH',
    name: 'ICD Tân Cảng Quế Võ (Bến thủy / Sà lan)',
    role: 'icd_berth',
    latitude: 21.116497,
    longitude: 106.258879,
    coordinateCrs: 'EPSG:4326',
    coordinateRole: 'PROPOSED_BARGE_BERTH',
    researchApprovalStatus: 'RESEARCH_APPROVED',
    verificationStatus: 'PENDING',
    logisticsReady: false,
    spatialScope: 'SELECTED_POINT_ONLY',
    dataLabel: 'synthetic',
    sourceName: 'TV2 identity-routing-v1-2026-11-22/nodes.csv',
    evidencePath: 'data/validation/identity/icd001-berth-2026-11-22.md',
  },
  {
    code: 'PORT001_GATE',
    name: 'TC-HICT Lạch Huyện (Cổng container)',
    role: 'port_gate',
    latitude: 20.796887,
    longitude: 106.903123,
    coordinateCrs: 'EPSG:4326',
    coordinateRole: 'PROPOSED_TRUCK_GATE',
    researchApprovalStatus: 'RESEARCH_APPROVED',
    verificationStatus: 'PENDING',
    logisticsReady: false,
    spatialScope: 'SELECTED_POINT_ONLY',
    dataLabel: 'synthetic',
    sourceName: 'TV2 identity-routing-v1-2026-11-22/nodes.csv',
    evidencePath: 'data/validation/identity/port001-gate-2026-11-22.md',
  },
  {
    code: 'PORT001_BERTH',
    name: 'TC-HICT Lạch Huyện (Bến sà lan)',
    role: 'port_berth',
    latitude: 20.790485,
    longitude: 106.912229,
    coordinateCrs: 'EPSG:4326',
    coordinateRole: 'PROPOSED_BARGE_BERTH',
    researchApprovalStatus: 'RESEARCH_APPROVED',
    verificationStatus: 'PENDING',
    logisticsReady: false,
    spatialScope: 'SELECTED_POINT_ONLY',
    dataLabel: 'synthetic',
    sourceName: 'TV2 identity-routing-v1-2026-11-22/nodes.csv',
    evidencePath: 'data/validation/identity/port001-berth-2026-11-22.md',
  },
]
