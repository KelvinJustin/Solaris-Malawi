<p align="center">
  <img src="assets/logo.png" alt="Solaris Malawi" width="400">
</p>

# Solaris Malawi — Backend

The **Solaris Malawi Backend** is a NestJS 12 modular monolith providing a payment gateway API for the Malawian digital economy. It manages merchant authentication, onboarding and KYC compliance, administrative reviews, hosted checkout sessions, payment provider orchestration, and signed callback verification.

> **Looking for the full-stack setup?** See the project-wide [Root README](../README.md) for instructions on running both the backend and frontend together.

---

## Current Status & Capabilities

### Implemented
- **Merchant Auth:** Registration with single-use email-verification links, passwordless passkeys, password + email-OTP fallback, logout, and JWT session handling via HTTP-only cookies.
- **Separated Auth Features:** Merchant and admin authentication are grouped under `src/auth/merchant-auth/` and `src/auth/admin-auth/`; their API routes remain `/v1/auth/*` and `/v1/admin-auth/*`.
- **Merchant Profiles & KYC:** Profile creation/updates across business types (`INDIVIDUAL`, `SOLE_TRADER`, `PARTNERSHIP`, `LIMITED_COMPANY`, `NGO`), document upload via signed S3-compatible URLs (MinIO locally; Cloudflare R2 in production), and status lifecycle (`PENDING_SUBMISSION`, `SUBMITTED`, `UNDER_REVIEW`, `APPROVED`, `REJECTED`, `SUSPENDED`).
- **Admin Review:** Admin authentication, paginated merchant applications listing, review assignment, and approve/reject workflows with audit history.
- **Transactions & Hosted Checkout:** Cryptographically encrypted checkout tokens, idempotent transaction creation, hosted checkout session validation, and payment initiation.
- **Provider Orchestration:** A shared adapter contract and registry with TEST, NOWPayments, Airtel Money, and TNM Mpamba adapters. Airtel and TNM use OneKhusa Direct Push with separate connector IDs. OneKhusa callbacks verify event-specific raw-body HMAC-SHA512 signatures and handle success, failure, and reversal events with durable event audit.
- **Crypto-native NOWPayments:** Merchants can create crypto-denominated transactions with an exact asset/network and decimal amount. The backend passes that amount as NOWPayments `pay_amount`; its required USD price reference is informational and does not convert the payment or merchant balance to MWK. IPN success credits the merchant's original crypto asset/network. Live sandbox/production behavior still requires provider validation.
- **Persistence:** Relational modeling for merchants, payment lifecycle, versioned fee policies, and immutable double-entry payment postings via Prisma 7 & PostgreSQL.
- **Settlement Reconciliation:** Provider-neutral normalized provider and bank statement imports, payment matching, allocation, and approval/posting workflow. Provider- and bank-specific parsers remain integration points until real sanitized reports and documentation are available.

### Merchant server integration

Merchant server integrations use a `Bearer` credential returned once when an
API key is created:

```text
Authorization: Bearer sk_test_<24-hex-key-id>.<43-character-secret>
Idempotency-Key: order-10452
```

The existing `X-Solaris-*` signed request format remains supported for
compatibility. TEST and LIVE are credential labels and access checks, not
isolated payment environments. Payment creation still requires an approved
merchant profile, and the current implementation does not guarantee that TEST
credentials cannot reach a real downstream rail.

Server endpoints include:

- `POST /v1/payment-intents`
- `GET /v1/payment-intents/:id`
- `POST /v1/merchant-api/checkout/sessions`
- `GET /v1/merchant-api/checkout/sessions/:id`
- `GET /v1/merchant-api/transactions`
- `GET /v1/merchant-api/transactions/:transactionId`

Solaris does not yet deliver merchant-configured payment webhooks. Merchants
must use the authenticated status endpoints; provider callbacks into Solaris
are separate. The payment-intent endpoint accepts the existing transaction DTO,
not a generic amount/currency plus success/cancel URL contract. See
[Merchant Server Integration](./docs/architecture/merchantApiIntegration.md)
for credential handling, request examples, idempotency, exact route behavior,
and current limitations.

