ALTER TABLE "payment_attempts"
ADD COLUMN "provider_request_reference" TEXT;

CREATE UNIQUE INDEX "payment_attempts_provider_provider_request_reference_key"
ON "payment_attempts"("provider", "provider_request_reference");
