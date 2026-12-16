CREATE TYPE "eir_review_event_type" AS ENUM ('confirmed', 'rejected');

CREATE TYPE "eir_actor_verification" AS ENUM ('verified', 'unverified');

ALTER TABLE "phieu_eir"
ADD COLUMN "du_lieu_da_xac_nhan" JSONB;

CREATE TABLE "eir_review_audit" (
    "id" UUID NOT NULL,
    "phieu_eir_id" UUID NOT NULL,
    "event_type" "eir_review_event_type" NOT NULL,
    "occurred_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "source_attempt_number" INTEGER NOT NULL,
    "revision" INTEGER NOT NULL,
    "resulting_status" "eir_status" NOT NULL,
    "reason" VARCHAR(500),
    "safe_context" JSONB NOT NULL,
    "actor_id" VARCHAR(100),
    "actor_verification" "eir_actor_verification" NOT NULL DEFAULT 'unverified',
    "actor_source" VARCHAR(50) NOT NULL DEFAULT 'local_demo',

    CONSTRAINT "eir_review_audit_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "eir_review_audit_source_attempt_positive" CHECK ("source_attempt_number" > 0),
    CONSTRAINT "eir_review_audit_revision_positive" CHECK ("revision" > 0),
    CONSTRAINT "eir_review_audit_reason_valid" CHECK (
        ("event_type" = 'rejected' AND "reason" IS NOT NULL AND length(btrim("reason")) > 0)
        OR ("event_type" = 'confirmed' AND "reason" IS NULL)
    ),
    CONSTRAINT "eir_review_audit_result_matches_event" CHECK (
        ("event_type" = 'confirmed' AND "resulting_status" = 'confirmed')
        OR ("event_type" = 'rejected' AND "resulting_status" = 'rejected')
    ),
    CONSTRAINT "eir_review_audit_actor_consistent" CHECK (
        ("actor_verification" = 'unverified' AND "actor_id" IS NULL AND "actor_source" = 'local_demo')
        OR ("actor_verification" = 'verified' AND "actor_id" IS NOT NULL AND "actor_source" <> 'local_demo')
    ),
    CONSTRAINT "eir_review_audit_phieu_eir_id_fkey"
        FOREIGN KEY ("phieu_eir_id") REFERENCES "phieu_eir"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "eir_review_audit_document_revision_key"
ON "eir_review_audit"("phieu_eir_id", "revision");

CREATE INDEX "eir_review_audit_document_time_idx"
ON "eir_review_audit"("phieu_eir_id", "occurred_at");
