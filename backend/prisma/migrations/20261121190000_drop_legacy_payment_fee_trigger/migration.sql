-- Fee snapshots now live in denomination-specific detail tables.
DROP TRIGGER "payment_transactions_fee_snapshot_immutable"
  ON "payment_transactions";

DROP FUNCTION "prevent_payment_fee_snapshot_mutation"();
