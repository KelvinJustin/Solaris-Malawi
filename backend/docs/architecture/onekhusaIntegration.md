# OneKhusa Direct Push Integration

OneKhusa is the upstream processor for Solaris's existing `AIRTEL_MONEY` and
`TN_MPAMBA` payment rails. It is not a new merchant-facing `PaymentProvider`.
Each Solaris rail uses its own configured OneKhusa connector ID while sharing
the API client and token cache.

## 1. Initiation and payment status

Solaris sends a Direct Push request to OneKhusa after the customer selects
Airtel Money or TNM Mpamba at hosted checkout. An `I100` response means only
that OneKhusa dispatched the USSD prompt. The payment remains `PROCESSING`
until a verified webhook establishes its outcome.

Solaris generates and stores a provider request reference in the 5-25
character range accepted by OneKhusa. This source reference is used for
correlation; the provider's `transactionReferenceNumber` is stored separately
as the actual provider transaction reference after a confirmed outcome.

## 2. Callback registration

Register this public HTTPS endpoint in the OneKhusa merchant configuration:

```text
https://<public-api-domain>/v1/provider-callbacks/onekhusa
```

For local sandbox work, expose the API through a public HTTPS tunnel and
register the resulting tunnel URL with the same path. Do not configure
`/v1/provider-callbacks` (the generic simulator callback) or the NOWPayments
IPN route for OneKhusa.

Subscribe/register all three event types:

- `pushpayment.success`
- `pushpayment.failed`
- `pushpayment.reversed`

The receiver expects these headers:

| Header | Purpose |
|---|---|
| `X-OneKhusa-Webhook-Event` | Event name; selects the event-specific secret and status validation. |
| `X-OneKhusa-Webhook-Signature` | Hex-encoded HMAC-SHA512 signature of the exact raw request body. |
| `X-OneKhusa-Merchant-Account-Number` | Eight-digit OneKhusa merchant account; must match Solaris configuration. |

## 3. Secrets and environment

Configure these values in the backend environment. Each webhook secret must
match the secret registered for its corresponding event in OneKhusa.

```env
ONEKHUSA_BASE_URL=https://api.onekhusa.com/sandbox/v1
ONEKHUSA_API_KEY=
ONEKHUSA_API_SECRET=
ONEKHUSA_ORGANISATION_ID=
ONEKHUSA_MERCHANT_ACCOUNT_NUMBER=
ONEKHUSA_CAPTURED_BY=
ONEKHUSA_AIRTEL_CONNECTOR_ID=
ONEKHUSA_TNM_CONNECTOR_ID=
ONEKHUSA_WEBHOOK_SUCCESS_SECRET=
ONEKHUSA_WEBHOOK_FAILED_SECRET=
ONEKHUSA_WEBHOOK_REVERSED_SECRET=
```

Production uses `https://api.onekhusa.com/live/v1` and production account,
connector, API, and webhook-secret values. Keep all credentials in a secrets
manager or untracked `.env`; never commit them. Restart the backend after
changing configuration. Run the new database migration before enabling the
callbacks:

```powershell
npx prisma generate
npx prisma migrate deploy
```

## 4. Signature and request validation

Solaris computes HMAC-SHA512 over the exact raw request bytes with the secret
for the event header and compares the received hexadecimal signature using a
timing-safe comparison. The raw body is captured by NestJS; reserializing the
parsed JSON before signature verification is not equivalent and must not be
used.

The receiver also validates the event-specific `transactionStatusCode`
(`S`, `F`, or `R`), payload shape, configured merchant-account header, connector
ID, transaction amount, currency, and provider references. A success or
reversal event requires a source reference and provider transaction reference.

## 5. Event lifecycle

### `pushpayment.success`

Solaris matches `sourceReferenceNumber` to the stored provider request
reference, then checks the connector against the matched rail, the amount
against the stored MWK amount, and the transaction reference against any
existing provider reference. It atomically marks the attempt and transaction
`SUCCEEDED` and posts the immutable MWK fee snapshot to the ledger. A repeated
success is idempotent and cannot post capture twice.

### `pushpayment.failed`

When the callback includes a source reference and passes the same correlation
checks, Solaris marks the attempt and transaction `FAILED` without posting a
successful-payment ledger entry. OneKhusa's documented failure example omits
`sourceReferenceNumber`; that event is acknowledged and retained as
`PENDING_RECONCILIATION`. Solaris does not guess the payment from phone number,
amount, or merchant reference alone.

### `pushpayment.reversed`

Solaris applies a reversal only to the matching `SUCCEEDED` attempt and
transaction and verifies the provider transaction reference. It atomically
marks both records `REVERSED` and creates a balanced compensating
`PAYMENT_REVERSAL` ledger posting by inverting the original capture entries.
The unique payment/reversal posting key makes repeated reversals idempotent.
An unmatched or out-of-order reversal is retained for reconciliation without
changing payment or ledger state.

## 6. Event audit, acknowledgement, and errors

The `onekhusa_webhook_events` table stores a SHA-256 event/body hash, event
name, merchant account, connector, references, amount, status/response codes,
processing outcome, and associated transaction when available. It deliberately
does not store the raw body, payer name, phone number, or account number.

Successfully handled and pending-reconciliation events receive HTTP `200` and
a response shaped like:

```json
{
  "received": true,
  "duplicate": false,
  "pendingReconciliation": false
}
```

An uncorrelated failure or reversal returns `pendingReconciliation: true`.
Malformed payloads return `400`; invalid signatures or merchant-account headers
return `401`; contradictory stored payment data returns `409`. A transient
database/ledger error fails the request so OneKhusa can retry; payment,
attempt, audit outcome, and ledger changes are transactional.

The event audit is an internal operational record; there is no public webhook
inspection endpoint. Reconciliation of events without a safe transaction match
must be performed against the stored audit record and provider records.

## 7. Related implementation

- Callback controller/service: `src/provider-callbacks/`
- Signature, event, and payload utilities:
  `src/payment-providers/adapters/onekhusa/onekhusa-webhook.util.ts`
- OneKhusa environment configuration: `src/config/onekhusa.config.ts`
- Payment and attempt states, webhook audit model, and migration:
  `prisma/schema.prisma` and `prisma/migrations/`
- Compensating MWK ledger posting: `src/ledger/ledger-posting.service.ts`
- Public API route index: [apiReference.md](./apiReference.md)