### Roadmap / Not Yet Implemented
- Live OneKhusa sandbox/production transaction validation and bank/provider-specific statement parsers. Do not infer report formats or reference conventions without provider/bank documentation and sanitized samples.
- Merchant fund release, withdrawals, refunds, reversals, available-balance operations, and public merchant balance APIs.
- Live NOWPayments sandbox/production verification and operational confirmation of public IPN reachability.

### V1 Ledger Foundation
Successful callbacks post balanced entries synchronously in the same PostgreSQL transaction as payment and attempt state changes. MWK payment creation stores an immutable fee snapshot using the active merchant override or platform default; the migration seeds a ZERO/MWK platform policy. Crypto payments use their separate crypto fee setting and native-asset ledger instead of an MWK fee snapshot. Provider-clearing accounts represent receivables, not settled cash. Legacy `MerchantLedger` balances are reported for reconciliation only and are never converted into opening balances.

No fee or ledger posting API is exposed. From `backend/`, create a new controlled policy version with the `seed:fees` command; new policies are inactive unless `--activate` is specified. The version and activation changes are audited.

```bash
npm run seed:fees -- --type PERCENTAGE --percentage-bps 200 --version 2 --source "approved pricing change" --activate
npm run seed:fees -- --type FIXED --fixed-tambala 50000 --version 1 --merchant-id <merchant-uuid> --source "approved merchant agreement" --activate
```

The historical backfill is report-only by default. Review its report and reconcile settlement, withdrawal, refund, adjustment, and legacy balances before applying or treating pending balances as authoritative.

```bash
npm run ledger:backfill
npm run ledger:backfill -- --apply
```

Provider-neutral settlement reconciliation and controlled posting are implemented separately from payment capture. OneKhusa reversals use compensating immutable MWK ledger postings. Provider/bank-specific statement parsers, merchant fund release, withdrawals, refunds, available-balance operations, and public ledger APIs are not implemented.

The NOWPayments adapter is registered alongside the test and mobile-money adapters. Merchants create a crypto transaction with a decimal-string amount and the supported asset/network; checkout initiation uses the saved pair and exact amount without asking for another ticker. NOWPayments requires a fiat `price_amount` even when `pay_amount` is supplied, so the adapter obtains a USD reference estimate from NOWPayments. The exact crypto amount is sent as `pay_amount`, and the reference estimate does not change payment denomination or ledger credit. The backend also logs availability by calling NOWPayments' public `/v1/status` endpoint at startup and every 60 seconds. The public IPN route is `/v1/provider-callbacks/nowpayments`; callbacks require a valid `x-nowpayments-sig` signature. Stale in-flight payments are reconciled by polling NOWPayments while the API key is configured. A `finished` result posts the crypto ledger capture atomically. `NOWPAYMENTS_FEE_BPS` defaults to `0`. Partial payments enter pending reconciliation. A refund IPN received after success is retained for manual handling; it does not change the successful state or automatically reverse the ledger. See [NOWPayments integration](docs/architecture/nowpaymentsIntegration.md) for request/response details.

OneKhusa is the upstream processor behind the existing `AIRTEL_MONEY` and `TN_MPAMBA` rails; it is not exposed as a new merchant-facing provider. The callback endpoint is `/v1/provider-callbacks/onekhusa`. Verified success callbacks capture the MWK ledger, failure callbacks finalize only when correlated by the stored source reference, and reversal callbacks move payment/attempt status to `REVERSED` while posting a compensating journal. Failed events without a source reference are retained as pending reconciliation instead of being guessed from phone or amount. See [OneKhusa integration](docs/architecture/onekhusaIntegration.md) for callback registration and configuration.

---

## Architecture & Modules

The backend is structured as a modular monolith where each domain feature is an isolated NestJS module under `src/`:

