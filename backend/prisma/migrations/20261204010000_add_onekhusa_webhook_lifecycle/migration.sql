ALTER TYPE "PaymentStatus" ADD VALUE 'REVERSED';
ALTER TYPE "PaymentAttemptStatus" ADD VALUE 'REVERSED';
ALTER TYPE "LedgerTransactionType" ADD VALUE 'PAYMENT_REVERSAL';

CREATE TABLE "onekhusa_webhook_events" (
    "id" UUID NOT NULL,
    "event_hash" TEXT NOT NULL,
    "event" TEXT NOT NULL,
    "processing_status" TEXT NOT NULL DEFAULT 'PROCESSING',
    "merchant_account_number" TEXT NOT NULL,
    "connector_id" INTEGER NOT NULL,
    "source_reference_number" TEXT,
    "merchant_reference_number" TEXT,
    "transaction_reference_number" TEXT,
    "transaction_amount" TEXT,
    "transaction_status_code" TEXT,
    "response_code" TEXT NOT NULL,
    "payment_transaction_id" UUID,
    "processing_message" TEXT,
    "received_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "onekhusa_webhook_events_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "onekhusa_webhook_events_event_hash_key"
ON "onekhusa_webhook_events"("event_hash");

CREATE INDEX "onekhusa_webhook_events_processing_status_received_at_idx"
ON "onekhusa_webhook_events"("processing_status", "received_at");

CREATE INDEX "onekhusa_webhook_events_source_reference_number_idx"
ON "onekhusa_webhook_events"("source_reference_number");

CREATE INDEX "onekhusa_webhook_events_payment_transaction_id_received_at_idx"
ON "onekhusa_webhook_events"("payment_transaction_id", "received_at");

ALTER TABLE "onekhusa_webhook_events"
ADD CONSTRAINT "onekhusa_webhook_events_payment_transaction_id_fkey"
FOREIGN KEY ("payment_transaction_id") REFERENCES "payment_transactions"("id")
ON DELETE SET NULL ON UPDATE CASCADE;
