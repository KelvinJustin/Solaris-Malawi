CREATE TYPE "WebAuthnChallengeType" AS ENUM ('REGISTRATION', 'AUTHENTICATION');

CREATE TABLE "merchant_passkeys" (
    "id" UUID NOT NULL,
    "merchantId" UUID NOT NULL,
    "credentialId" TEXT NOT NULL,
    "webauthnUserId" VARCHAR(64) NOT NULL,
    "publicKey" BYTEA NOT NULL,
    "counter" BIGINT NOT NULL DEFAULT 0,
    "transports" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "deviceType" VARCHAR(32) NOT NULL,
    "backedUp" BOOLEAN NOT NULL DEFAULT false,
    "name" TEXT NOT NULL DEFAULT 'Passkey',
    "lastUsedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "merchant_passkeys_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "webauthn_challenges" (
    "id" UUID NOT NULL,
    "challenge" TEXT NOT NULL,
    "merchantId" UUID,
    "webauthnUserId" VARCHAR(64),
    "type" "WebAuthnChallengeType" NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "consumedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "webauthn_challenges_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "merchant_passkeys_credentialId_key"
ON "merchant_passkeys"("credentialId");

CREATE INDEX "merchant_passkeys_merchantId_createdAt_idx"
ON "merchant_passkeys"("merchantId", "createdAt");

CREATE UNIQUE INDEX "webauthn_challenges_challenge_key"
ON "webauthn_challenges"("challenge");

CREATE INDEX "webauthn_challenges_merchantId_type_createdAt_idx"
ON "webauthn_challenges"("merchantId", "type", "createdAt");

CREATE INDEX "webauthn_challenges_expiresAt_idx"
ON "webauthn_challenges"("expiresAt");

ALTER TABLE "merchant_passkeys"
ADD CONSTRAINT "merchant_passkeys_merchantId_fkey"
FOREIGN KEY ("merchantId") REFERENCES "merchants"("id")
ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "webauthn_challenges"
ADD CONSTRAINT "webauthn_challenges_merchantId_fkey"
FOREIGN KEY ("merchantId") REFERENCES "merchants"("id")
ON DELETE CASCADE ON UPDATE CASCADE;
