CREATE TABLE "research_scenario" (
  "id" VARCHAR(64) PRIMARY KEY,
  "packageId" VARCHAR(100) NOT NULL,
  "manifestSha256" CHAR(64) NOT NULL,
  "sourceSnapshot" JSONB NOT NULL,
  "uuidBindings" JSONB NOT NULL,
  "importedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
