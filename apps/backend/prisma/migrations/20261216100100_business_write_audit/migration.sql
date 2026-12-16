-- Keep each role at most once per user, including the new write roles.
ALTER TABLE "auth_user" DROP CONSTRAINT "auth_user_roles_check";
ALTER TABLE "auth_user" ADD CONSTRAINT "auth_user_roles_check"
  CHECK (cardinality(roles) > 0 AND array_position(roles, NULL) IS NULL AND
    cardinality(array_positions(roles, 'ADMIN'::"AuthRole")) <= 1 AND
    cardinality(array_positions(roles, 'PLANNER'::"AuthRole")) <= 1 AND
    cardinality(array_positions(roles, 'OCR_UPLOADER'::"AuthRole")) <= 1 AND
    cardinality(array_positions(roles, 'EIR_REVIEWER'::"AuthRole")) <= 1 AND
    cardinality(array_positions(roles, 'VIEWER'::"AuthRole")) <= 1 AND
    cardinality(array_positions(roles, 'CATALOG_EDITOR'::"AuthRole")) <= 1 AND
    cardinality(array_positions(roles, 'SHIPMENT_EDITOR'::"AuthRole")) <= 1);

-- Append-only audit of authenticated F1/F2 writes, written in the same
-- transaction as the business row and the session re-check.
CREATE TABLE "business_write_audit" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "actor_user_id" UUID NOT NULL,
  "action" VARCHAR(64) NOT NULL,
  "resource_type" VARCHAR(32) NOT NULL,
  "resource_id" UUID,
  "permission" VARCHAR(64) NOT NULL,
  "permission_version" VARCHAR(64) NOT NULL,
  "occurred_at" TIMESTAMPTZ(6) NOT NULL DEFAULT clock_timestamp(),
  "context" JSONB NOT NULL DEFAULT '{}'::jsonb,
  CONSTRAINT "business_write_audit_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "business_write_audit_actor_fkey" FOREIGN KEY ("actor_user_id")
    REFERENCES "auth_user"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT "business_write_audit_action_chk" CHECK ("action" ~ '^[a-z_]+\.[a-z_]+$'),
  CONSTRAINT "business_write_audit_resource_chk"
    CHECK ("resource_type" IN ('location', 'route', 'tariff', 'shipment', 'excel_import')),
  CONSTRAINT "business_write_audit_context_chk" CHECK (jsonb_typeof("context") = 'object')
);
CREATE INDEX "business_write_audit_resource_idx"
  ON "business_write_audit"("resource_type", "resource_id", "occurred_at");
CREATE INDEX "business_write_audit_actor_idx"
  ON "business_write_audit"("actor_user_id", "occurred_at");

CREATE FUNCTION "business_write_audit_append_only"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'business_write_audit is append-only';
END;
$$;
CREATE TRIGGER "business_write_audit_no_update"
  BEFORE UPDATE ON "business_write_audit"
  FOR EACH ROW EXECUTE FUNCTION "business_write_audit_append_only"();
