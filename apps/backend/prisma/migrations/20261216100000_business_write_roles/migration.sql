-- F1/F2 synthetic-demo write roles (IMPLEMENTER_DECIDED D10). Enum values are
-- added in their own migration because PostgreSQL cannot use a new enum value
-- in the transaction that created it.
ALTER TYPE "AuthRole" ADD VALUE IF NOT EXISTS 'CATALOG_EDITOR';
ALTER TYPE "AuthRole" ADD VALUE IF NOT EXISTS 'SHIPMENT_EDITOR';
