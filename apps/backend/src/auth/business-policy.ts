import { applyDecorators, SetMetadata } from '@nestjs/common';
import { PERMISSION } from './auth.guards';
import type { Permission } from './auth.permissions';
export const BUSINESS_POLICY = 'f14:business-policy';
export type BusinessFlag =
  | 'CATALOG_WRITES_ENABLED'
  | 'RESEARCH_PLANNING_ENABLED'
  | 'OPTIMIZER_RESEARCH_DEMO_ENABLED'
  | 'EIR_SESSION_WORKFLOW_ENABLED'
  | 'EIR_UPLOAD_ENABLED'
  | 'EIR_REVIEW_MUTATIONS_ENABLED'
  | 'EIR_LOCAL_DEMO_ENABLED';
export type BusinessPolicy = {
  flag: BusinessFlag;
  requiresM5?: boolean;
  deferredImport?: boolean;
};
/** null permission deliberately denies actions absent from the approved matrix. */
export function BusinessMutation(
  permission: Permission | null,
  policy: BusinessPolicy,
) {
  return applyDecorators(
    SetMetadata(BUSINESS_POLICY, policy),
    SetMetadata(PERMISSION, permission),
  );
}
