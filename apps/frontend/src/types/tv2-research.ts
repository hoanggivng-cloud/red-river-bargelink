export type Tv2SourceInventoryRecord = {
  id: string
  datasetKey: string
  category: string
  version: string
  sourceBranch: string
  sourceBranchSha: string
  artifactRevisionCommit: string
  artifactPath: string
  artifactSha256: string
  manifestPath: string
  manifestSha256: string
  recordCount: number
  verificationSummary: string
  importReadiness: string
  inConsolidatedBranch: boolean
  currentLiveStatus: string
  notes: string
  createdAt: string
  updatedAt: string
}

export type Tv2ResearchRouteRecord = {
  id: string
  datasetKey: string
  recordId: string
  sourceBranch: string
  sourceBranchSha: string
  artifactRevisionCommit: string
  artifactPath: string
  artifactSha256: string
  verificationStatus: string
  operationalStatus: string
  logisticsReady: boolean
  sourceRecord: Record<string, string>
  createdAt: string
  updatedAt: string
}