```text
Clients (Frontend / Merchant API)
  │
  ▼
Solaris API (/v1)
  │
  ├── auth/
  │   ├── merchant-auth/    # Merchant verification links, OTP login, JWT cookies
  │   └── admin-auth/       # Admin login, roles, and admin JWT
  ├── merchants/            # Business profile management & KYC document handling
  ├── admin/                # Merchant application review and approvals
  ├── transactions/         # Payment transactions & hosted checkout flow
  ├── payment-providers/    # Provider registry, TEST, NOWPayments, and OneKhusa adapters
  ├── config/               # Namespaced NOWPayments configuration
  ├── provider-callbacks/   # Signed webhook callback verification
  ├── settlements/          # Provider-neutral reconciliation and posting workflow
  ├── ledger/               # Fee snapshots and immutable double-entry posting
  ├── storage/              # S3-compatible pre-signed upload URLs
  ├── email/                # Nodemailer SMTP email delivery service
  ├── arcjet/               # Rate limiting, bot protection, & attack shielding
  └── database/             # Prisma client service & DB connection lifecycle
  │
  ▼
PostgreSQL 15+ (Prisma 7) + Redis for legacy HMAC nonce/replay protection
```

Authentication source layout:

```text
src/auth/
  merchant-auth/            # Merchant module, DTOs, current-user decorator
    jwt/                    # Merchant JWT strategy and guard
  admin-auth/               # Admin module, DTOs, and role authorization
    jwt/                    # Admin JWT strategy and guard
```

The feature modules are registered independently; moving them under `auth/` does not change their public route prefixes.

### Module Responsibilities

| Module | Primary Responsibility |
|---|---|
| `auth/merchant-auth` | Merchant registration, email verification links, email-OTP/TOTP login, passkeys, password hashing, JWT issue/revocation. |
| `auth/admin-auth` | Admin credential verification, role authorization, auth cookies, and JWT validation. |
| `merchants` | Business entity validation, KYC document requirements per business type, submission rules. |
| `admin` | Application queueing, starting reviews, approving profiles, rejecting profiles with audit logs. |
| `transactions` | Idempotent transaction generation, checkout session initialization, customer payment initiation. |
| `payment-providers` | Provider adapter abstraction and registry; includes TEST, NOWPayments, Airtel Money, and TNM Mpamba via OneKhusa. |
| `config` | Namespaced NOWPayments adapter configuration. |
| `provider-callbacks` | Provider-specific signature verification and idempotent lifecycle updates, including OneKhusa reversals. |
| `merchant-api` | AES-GCM credential storage, Bearer API key and legacy HMAC authentication, merchant API transaction routes. Legacy HMAC requests use Redis nonce replay protection. |
| `ledger` | Versioned fee snapshots, double-entry payment posting, and historical backfill primitives. |
| `settlements` | Normalized provider/bank imports, matching, allocations, approvals, and posting; provider-specific parsers are not included. |
| `storage` | S3-compatible client, generating pre-signed PUT URLs for KYC uploads (MinIO locally; Cloudflare R2 in production). |
| `email` | Transactional email delivery (registration verification links, login verification codes). |
| `arcjet` | Security middleware guarding against brute force attacks and malicious clients. |
| `database` | PostgreSQL connection pooling, Prisma client management, and health check integration. |

---

## Tech Stack

- **Runtime:** Node.js 24+
- **Language:** TypeScript 6
- **Framework:** NestJS 12
- **ORM:** Prisma 7
- **Database:** PostgreSQL
- **Infrastructure:** Redis is used for atomic nonce replay protection on the legacy HMAC merchant API authentication path. Bearer requests do not reserve Redis nonces.
- **Security:** Arcjet, bcrypt, crypto HMAC
- **File Storage:** S3-compatible storage through AWS S3 SDK (MinIO locally; Cloudflare R2 in production)
- **Testing:** Vitest 4, Supertest

---

## Local Setup

### 1. Prerequisites
- Node.js 24+ and npm
- PostgreSQL running locally or in Docker
- MinIO (or another configured S3-compatible service) when using the example local storage settings

### 2. Environment Configuration
From the `backend/` directory, copy the environment file:
```bash
cp .env.example .env    # On Windows: Copy-Item .env.example .env
```

