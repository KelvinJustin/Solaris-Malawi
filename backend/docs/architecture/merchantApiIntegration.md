# Merchant Server Integration

This guide describes the merchant-facing server API that is implemented today. It is intentionally an implementation reference, not a roadmap: it distinguishes Solaris merchant API credentials from merchant login sessions, and hosted checkout from provider processing.

## 1. Integration model

Merchants call Solaris from a trusted backend using a server credential. Solaris creates a transaction and a short-lived hosted checkout session. The merchant redirects its customer to the returned `checkout_url`; the customer selects or completes payment on Solaris checkout.

```text
Merchant server
    │  Bearer API key + Idempotency-Key
    ▼
Solaris merchant API
    │  transaction + checkout session
    ▼
Solaris hosted checkout ──> registered payment adapter
    │
    └── merchant server checks payment status through Solaris API
```

The backend owns the transaction and payment lifecycle. Provider acceptance is not proof of payment. The browser returning from checkout is not proof of payment either.

## 2. Current scope and important boundaries

- The API accepts MWK payments in integer tambala and supported NOWPayments crypto transactions.
- Transaction creation requires an `APPROVED` merchant profile, including when a `TEST` API credential is used.
- `TEST` and `LIVE` are credential labels and authorization checks, not isolated payment data stores or independently configured provider environments. Do not assume a `TEST` key can never reach a real payment rail.
- The hosted checkout transaction-creation APIs return a checkout URL. Success and cancel URLs are not currently configurable.
- Merchants cannot yet register webhook endpoints or receive Solaris `payment.succeeded` / `payment.failed` deliveries. Use the authenticated status endpoints to retrieve the latest transaction status.
- Solaris verifies incoming NOWPayments IPNs and generic provider callbacks. These provider-to-Solaris callbacks are not merchant webhooks.
- OneKhusa Direct Push is registered behind the existing Airtel Money and TNM Mpamba rails, with one configured connector ID per rail and a shared API client. Initiation acceptance leaves the transaction in `PROCESSING`; verified OneKhusa success, failure, and reversal events drive the terminal lifecycle. Failed events without a source reference and unmatched reversals are retained for manual reconciliation. Configure the provider callback as described in [OneKhusa integration](./onekhusaIntegration.md).
- There are no publishable keys, frontend payment SDK, payment links independent of a transaction, refunds, or API-key scopes.

## 3. Credentials

### 3.1 Create a credential

Sign in to the Solaris dashboard and create an API credential through `POST /v1/merchants/api-keys` (the dashboard uses the same JWT-authenticated route). Select `TEST` or `LIVE`; LIVE credentials can only be created for an approved merchant.

The response contains a generated `keyId`, a `secret`, and the complete `apiKey`. The API key is shown once; copy it to a server-side secrets manager immediately. The current Bearer format is:

```text
sk_test_<24-hex-character-key-id>.<43-character-secret>
```

Use the complete `apiKey` value as the Bearer token. Never expose it in browser JavaScript, mobile app bundles, source control, or logs. Credential list/get endpoints return metadata only. Revoking a key prevents subsequent authentication.

The secret is encrypted in the database with AES-256-GCM using `MERCHANT_API_SECRET_ENCRYPTION_KEY`; it is not recoverable through the API. Keep the 32-byte Base64 key stable across deployments and do not commit it.

### 3.2 Credential management endpoints

These endpoints require a merchant JWT session, not a merchant API key:

| Method | Endpoint | Purpose |
|---|---|---|
| `POST` | `/v1/merchants/api-keys` | Create a credential; returns the full key once. |
| `GET` | `/v1/merchants/api-keys` | List credential metadata. |
| `GET` | `/v1/merchants/api-keys/:id` | Read one credential's metadata. |
| `DELETE` | `/v1/merchants/api-keys/:id` | Revoke a credential. |

### 3.3 Merchant server authentication

Send the full key in the standard Authorization header:

```http
Authorization: Bearer sk_test_<key-id>.<secret>
Content-Type: application/json
```

Bearer authentication checks that the credential exists, is active and unexpired, matches its TEST/LIVE prefix, and belongs to a usable merchant. LIVE credentials require an approved profile. The merchant API key is separate from the dashboard's `access_token` JWT cookie.

The previous HMAC request format remains accepted for compatibility on merchant API routes. It uses `X-Solaris-Key-Id`, `X-Solaris-Timestamp`, `X-Solaris-Nonce`, and `X-Solaris-Signature`; the signing procedure is documented in [API reference](./apiReference.md). New server integrations should use Bearer authentication.

## 4. Create a hosted checkout

The current checkout-session route is `POST /v1/merchant-api/checkout/sessions`.

It accepts the existing transaction DTO, not the proposed generic `amount`, `currency`, `success_url`, or `cancel_url` contract. For MWK, the amount is integer tambala:

