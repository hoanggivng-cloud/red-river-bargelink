CREATE TABLE "tv2_source_inventory" (
    "id" UUID NOT NULL,
    "dataset_key" VARCHAR(100) NOT NULL,
    "category" VARCHAR(40) NOT NULL,
    "version" VARCHAR(180) NOT NULL,
    "source_branch" VARCHAR(120) NOT NULL,
    "source_branch_sha" CHAR(40) NOT NULL,
    "artifact_revision_commit" CHAR(40) NOT NULL,
    "artifact_path" VARCHAR(300) NOT NULL,
    "artifact_sha256" CHAR(64) NOT NULL,
    "manifest_path" VARCHAR(300) NOT NULL,
    "manifest_sha256" CHAR(64) NOT NULL,
    "record_count" INTEGER NOT NULL,
    "verification_summary" TEXT NOT NULL,
    "import_readiness" TEXT NOT NULL,
    "in_consolidated_branch" BOOLEAN NOT NULL,
    "current_live_status" TEXT NOT NULL,
    "notes" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "tv2_source_inventory_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "tv2_source_inventory_record_count_check" CHECK ("record_count" >= 0)
);

CREATE UNIQUE INDEX "tv2_source_inventory_dataset_key_key"
ON "tv2_source_inventory"("dataset_key");

CREATE INDEX "tv2_source_inventory_category_idx"
ON "tv2_source_inventory"("category", "dataset_key");

CREATE TABLE "tv2_research_route" (
    "id" UUID NOT NULL,
    "dataset_key" VARCHAR(100) NOT NULL,
    "record_id" VARCHAR(100) NOT NULL,
    "source_branch" VARCHAR(120) NOT NULL,
    "source_branch_sha" CHAR(40) NOT NULL,
    "artifact_revision_commit" CHAR(40) NOT NULL,
    "artifact_path" VARCHAR(300) NOT NULL,
    "artifact_sha256" CHAR(64) NOT NULL,
    "verification_status" VARCHAR(80) NOT NULL,
    "operational_status" VARCHAR(80) NOT NULL,
    "logistics_ready" BOOLEAN NOT NULL,
    "source_record" JSONB NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "tv2_research_route_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "tv2_research_route_dataset_inventory_fkey"
      FOREIGN KEY ("dataset_key") REFERENCES "tv2_source_inventory"("dataset_key")
      ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "tv2_research_route_dataset_record_key"
ON "tv2_research_route"("dataset_key", "record_id");

CREATE INDEX "tv2_research_route_status_idx"
ON "tv2_research_route"("verification_status", "operational_status");