Review and configure your `backend/.env` file. Essential configuration includes:
- `DATABASE_URL`: Connection string to your PostgreSQL instance.
- `FRONTEND_URL`: URL of the merchant dashboard (`http://localhost:5173`) for credentialed CORS.
- `JWT_SECRET` & `OTP_SECRET`: Secure random hex strings.
- `TOTP_ENCRYPTION_KEY`: Separate 32-byte Base64 AES-256-GCM key for authenticator secrets; keep it stable across deployments.
- `CHECKOUT_TOKEN_ENCRYPTION_KEY`: 32-byte Base64-encoded AES key.
- `MERCHANT_API_SECRET_ENCRYPTION_KEY`: Separate 32-byte Base64-encoded AES-256-GCM key for encrypted merchant API secrets. Keep it stable across deployments.
- `REDIS_HOST`, `REDIS_PORT`, and optional `REDIS_PASSWORD`: Redis connection used to fail closed on legacy HMAC merchant API replay protection.
- `SIGNING_SECRET`: Secret used for HMAC webhook verification.

For NOWPayments, configure `NOWPAYMENTS_API_KEY`, `NOWPAYMENTS_IPN_SECRET`, `NOWPAYMENTS_BASE_URL`, and `PUBLIC_API_BASE_URL`. The public API URL must use reachable HTTPS for sandbox IPNs as well as production. `NOWPAYMENTS_FEE_BPS` sets the approved crypto fee in basis points and defaults to `0`. The adapter obtains NOWPayments' required USD `price_amount` reference from its estimate API; it sends the exact merchant-entered crypto amount separately as `pay_amount`. This reference does not convert the payment or merchant balance to MWK. Never commit actual credentials.

### 3. Install Dependencies & Migrate Database
```bash
npm install
npx prisma generate --config prisma7.config.ts
npx prisma migrate deploy --config prisma7.config.ts
```

### 4. Seed Data (Optional)
```bash
npm run seed:admin       # Creates default seed admin (seed.admin@solaris.local / DevAdminPassword123!)
npm run seed:merchants   # Seeds test merchant accounts
npm run seed:profiles    # Seeds sample merchant business profiles
```

Merchant seed accounts use `DevSeedPassword123!`; their email addresses are marked verified.

### 5. Start Redis
If using Docker for Redis:
```bash
docker compose up -d redis
```

The Compose file starts Redis for legacy HMAC merchant API nonce replay protection. It does not start PostgreSQL, MinIO, or an SMTP capture service; start those separately or update `.env` to use reachable services. Redis failure rejects legacy HMAC requests; Bearer authentication does not depend on Redis.

### 6. Run the Application
```bash
# Development mode with hot-reload
npm run start:dev

# Production build and run
npm run build
npm run start:prod
```
`npm start` and `npm run start:prod` apply pending Prisma migrations before starting the API. They require `DATABASE_URL` to point to the intended database. The API will be available at `http://localhost:3000` with all routes prefixed with `/v1`. `npm run start:dev` does not apply migrations; apply them manually before using development mode.

### Logging

The backend uses Pino for structured NestJS and HTTP logs. Logs are written as JSON to stdout and to rotating files under `backend/logs` by default. Docker Compose mounts this directory so log files survive container recreation. Configure `LOG_LEVEL` (`info` by default) and `LOG_DIR` (`logs` by default) in the environment. Files rotate daily or at 20 MiB, with up to 14 rotated files retained. HTTP logs use route templates and omit credentials, cookies, and raw checkout tokens.

---

## API Catalog

All backend routes are versioned under `/v1`. The [Bruno API Collection](./api-collections/solaris/README.md) contains request and response templates for the routes below, including both MWK and crypto checkout variants. See the [API Reference](./docs/architecture/apiReference.md) for the consolidated contract.

