ALTER TABLE "merchants"
ADD COLUMN "passwordChangedAt" TIMESTAMP(3);

CREATE TABLE "password_reset_tokens" (
    "id" UUID NOT NULL,
    "merchantId" UUID NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "usedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "password_reset_tokens_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "password_reset_tokens_tokenHash_key"
ON "password_reset_tokens"("tokenHash");

CREATE INDEX "password_reset_tokens_merchantId_usedAt_idx"
ON "password_reset_tokens"("merchantId", "usedAt");

CREATE INDEX "password_reset_tokens_expiresAt_idx"
ON "password_reset_tokens"("expiresAt");

ALTER TABLE "password_reset_tokens"
ADD CONSTRAINT "password_reset_tokens_merchantId_fkey"
FOREIGN KEY ("merchantId") REFERENCES "merchants"("id")
ON DELETE CASCADE ON UPDATE CASCADE;
