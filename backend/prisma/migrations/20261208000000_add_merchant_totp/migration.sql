CREATE TABLE "merchant_two_factors" (
    "merchantId" UUID NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "secretCiphertext" TEXT,
    "secretIv" TEXT,
    "secretAuthTag" TEXT,
    "setupExpiresAt" TIMESTAMP(3),
    "setupAttempts" INTEGER NOT NULL DEFAULT 0,
    "confirmedAt" TIMESTAMP(3),
    "lastUsedStep" BIGINT,
    "failedAttempts" INTEGER NOT NULL DEFAULT 0,
    "lockedUntil" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "merchant_two_factors_pkey" PRIMARY KEY ("merchantId")
);

CREATE TABLE "merchant_recovery_codes" (
    "id" UUID NOT NULL,
    "merchantId" UUID NOT NULL,
    "codeHash" VARCHAR(64) NOT NULL,
    "usedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "merchant_recovery_codes_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "totp_login_challenges" (
    "id" UUID NOT NULL,
    "merchantId" UUID NOT NULL,
    "tokenHash" VARCHAR(64) NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "consumedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "totp_login_challenges_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "merchant_recovery_codes_codeHash_key"
ON "merchant_recovery_codes"("codeHash");

CREATE INDEX "merchant_recovery_codes_merchantId_usedAt_idx"
ON "merchant_recovery_codes"("merchantId", "usedAt");

CREATE UNIQUE INDEX "totp_login_challenges_tokenHash_key"
ON "totp_login_challenges"("tokenHash");

CREATE INDEX "totp_login_challenges_merchantId_consumedAt_idx"
ON "totp_login_challenges"("merchantId", "consumedAt");

CREATE INDEX "totp_login_challenges_expiresAt_idx"
ON "totp_login_challenges"("expiresAt");

ALTER TABLE "merchant_two_factors"
ADD CONSTRAINT "merchant_two_factors_merchantId_fkey"
FOREIGN KEY ("merchantId") REFERENCES "merchants"("id")
ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "merchant_recovery_codes"
ADD CONSTRAINT "merchant_recovery_codes_merchantId_fkey"
FOREIGN KEY ("merchantId") REFERENCES "merchants"("id")
ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "totp_login_challenges"
ADD CONSTRAINT "totp_login_challenges_merchantId_fkey"
FOREIGN KEY ("merchantId") REFERENCES "merchants"("id")
ON DELETE CASCADE ON UPDATE CASCADE;