### Merchant Authentication (`/v1/auth`)
| Method | Endpoint | Auth | Description |
|---|---|---|---|
| `POST` | `/v1/auth/register` | Public | Register a merchant with email, password, name, and phone. |
| `POST` | `/v1/auth/verify-email` | Public | Consume a single-use registration verification link. |
| `POST` | `/v1/auth/resend-verification` | Public | Request another email-verification link. |
| `POST` | `/v1/auth/login` | Public | Check credentials and return an email-OTP or TOTP challenge. |
| `POST` | `/v1/auth/verify-login` | Public | Validate email OTP and set the HTTP-only `access_token` cookie. |
| `POST` | `/v1/auth/verify-totp-login` | Public | Validate authenticator/recovery code and set the HTTP-only `access_token` cookie. |
| `POST` | `/v1/auth/passkeys/authentication/options` | Public | Start passwordless, discoverable passkey sign-in. |
| `POST` | `/v1/auth/passkeys/authentication/verify` | Public | Verify a passkey and set the HTTP-only `access_token` cookie. |
| `GET` | `/v1/auth/passkeys` | Merchant cookie | List registered passkeys. |
| `POST` | `/v1/auth/passkeys/registration/options` | Merchant cookie | Start passkey enrollment after password re-entry. |
| `POST` | `/v1/auth/passkeys/registration/verify` | Merchant cookie | Verify and save a passkey. |
| `DELETE` | `/v1/auth/passkeys/:id` | Merchant cookie | Remove a passkey after password re-entry. |
| `GET` | `/v1/auth/me` | Merchant cookie | Return current merchant identity. |
| `POST` | `/v1/auth/logout` | Merchant cookie | Revoke the current JWT and clear the cookie. |
| `DELETE` | `/v1/auth/account` | Merchant cookie | Soft-delete the authenticated merchant account. |

### Merchant Profile & KYC (`/v1/merchants`)
| Method | Endpoint | Auth | Description |
|---|---|---|---|
| `GET` | `/v1/merchants/profile` | Merchant cookie | Return profile and document metadata. |
| `PATCH` | `/v1/merchants/profile` | Merchant cookie | Update editable profile fields. |
| `POST` | `/v1/merchants/profile/submit` | Merchant cookie | Submit the profile and required documents for review. |
| `POST` | `/v1/merchants/documents/upload-url` | Merchant cookie | Create a signed upload URL and upload intent. |
| `PUT` | `{{uploadUrl}}` | Presigned URL | Upload document bytes directly to object storage; not a `/v1` backend route. |
| `POST` | `/v1/merchants/documents/:uploadId/complete` | Merchant cookie | Validate and finalize the uploaded file. |
| `GET` | `/v1/merchants/documents` | Merchant cookie | List document metadata and assessment states. |

### Merchant API Credentials (`/v1/merchants/api-keys`)
| Method | Endpoint | Auth | Description |
|---|---|---|---|
| `POST` | `/v1/merchants/api-keys` | Merchant cookie | Create a TEST or LIVE credential and return the full Bearer key once. LIVE credentials require an approved merchant profile. |
| `GET` | `/v1/merchants/api-keys` | Merchant cookie | List credential metadata owned by the authenticated merchant. |
| `GET` | `/v1/merchants/api-keys/:id` | Merchant cookie | Retrieve one credential's metadata; never returns the secret or ciphertext. |
| `DELETE` | `/v1/merchants/api-keys/:id` | Merchant cookie | Revoke the credential immediately while preserving its audit record. |

### Merchant API
| Method | Endpoint | Auth | Description |
|---|---|---|---|
| `POST` | `/v1/payment-intents` | Merchant API Bearer key or legacy HMAC | Create a payment and hosted checkout session; requires `Idempotency-Key`. |
| `GET` | `/v1/payment-intents/:id` | Merchant API Bearer key or legacy HMAC | Retrieve payment by public reference or internal UUID. |
| `POST` | `/v1/merchant-api/checkout/sessions` | Merchant API Bearer key or legacy HMAC | Create a hosted checkout session; requires `Idempotency-Key`. |
| `GET` | `/v1/merchant-api/checkout/sessions/:id` | Merchant API Bearer key or legacy HMAC | Retrieve checkout transaction by public reference or internal UUID. |
| `GET` | `/v1/merchant-api/transactions/:transactionId` | Merchant API Bearer key or legacy HMAC | Retrieve a public reference or internal UUID only when it belongs to the authenticated merchant. |
| `GET` | `/v1/merchant-api/transactions` | Merchant API Bearer key or legacy HMAC | Cursor-paginate the merchant's transactions with status, payment-method, reference, and date filters. |

