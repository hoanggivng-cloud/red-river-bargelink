-- Record the point at which a leased attempt may begin an external solve.
-- Existing running attempts are conservatively treated as possibly dispatched.
ALTER TABLE "ke_hoach_attempt"
    ADD COLUMN "dispatch_started_at" TIMESTAMPTZ(6);

UPDATE "ke_hoach_attempt"
SET "dispatch_started_at" = "bat_dau_luc"
WHERE "trang_thai" = 'running';

CREATE FUNCTION "protect_ke_hoach_attempt_dispatch_marker"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    IF OLD."dispatch_started_at" IS NOT NULL
        AND OLD."trang_thai" = 'running'
        AND NEW."trang_thai" = 'abandoned' THEN
        RAISE EXCEPTION 'Dispatched planning attempts cannot be reclaimed';
    END IF;

    IF OLD."dispatch_started_at" IS NOT NULL
        AND OLD."dispatch_started_at" IS DISTINCT FROM NEW."dispatch_started_at" THEN
        RAISE EXCEPTION 'Planning attempt dispatch marker is immutable';
    END IF;

    IF OLD."dispatch_started_at" IS NULL
        AND NEW."dispatch_started_at" IS NOT NULL THEN
        IF NEW."trang_thai" <> 'running' OR NEW."ket_thuc_luc" IS NOT NULL THEN
            RAISE EXCEPTION 'Only a running attempt can begin dispatch';
        END IF;
        IF NOT EXISTS (
            SELECT 1
            FROM "ke_hoach" p
            WHERE p."id" = NEW."ke_hoach_id"
              AND p."trang_thai" = 'running'
              AND p."lease_owner" = NEW."worker_id"
              AND p."active_request_id" = NEW."request_id"
              AND p."lease_expires_at" > clock_timestamp()
              AND p."finalized_at" IS NULL
        ) THEN
            RAISE EXCEPTION 'Planning attempt has no active unexpired lease';
        END IF;
    END IF;

    RETURN NEW;
END;
$$;

CREATE TRIGGER "ke_hoach_attempt_dispatch_marker_trg"
    BEFORE UPDATE ON "ke_hoach_attempt"
    FOR EACH ROW EXECUTE FUNCTION "protect_ke_hoach_attempt_dispatch_marker"();
