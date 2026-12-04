-- Durable planning reservation and execution metadata. This migration is additive.
CREATE TYPE "plan_attempt_status" AS ENUM (
    'running',
    'succeeded',
    'feasible',
    'infeasible',
    'timed_out',
    'failed',
    'abandoned'
);

ALTER TABLE "ke_hoach"
    ADD COLUMN "snapshot_dau_vao_sha256" CHAR(64),
    ADD COLUMN "idempotency_scope" VARCHAR(128),
    ADD COLUMN "idempotency_key_sha256" CHAR(64),
    ADD COLUMN "request_fingerprint" CHAR(64),
    ADD COLUMN "attempt_count" INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN "lease_owner" VARCHAR(128),
    ADD COLUMN "lease_expires_at" TIMESTAMPTZ(6),
    ADD COLUMN "active_request_id" UUID,
    ADD COLUMN "finalized_at" TIMESTAMPTZ(6);

ALTER TABLE "ke_hoach"
    ADD CONSTRAINT "ke_hoach_idempotency_binding_chk"
        CHECK (
            ("idempotency_scope" IS NULL AND "idempotency_key_sha256" IS NULL AND "request_fingerprint" IS NULL)
            OR
            ("idempotency_scope" IS NOT NULL
                AND "idempotency_key_sha256" IS NOT NULL
                AND "request_fingerprint" IS NOT NULL
                AND length(btrim("idempotency_scope")) > 0
                AND "idempotency_key_sha256" ~ '^[a-f0-9]{64}$'
                AND "request_fingerprint" ~ '^[a-f0-9]{64}$')
        ) NOT VALID,
    ADD CONSTRAINT "ke_hoach_input_snapshot_sha256_chk"
        CHECK ("snapshot_dau_vao_sha256" IS NULL OR "snapshot_dau_vao_sha256" ~ '^[a-f0-9]{64}$') NOT VALID,
    ADD CONSTRAINT "ke_hoach_attempt_count_chk"
        CHECK ("attempt_count" >= 0) NOT VALID,
    ADD CONSTRAINT "ke_hoach_lease_binding_chk"
        CHECK (
            ("lease_owner" IS NULL AND "lease_expires_at" IS NULL AND "active_request_id" IS NULL)
            OR
            ("lease_owner" IS NOT NULL
                AND "lease_expires_at" IS NOT NULL
                AND "active_request_id" IS NOT NULL
                AND length(btrim("lease_owner")) > 0)
        ) NOT VALID,
    ADD CONSTRAINT "ke_hoach_lease_running_chk"
        CHECK ("lease_owner" IS NULL OR "trang_thai" = 'running') NOT VALID,
    ADD CONSTRAINT "ke_hoach_finalized_terminal_chk"
        CHECK (
            "finalized_at" IS NULL
            OR "trang_thai" IN ('succeeded', 'feasible', 'infeasible', 'timed_out', 'failed')
        ) NOT VALID;

ALTER TABLE "ke_hoach"
    VALIDATE CONSTRAINT "ke_hoach_idempotency_binding_chk",
    VALIDATE CONSTRAINT "ke_hoach_input_snapshot_sha256_chk",
    VALIDATE CONSTRAINT "ke_hoach_attempt_count_chk",
    VALIDATE CONSTRAINT "ke_hoach_lease_binding_chk",
    VALIDATE CONSTRAINT "ke_hoach_lease_running_chk",
    VALIDATE CONSTRAINT "ke_hoach_finalized_terminal_chk";

CREATE UNIQUE INDEX "ke_hoach_idempotency_scope_key_sha256_key"
    ON "ke_hoach"("idempotency_scope", "idempotency_key_sha256");

