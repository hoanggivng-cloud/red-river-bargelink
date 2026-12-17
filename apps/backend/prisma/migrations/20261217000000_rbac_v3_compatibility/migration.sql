-- Legacy enum values and identities are retained. Never auto-promote a user.
-- Existing rows are v2 even when their role is already named ADMIN/PLANNER.
ALTER TABLE auth_user ADD COLUMN rbac_version VARCHAR(40) NOT NULL DEFAULT 'f14-mvp-rbac.v2';
ALTER TABLE auth_user ALTER COLUMN rbac_version SET DEFAULT 'f14-mvp-rbac.v3';
-- NOT VALID allows an explicit, separately approved mapping/quarantine of old
-- accounts. All new/updated active rows must satisfy the v3 invariant.
ALTER TABLE auth_user ADD CONSTRAINT auth_user_active_business_role_v3_check
 CHECK (NOT active OR (rbac_version = 'f14-mvp-rbac.v3' AND roles IS NOT NULL AND cardinality(roles) = 1
  AND array_ndims(roles)=1 AND array_lower(roles,1)=1 AND roles[1] IS NOT NULL
  AND roles[1] IN ('ADMIN'::"AuthRole", 'PLANNER'::"AuthRole", 'VIEWER'::"AuthRole"))) NOT VALID;