New server integrations should use `Authorization: Bearer <full-api-key>`. The full credential is displayed once during key creation and is not included in list/get responses. The legacy signed request format remains available and requires `X-Solaris-Key-Id`, `X-Solaris-Timestamp`, `X-Solaris-Nonce`, and `X-Solaris-Signature`. Timestamp and nonce values must be fresh and unique. Its canonical HMAC input is:

```text
timestamp
nonce
HTTP_METHOD
REQUEST_PATH_AND_QUERY
SHA256_HEX_OF_RAW_REQUEST_BODY
```

Fields are newline-separated. The server validates the exact raw request body and method/path/query, applies a five-minute timestamp tolerance, and atomically reserves each nonce in Redis for five minutes. Redis failure rejects legacy HMAC requests. Bearer requests do not reserve Redis nonces. Secrets are encrypted with AES-256-GCM using `MERCHANT_API_SECRET_ENCRYPTION_KEY`; that key must remain stable and must not be stored in PostgreSQL or committed to source control.

### Admin & Compliance (`/v1/admin` & `/v1/admin-auth`)
| Method | Endpoint | Auth | Description |
|---|---|---|---|
| `POST` | `/v1/admin-auth/login` | Public | Admin login; sets the HTTP-only `admin_access_token` cookie. |
| `POST` | `/v1/admin-auth/logout` | Admin cookie | Revoke the admin session and clear its cookie. |
| `GET` | `/v1/admin-auth/me` | Admin cookie | Return current admin identity and role. |
| `GET` | `/v1/admin/merchant-applications` | `SUPER_ADMIN` or `COMPLIANCE` | List paginated submitted and in-review applications. |
| `GET` | `/v1/admin/merchant-applications/:profileId` | `SUPER_ADMIN` or `COMPLIANCE` | Return profile, merchant, documents, and review history. |
| `POST` | `/v1/admin/merchant-applications/:profileId/start-review` | `SUPER_ADMIN` or `COMPLIANCE` | Move a submitted application into `UNDER_REVIEW`. |
| `POST` | `/v1/admin/merchant-applications/:profileId/approve` | `SUPER_ADMIN` or `COMPLIANCE` | Approve an in-review application after document checks. |
| `POST` | `/v1/admin/merchant-applications/:profileId/reject` | `SUPER_ADMIN` or `COMPLIANCE` | Reject an in-review application with a reason. |
| `GET` | `/v1/admin/merchant-applications/:profileId/documents/:documentId/preview` | `SUPER_ADMIN` or `COMPLIANCE` | Generate a time-limited document preview URL. |

### Transactions & Checkout (`/v1/transactions` & `/v1/checkout`)
| Method | Endpoint | Auth | Description |
|---|---|---|---|
| `POST` | `/v1/transactions` | Merchant cookie | Create an MWK or crypto transaction; requires `Idempotency-Key`. |
| `GET` | `/v1/transactions/:reference` | Merchant cookie | Return the merchant's transaction summary and status. |
| `GET` | `/v1/checkout/:token` | Public | Validate a hosted checkout link and return payment details. |
| `POST` | `/v1/checkout/:token/pay` | Public + Arcjet | Initiate mobile-money or NOWPayments payment for the saved transaction. |
| `POST` | `/v1/provider-callbacks` | Signed callback | Verify and process the generic signed provider callback. |
| `POST` | `/v1/provider-callbacks/nowpayments` | NOWPayments IPN signature | Verify `x-nowpayments-sig` and process NOWPayments payment status. |