CREATE TABLE "ke_hoach_attempt" (
    "id" UUID NOT NULL,
    "ke_hoach_id" UUID NOT NULL,
    "attempt_number" INTEGER NOT NULL,
    "request_id" UUID NOT NULL,
    "response_request_id" UUID,
    "worker_id" VARCHAR(128) NOT NULL,
    "trang_thai" "plan_attempt_status" NOT NULL DEFAULT 'running',
    "lease_expires_at" TIMESTAMPTZ(6) NOT NULL,
    "bat_dau_luc" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ket_thuc_luc" TIMESTAMPTZ(6),
    "ma_loi" VARCHAR(80),
    "snapshot_ket_qua_sha256" CHAR(64),
    CONSTRAINT "ke_hoach_attempt_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ke_hoach_attempt_plan_number_key" UNIQUE ("ke_hoach_id", "attempt_number"),
    CONSTRAINT "ke_hoach_attempt_request_id_key" UNIQUE ("request_id"),
    CONSTRAINT "ke_hoach_attempt_response_request_id_key" UNIQUE ("response_request_id"),
    CONSTRAINT "ke_hoach_attempt_plan_fkey"
        FOREIGN KEY ("ke_hoach_id") REFERENCES "ke_hoach"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "ke_hoach_attempt_number_chk" CHECK ("attempt_number" > 0),
    CONSTRAINT "ke_hoach_attempt_worker_id_chk" CHECK (length(btrim("worker_id")) > 0),
    CONSTRAINT "ke_hoach_attempt_finished_chk"
        CHECK (("trang_thai" = 'running' AND "ket_thuc_luc" IS NULL)
            OR ("trang_thai" <> 'running' AND "ket_thuc_luc" IS NOT NULL)),
    CONSTRAINT "ke_hoach_attempt_result_hash_chk"
        CHECK ("snapshot_ket_qua_sha256" IS NULL OR "snapshot_ket_qua_sha256" ~ '^[a-f0-9]{64}$')
);

CREATE INDEX "ke_hoach_attempt_plan_started_idx"
    ON "ke_hoach_attempt"("ke_hoach_id", "bat_dau_luc");

CREATE UNIQUE INDEX "ke_hoach_attempt_one_running_per_plan_key"
    ON "ke_hoach_attempt"("ke_hoach_id") WHERE "trang_thai" = 'running';

CREATE FUNCTION "protect_ke_hoach_immutable_snapshots"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    IF OLD."snapshot_dau_vao" IS DISTINCT FROM NEW."snapshot_dau_vao"
        OR OLD."snapshot_dau_vao_sha256" IS DISTINCT FROM NEW."snapshot_dau_vao_sha256" THEN
        RAISE EXCEPTION 'Planning input snapshot is immutable';
    END IF;

    IF OLD."idempotency_scope" IS NOT NULL AND (
        OLD."idempotency_scope" IS DISTINCT FROM NEW."idempotency_scope"
        OR OLD."idempotency_key_sha256" IS DISTINCT FROM NEW."idempotency_key_sha256"
        OR OLD."request_fingerprint" IS DISTINCT FROM NEW."request_fingerprint"
    ) THEN
        RAISE EXCEPTION 'Planning idempotency reservation is immutable';
    END IF;

    IF OLD."finalized_at" IS NOT NULL AND (
        OLD."finalized_at" IS DISTINCT FROM NEW."finalized_at"
        OR OLD."trang_thai" IS DISTINCT FROM NEW."trang_thai"
        OR OLD."snapshot_dau_ra" IS DISTINCT FROM NEW."snapshot_dau_ra"
        OR OLD."tong_chi_phi_vnd" IS DISTINCT FROM NEW."tong_chi_phi_vnd"
        OR OLD."tong_co2e_kg" IS DISTINCT FROM NEW."tong_co2e_kg"
        OR OLD."phien_ban_solver" IS DISTINCT FROM NEW."phien_ban_solver"
    ) THEN
        RAISE EXCEPTION 'Finalized planning result is immutable';
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER "ke_hoach_immutable_snapshots_trg"
    BEFORE UPDATE ON "ke_hoach"
    FOR EACH ROW EXECUTE FUNCTION "protect_ke_hoach_immutable_snapshots"();
