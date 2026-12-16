export type EirLifecycleErrorCode =
  | 'EIR_DOCUMENT_NOT_FOUND'
  | 'EIR_DOCUMENT_NOT_PENDING'
  | 'EIR_REVIEW_SNAPSHOT_STALE'
  | 'EIR_REVIEW_CONFLICT'
  | 'EIR_CONFIRMATION_PAYLOAD_REQUIRED'
  | 'EIR_REJECTION_REASON_INVALID';

export class EirLifecyclePersistenceError extends Error {
  constructor(readonly code: EirLifecycleErrorCode) {
    super(code);
    this.name = 'EirLifecyclePersistenceError';
  }
}
