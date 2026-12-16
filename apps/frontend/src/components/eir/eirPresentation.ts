import type { BadgeTone } from '../ui/StatusBadge'
import type { EirRecordStatus } from '../../types/eir'
import { formatPercentVi } from '../../utils/numberFormat'

/** Badge tone for an EIR status, shared by every F3 EIR workspace. */
export const EIR_RECORD_STATUS_TONE: Record<EirRecordStatus, BadgeTone> = {
  pending: 'warning',
  confirmed: 'success',
  rejected: 'danger',
}

/** OCR confidence as shown on the F3 field cards (lowest box score in the line). */
export function formatEirConfidence(score: number | undefined): string {
  if (score === undefined || !Number.isFinite(score)) return 'không có'
  return formatPercentVi(Math.max(0, Math.min(1, score)) * 100, 0)
}
