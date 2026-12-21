/** BA 6.14; single-role is the implementer-selected MVP policy. */
export const PERMISSION_VERSION = 'f14-mvp-rbac.v3';
export const BUSINESS_ROLES = ['ADMIN', 'PLANNER', 'VIEWER'] as const;
export type BusinessRole = (typeof BUSINESS_ROLES)[number];
export function isBusinessRole(roles: unknown): roles is [BusinessRole] {
  return (
    Array.isArray(roles) &&
    roles.length === 1 &&
    BUSINESS_ROLES.some((role) => role === roles[0])
  );
}
const SESSION = ['auth:session:read', 'auth:session:logout'] as const;
const READ = [
  'catalog:read',
  'shipment:read',
  'plan:read',
  'research:read',
  'report:read',
] as const;
export const ROLE_PERMISSIONS = {
  ADMIN: [
    ...SESSION,
    ...READ,
    'eir:read',
    'catalog:write',
    'auth:sessions:revoke',
    'auth:users:manage',
  ],
  PLANNER: [
    ...SESSION,
    ...READ,
    'shipment:write',
    'shipment:import',
    'research:calculate',
    'research:plan:create',
    'eir:read',
    'eir:upload',
    'eir:validate',
    'eir:review',
    'plan:finalize',
  ],
  VIEWER: [...SESSION, ...READ],
} as const satisfies Record<BusinessRole, readonly string[]>;
export type Permission = (typeof ROLE_PERMISSIONS)[BusinessRole][number];
/** Legacy, unknown and multi-role configurations never acquire partial rights. */
export function permissionsFor(roles: unknown): Permission[] {
  if (!isBusinessRole(roles)) return [];
  return [...ROLE_PERMISSIONS[roles[0]]].sort();
}
