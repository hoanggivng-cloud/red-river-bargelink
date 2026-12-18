-- Additive only: historical plans, snapshots and MILP allocations are untouched.
CREATE TABLE "plan_all_road_comparison" (
  "id" UUID NOT NULL,
  "plan_id" UUID NOT NULL,
  "snapshot_sha256" CHAR(64) NOT NULL,
  "context_sha256" CHAR(64) NOT NULL,
  "calculator_version" VARCHAR(100) NOT NULL,
  "implementation_sha256" CHAR(64) NOT NULL,
  "response_sha256" CHAR(64) NOT NULL,
  "response" JSONB NOT NULL,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "plan_all_road_comparison_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "plan_all_road_comparison_plan_fkey" FOREIGN KEY ("plan_id") REFERENCES "ke_hoach"("id") ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT "plan_all_road_digest_format" CHECK (
    "snapshot_sha256" ~ '^[a-f0-9]{64}$' AND "context_sha256" ~ '^[a-f0-9]{64}$'
    AND "implementation_sha256" ~ '^[a-f0-9]{64}$' AND "response_sha256" ~ '^[a-f0-9]{64}$'
  )
);
CREATE UNIQUE INDEX "plan_all_road_snapshot_version_key" ON "plan_all_road_comparison"("plan_id", "snapshot_sha256", "calculator_version");