```http
POST /v1/merchant-api/checkout/sessions
Authorization: Bearer sk_test_<key-id>.<secret>
Idempotency-Key: order-10452
Content-Type: application/json
```

```json
{
  "amountTambala": 2500000,
  "customerPhone": "+265991234567",
  "description": "Order 10452",
  "merchantReference": "order-10452"
}
```

`100 tambala = MWK 1.00`; this example requests MWK 25,000. The customer phone is optional and may be collected during checkout. For a crypto payment, use the transaction contract shown in the [NOWPayments guide](./nowpaymentsIntegration.md); the selected asset, network, and amount are fixed at creation.

**Successful response — `201 Created`:**

```json
{
  "publicReference": "sp_6f4894f6b4494cb49dc9a1f89ec7b264",
  "status": "CREATED",
  "amountTambala": 2500000,
  "currency": "MWK",
  "checkout_url": "https://checkout.example.com/checkout/<opaque-token>",
  "expires_at": "2026-12-04T01:00:00.000Z"
}
```

Redirect the customer to the returned `checkout_url`. Checkout sessions expire after 30 minutes by default. A request requires an `Idempotency-Key` of at most 255 characters. The key is unique per merchant and remains unique for the lifetime of the transaction record: repeating the same key with the same normalized request returns the existing transaction, while a different payload returns `409 Conflict`. If the prior checkout session is no longer active, the response may contain `checkout_url: null`; do not assume Solaris creates a replacement session.

The equivalent `POST /v1/payment-intents` endpoint returns a compact response with `id`, `status`, payment-type-specific amount fields, `checkout_url`, and `expires_at`. For MWK, those fields are `amountTambala` and `currency`; for crypto, they are `paymentType`, `provider`, `asset`, `network`, and decimal-string `amount`. Its `id` is the Solaris public reference. This endpoint uses the same transaction DTO, merchant approval requirement, idempotency behavior, and hosted checkout flow; it does not create an independently modeled PaymentIntent or add direct provider confirmation.

## 5. Retrieve payment status

Use either of these merchant API endpoints:

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/v1/payment-intents/:id` | Retrieve by Solaris public reference or internal transaction UUID. |
| `GET` | `/v1/merchant-api/checkout/sessions/:id` | Retrieve by public reference or internal transaction UUID. |
| `GET` | `/v1/merchant-api/transactions/:transactionId` | Retrieve transaction details by public reference or internal transaction UUID. |
| `GET` | `/v1/merchant-api/transactions` | List transactions with cursor pagination and filters. |

All reads are scoped to the authenticated merchant. The single-transaction response includes the public reference, payment amount fields, status, description, merchant reference, creation time, and processing time. Status values include `CREATED`, `PROCESSING`, `SUCCEEDED`, `FAILED`, `PENDING_RECONCILIATION`, and `REVERSED`.

`PROCESSING` means the provider accepted an initiation or is awaiting customer action; it is not success. Until Solaris merchant webhook delivery exists, poll the status endpoint with a reasonable interval and stop polling after a terminal state. Do not fulfill an order based solely on a browser redirect or checkout initiation response.

## 6. Idempotency and errors

Use one stable `Idempotency-Key` per logical order/payment creation and reuse it only when retrying the same request. The key is scoped to the merchant and persisted with the transaction, so use a new key for a new attempt.

Common responses:

| Status | Meaning |
|---|---|
| `400` | Invalid DTO, missing/invalid `Idempotency-Key`, unsupported asset/network, or malformed request. |
| `401` | Missing, invalid, expired, or revoked API credential. |
| `403` | Merchant profile is not approved for payment creation, or LIVE key use is not permitted. |
| `404` | Transaction does not exist for the authenticated merchant. |
| `409` | Idempotency key conflicts with an earlier, different request or the payment state prevents the operation. |
| `503` | Merchant API replay-protection service is unavailable for legacy HMAC authentication. |

## 7. Example server request

```bash
curl -X POST "https://api.example.com/v1/merchant-api/checkout/sessions" \
  -H "Authorization: Bearer $SOLARIS_API_KEY" \
  -H "Idempotency-Key: order-10452" \
  -H "Content-Type: application/json" \
  --data '{
    "amountTambala": 2500000,
    "description": "Order 10452",
    "merchantReference": "order-10452"
  }'
```

Store `SOLARIS_API_KEY` only in the merchant server's environment or secrets manager.

## 8. Not implemented

The following are useful future capabilities, not current API contracts:

- Merchant-configured webhook endpoints, event subscriptions, signing secrets, delivery retries, and delivery logs.
- Return/cancel URL configuration and redirect query parameters.
- Separate test/live transaction stores and provider credentials.
- A `pk_*` publishable credential or browser/mobile SDK.
- A normalized payment amount/currency DTO independent of the existing MWK-tambala and crypto-asset contracts.
- Webhook endpoint CRUD, event replay, refunds, and payment links that can be shared without a merchant-created transaction.
