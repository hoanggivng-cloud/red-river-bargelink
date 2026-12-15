import { AuthRole } from '../generated/prisma/client';
export const PERMISSION_VERSION = 'f14-mvp-rbac.v1';
const SESSION = ['auth:session:read', 'auth:session:logout'] as const;
const READ = [
  'catalog:read',
  'shipment:read',
  'plan:read',
  'research:read',
  'report:read',
] as const;
export const ROLE_PERMISSIONS = {
  ADMIN: [...SESSION, ...READ, 'eir:read', 'auth:sessions:revoke'],
  PLANNER: [...SESSION, ...READ, 'research:calculate', 'research:plan:create'],
  OCR_UPLOADER: [...SESSION, 'eir:read', 'eir:upload', 'eir:validate'],
  EIR_REVIEWER: [...SESSION, 'eir:read', 'eir:validate', 'eir:review'],
  VIEWER: [...SESSION, ...READ],
} as const satisfies Record<AuthRole, readonly string[]>;
export type Permission = (typeof ROLE_PERMISSIONS)[AuthRole][number];
export function permissionsFor(roles: readonly AuthRole[]): Permission[] {
  return [
    ...new Set(roles.flatMap((role) => [...ROLE_PERMISSIONS[role]])),
  ].sort();
}
