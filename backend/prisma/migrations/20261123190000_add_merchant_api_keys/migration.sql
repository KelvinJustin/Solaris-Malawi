CREATE TYPE "MerchantApiKeyEnvironment" AS ENUM ('TEST', 'LIVE');
CREATE TYPE "MerchantApiKeyStatus" AS ENUM ('ACTIVE', 'REVOKED');

CREATE TABLE "merchant_api_keys" (
  "id" UUID NOT NULL,
  "merchantId" UUID NOT NULL,
  "keyId" TEXT NOT NULL,
  "secretCiphertext" TEXT NOT NULL,
  "secretIv" TEXT NOT NULL,
  "secretAuthTag" TEXT NOT NULL,
  "secretFingerprint" TEXT NOT NULL,
  "environment" "MerchantApiKeyEnvironment" NOT NULL,
  "status" "MerchantApiKeyStatus" NOT NULL DEFAULT 'ACTIVE',
  "name" TEXT,
  "secretKeyVersion" INTEGER NOT NULL DEFAULT 1,
  "lastUsedAt" TIMESTAMP(3),
  "expiresAt" TIMESTAMP(3),
  "revokedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "merchant_api_keys_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "merchant_api_keys_keyId_key" UNIQUE ("keyId"),
  CONSTRAINT "merchant_api_keys_merchantId_fkey"
    FOREIGN KEY ("merchantId") REFERENCES "merchants"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX "merchant_api_keys_merchantId_environment_status_idx"
  ON "merchant_api_keys"("merchantId", "environment", "status");

CREATE INDEX "merchant_api_keys_merchantId_createdAt_idx"
  ON "merchant_api_keys"("merchantId", "createdAt");
