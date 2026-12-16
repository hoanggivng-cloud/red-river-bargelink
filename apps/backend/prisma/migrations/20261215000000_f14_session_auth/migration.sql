-- CreateEnum
CREATE TYPE "AuthRole" AS ENUM ('ADMIN', 'PLANNER', 'OCR_UPLOADER', 'EIR_REVIEWER', 'VIEWER');

-- CreateEnum
CREATE TYPE "AuthEventType" AS ENUM ('LOGIN_SUCCESS', 'LOGIN_FAILURE', 'RATE_LIMITED', 'LOGOUT', 'SESSION_REVOKED', 'ACCESS_DENIED', 'USER_PROVISIONED');

-- CreateEnum
CREATE TYPE "AuthThrottleKind" AS ENUM ('ACCOUNT', 'PEER');

-- CreateTable
CREATE TABLE "auth_user" (
    "id" UUID NOT NULL,
    "usernameNormalized" VARCHAR(64) NOT NULL,
    "displayName" VARCHAR(100) NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "roles" "AuthRole"[],
    "active" BOOLEAN NOT NULL DEFAULT true,
    "authVersion" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "auth_user_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "auth_session" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "tokenHash" CHAR(64) NOT NULL,
    "csrfNonce" VARCHAR(43) NOT NULL,
    "csrfHash" CHAR(64) NOT NULL,
    "csrfKeyId" VARCHAR(32) NOT NULL,
    "userAuthVersion" INTEGER NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSeenAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "absoluteExpiresAt" TIMESTAMPTZ(6) NOT NULL,
    "revokedAt" TIMESTAMPTZ(6),

    CONSTRAINT "auth_session_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "auth_event" (
    "id" UUID NOT NULL,
    "type" "AuthEventType" NOT NULL,
    "actorUserId" UUID,
    "targetUserId" UUID,
    "occurredAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "safeReasonCode" VARCHAR(64) NOT NULL,
    "requestId" UUID NOT NULL,

    CONSTRAINT "auth_event_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "auth_login_throttle" (
    "kind" "AuthThrottleKind" NOT NULL,
    "keyHash" CHAR(64) NOT NULL,
    "windowStartedAt" TIMESTAMPTZ(6) NOT NULL,
    "count" INTEGER NOT NULL,
    "blockedUntil" TIMESTAMPTZ(6),

    CONSTRAINT "auth_login_throttle_pkey" PRIMARY KEY ("kind","keyHash")
);

-- CreateIndex
CREATE UNIQUE INDEX "auth_user_usernameNormalized_key" ON "auth_user"("usernameNormalized");

-- CreateIndex
CREATE UNIQUE INDEX "auth_session_tokenHash_key" ON "auth_session"("tokenHash");

-- CreateIndex
CREATE INDEX "auth_session_userId_revokedAt_idx" ON "auth_session"("userId", "revokedAt");

-- CreateIndex
CREATE INDEX "auth_session_absoluteExpiresAt_idx" ON "auth_session"("absoluteExpiresAt");

-- CreateIndex
CREATE INDEX "auth_session_lastSeenAt_idx" ON "auth_session"("lastSeenAt");

-- CreateIndex
CREATE INDEX "auth_session_revokedAt_idx" ON "auth_session"("revokedAt");

-- CreateIndex
CREATE INDEX "auth_event_occurredAt_idx" ON "auth_event"("occurredAt");

-- CreateIndex
CREATE INDEX "auth_event_targetUserId_occurredAt_idx" ON "auth_event"("targetUserId", "occurredAt");

-- CreateIndex
CREATE INDEX "auth_login_throttle_windowStartedAt_idx" ON "auth_login_throttle"("windowStartedAt");

-- CreateIndex
CREATE INDEX "auth_login_throttle_blockedUntil_idx" ON "auth_login_throttle"("blockedUntil");

-- AddForeignKey
ALTER TABLE "auth_session" ADD CONSTRAINT "auth_session_userId_fkey" FOREIGN KEY ("userId") REFERENCES "auth_user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "auth_event" ADD CONSTRAINT "auth_event_actorUserId_fkey" FOREIGN KEY ("actorUserId") REFERENCES "auth_user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "auth_event" ADD CONSTRAINT "auth_event_targetUserId_fkey" FOREIGN KEY ("targetUserId") REFERENCES "auth_user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Application validation is also enforced for durable identities and role arrays.
ALTER TABLE "auth_user" ADD CONSTRAINT "auth_user_normalized_name_check"
  CHECK ("usernameNormalized" ~ '^[a-z0-9._-]{3,64}$');
ALTER TABLE "auth_user" ADD CONSTRAINT "auth_user_roles_check"
  CHECK (cardinality(roles) > 0 AND array_position(roles, NULL) IS NULL AND
    cardinality(array_positions(roles, 'ADMIN'::"AuthRole")) <= 1 AND cardinality(array_positions(roles, 'PLANNER'::"AuthRole")) <= 1 AND cardinality(array_positions(roles, 'OCR_UPLOADER'::"AuthRole")) <= 1 AND cardinality(array_positions(roles, 'EIR_REVIEWER'::"AuthRole")) <= 1 AND cardinality(array_positions(roles, 'VIEWER'::"AuthRole")) <= 1);
ALTER TABLE "auth_session" ADD CONSTRAINT "auth_session_expiry_check"
  CHECK ("absoluteExpiresAt" > "createdAt" AND "lastSeenAt" >= "createdAt");
ALTER TABLE "auth_user" ADD CONSTRAINT "auth_user_version_check" CHECK ("authVersion" >= 1);
ALTER TABLE "auth_login_throttle" ADD CONSTRAINT "auth_throttle_count_check" CHECK ("count" >= 0);

ALTER TABLE "auth_user" ALTER COLUMN "roles" SET NOT NULL;
ALTER TABLE "auth_session" ADD CONSTRAINT "auth_session_hash_check"
  CHECK ("tokenHash" ~ '^[a-f0-9]{64}$' AND "csrfHash" ~ '^[a-f0-9]{64}$' AND "csrfNonce" ~ '^[A-Za-z0-9_-]{43}$');
