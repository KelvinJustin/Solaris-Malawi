DELETE FROM "otp_challenges"
WHERE "purpose" = 'EMAIL_VERIFICATION';

CREATE TYPE "OtpPurpose_new" AS ENUM ('LOGIN');

ALTER TABLE "otp_challenges"
ALTER COLUMN "purpose" TYPE "OtpPurpose_new"
USING ("purpose"::text::"OtpPurpose_new");

DROP TYPE "OtpPurpose";
ALTER TYPE "OtpPurpose_new" RENAME TO "OtpPurpose";

CREATE TABLE "email_verification_tokens" (
    "id" UUID NOT NULL,
    "merchantId" UUID NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "continueToLogin" BOOLEAN NOT NULL DEFAULT false,
    "consumedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "email_verification_tokens_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "email_verification_tokens_tokenHash_key"
ON "email_verification_tokens"("tokenHash");

CREATE INDEX "email_verification_tokens_merchantId_createdAt_idx"
ON "email_verification_tokens"("merchantId", "createdAt");

CREATE INDEX "email_verification_tokens_expiresAt_idx"
ON "email_verification_tokens"("expiresAt");

ALTER TABLE "email_verification_tokens"
ADD CONSTRAINT "email_verification_tokens_merchantId_fkey"
FOREIGN KEY ("merchantId") REFERENCES "merchants"("id")
ON DELETE CASCADE ON UPDATE CASCADE;
