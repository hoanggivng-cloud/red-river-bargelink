-- F3 session EIR integrity (additive). Legacy rows keep NULL in every new column;
-- no backfill, no change to existing audit identity.

ALTER TABLE "phieu_eir"
  ADD COLUMN "idempotency_key_sha256" CHAR(64),
  ADD COLUMN "request_fingerprint" CHAR(64),
  ADD COLUMN "duplicate_of_id" UUID;

ALTER TABLE "phieu_eir"
  ADD CONSTRAINT "phieu_eir_duplicate_of_fkey"
    FOREIGN KEY ("duplicate_of_id") REFERENCES "phieu_eir"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "phieu_eir_idempotency_binding_chk"
    CHECK (("idempotency_key_sha256" IS NULL) = ("request_fingerprint" IS NULL)),
  ADD CONSTRAINT "phieu_eir_idempotency_uploader_chk"
    CHECK ("idempotency_key_sha256" IS NULL OR "uploader_user_id" IS NOT NULL),
  ADD CONSTRAINT "phieu_eir_idempotency_hex_chk"
    CHECK ("idempotency_key_sha256" IS NULL OR "idempotency_key_sha256" ~ '^[0-9a-f]{64}$'),
  ADD CONSTRAINT "phieu_eir_duplicate_not_self_chk"
    CHECK ("duplicate_of_id" IS NULL OR "duplicate_of_id" <> "id");

-- NULL keys stay distinct, so legacy and token-workflow rows are unaffected.
CREATE UNIQUE INDEX "phieu_eir_uploader_idempotency_key"
  ON "phieu_eir"("uploader_user_id", "idempotency_key_sha256");
CREATE INDEX "phieu_eir_sha256_status_idx" ON "phieu_eir"("sha256", "trang_thai");

-- Original synthetic document bytes, written in the same transaction as the
-- metadata row. Retention removes only this row; metadata and audit remain.
CREATE TABLE "eir_original_document" (
  "phieu_eir_id" UUID NOT NULL,
  "noi_dung" BYTEA NOT NULL,
  "sha256" CHAR(64) NOT NULL,
  "mime_type" VARCHAR(100) NOT NULL,
  "kich_thuoc_bytes" INTEGER NOT NULL,
  "luu_luc" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "het_han_luc" TIMESTAMPTZ(6) NOT NULL,
  CONSTRAINT "eir_original_document_pkey" PRIMARY KEY ("phieu_eir_id"),
  CONSTRAINT "eir_original_document_phieu_eir_fkey"
    FOREIGN KEY ("phieu_eir_id") REFERENCES "phieu_eir"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "eir_original_document_size_chk"
    CHECK ("kich_thuoc_bytes" > 0 AND "kich_thuoc_bytes" <= 10485760
      AND octet_length("noi_dung") = "kich_thuoc_bytes"),
  CONSTRAINT "eir_original_document_sha256_chk" CHECK ("sha256" ~ '^[0-9a-f]{64}$'),
  CONSTRAINT "eir_original_document_mime_chk"
    CHECK ("mime_type" IN ('application/pdf', 'image/jpeg', 'image/png')),
  CONSTRAINT "eir_original_document_retention_chk" CHECK ("het_han_luc" > "luu_luc")
);
CREATE INDEX "eir_original_document_het_han_idx" ON "eir_original_document"("het_han_luc");