Create a crypto-denominated transaction by sending `paymentType: "CRYPTO"`, `provider: "NOWPAYMENTS"`, `asset`, `network`, and a positive decimal-string `amount` to `POST /v1/transactions`. The selected denomination and amount are persisted with that transaction. Checkout then calls `POST /v1/checkout/:token/pay` with `{ "provider": "NOWPAYMENTS" }` only; it must not choose a replacement ticker, network, or amount. When provider payment creation succeeds, the response includes `payment_instructions` with `paymentAddress`, `payAmount`, `asset`, `network`, and `expiresAt`. Provider rejection or an uncertain result has no payment instructions; the final payment outcome is delivered through the signed NOWPayments IPN. See [NOWPayments Crypto Integration](./docs/architecture/nowpaymentsIntegration.md) for request/response examples and status behavior.

### Settlement Operations (`/v1/admin/settlements`)

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| `POST` | `/v1/admin/settlements/provider-imports/normalized` | `OPERATIONS` | Import a normalized provider settlement report. |
| `POST` | `/v1/admin/settlements/bank-statements/normalized` | `OPERATIONS` | Import normalized bank statement lines. |
| `POST` | `/v1/admin/settlements/:batchId/reconcile` | `OPERATIONS` | Match provider settlement items to payment records. |
| `POST` | `/v1/admin/settlements/allocations` | `OPERATIONS` | Allocate a bank credit to a settlement batch. |
| `POST` | `/v1/admin/settlements/:batchId/approve` | `SUPER_ADMIN` | Approve a reconciled and fully allocated batch. |
| `POST` | `/v1/admin/settlements/:batchId/post` | `SUPER_ADMIN` | Post an approved batch to the ledger. |

Provider- and bank-specific parsers are not included until their documented formats and sanitized samples are available. These workflows do not release merchant funds. Settlement handlers currently return Prisma records with raw JavaScript `BigInt` amounts and no BigInt-to-JSON serializer is configured; response serialization may fail until those values are converted.

### Application Diagnostic

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| `GET` | `/v1/test` | Public | Returns a basic API-running message; this is not a dependency readiness check. |

For detailed request/response examples, open the [Bruno API Collection guide](./api-collections/solaris/README.md). Further implementation details are linked below.

---

## Testing

```bash
# Unit tests
npm run test

# Watch mode
npm run test:watch

# Code coverage report
npm run test:cov

# End-to-end (E2E) tests
npm run test:e2e

# PostgreSQL ledger, settlement, and NOWPayments integration tests
npm run test:ledger:integration
```

The integration command requires a dedicated local PostgreSQL test database; do not point it at a development or production database. NOWPayments unit tests mock the external API, so passing tests do not establish live-provider readiness.

---

## Code Quality & Formatting

```bash
# Type-aware linting with oxlint
npm run lint

# Format code with Prettier
npm run format
```

---

## Documentation

Detailed technical documents are stored in the `docs/` directory:
- [Bruno API Collection and endpoint examples](./api-collections/solaris/README.md)
- [Consolidated API Reference](./docs/architecture/apiReference.md)
- [Merchant Server Integration](./docs/architecture/merchantApiIntegration.md)
- [Architecture Overview](./docs/architecture/overview.md)
- [NOWPayments Crypto Integration](./docs/architecture/nowpaymentsIntegration.md)
- [NOWPayments Adapter](./docs/architecture/nowpaymentsAdapter.md)
- [Auth Contract & Cookies](./docs/architecture/authContract.md)
- [Admin Authentication Module](./docs/architecture/AdminAuthModule.md)
- [Merchant Module](./docs/architecture/merchantModule.md)
- [Admin Module](./docs/architecture/adminModule.md)
- [Transactions Module](./docs/architecture/transactionsModule.md)
- [Storage Module](./docs/architecture/storageModule.md)
- [Database Schema & Migrations](./docs/database/setup.md)
- [Ledger Module & Cutover Guide](./docs/architecture/ledgerModule.md)
- [Logging & Request Correlation](./docs/development/logging.md)
- [Development Workflow & Setup](./docs/development/setup.md)
- [Unit Testing Architecture](./docs/development/unitTesting.md)
- [Business Product Context](./docs/business/product-overview.md)
