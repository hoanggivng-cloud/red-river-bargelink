-- Metadata-only EIR documents have no persisted raw-file object.
-- Keep the existing unique index; PostgreSQL permits multiple NULL values.
ALTER TABLE "phieu_eir" ALTER COLUMN "storage_key" DROP NOT NULL;
