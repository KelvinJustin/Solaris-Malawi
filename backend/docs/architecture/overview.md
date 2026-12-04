# Solaris Architecture Overview

This document reflects the architecture currently implemented in the repository rather than a long-term idealized roadmap.

The implementation also contains granular API and module documentation under [docs/architecture](./). For endpoint-level contract details, see [apiReference.md](./apiReference.md), the [merchant server integration guide](./merchantApiIntegration.md), and the module guides for [authContract.md](./authContract.md), [adminModule.md](./adminModule.md), [merchantModule.md](./merchantModule.md), [transactionsModule.md](./transactionsModule.md), and [ledgerModule.md](./ledgerModule.md). Logging operations are documented in [development/logging.md](../development/logging.md).

## 1. Current system shape

Solaris is a modular monolith built with NestJS, TypeScript, PostgreSQL, and Prisma. Docker Compose provisions Redis, which supports nonce replay protection for legacy HMAC merchant API requests.

```text
Merchant or admin client
        │
        ▼
Solaris API (/v1)
        │
        ├── auth
        │   ├── merchant-auth
        │   └── admin-auth
        ├── merchant-api
        ├── merchants
        ├── admin
        ├── transactions
        ├── payment-providers
        │   ├── adapters/nowpayments
        │   └── adapters/onekhusa (shared API client + Airtel/TNM adapters)
        ├── config
        ├── provider-callbacks
        ├── settlements
        ├── ledger
        ├── storage
        ├── email
        └── arcjet
        │
        ▼
PostgreSQL + Prisma
        │
        └── Merchant, profile, document, review, payment, ledger, settlement, and callback data

Local development infrastructure:
- Redis via Docker Compose (used for replay protection on legacy HMAC merchant API requests)
- MinIO for uploaded KYC documents (Cloudflare R2 in production)
- SMTP server for email delivery
```

This architecture reflects the actual code in `src/app.module.ts` and the feature modules under `src/`.

Authentication code is grouped by principal: `src/auth/merchant-auth/` contains merchant authentication and its `jwt/` implementation, while `src/auth/admin-auth/` contains admin authentication, role authorization, and its own `jwt/` implementation. Both feature modules are registered independently. The physical folder layout does not change the `/v1/auth` and `/v1/admin-auth` route prefixes.

The merchant server API is a separate authentication principal. It accepts a Bearer API key (recommended for new server integrations) or the legacy signed `X-Solaris-*` format. API-key creation and revocation remain behind the merchant JWT session; see the [merchant integration guide](./merchantApiIntegration.md).

## 2. Implemented responsibilities

### Authentication, merchant, and onboarding domains

Authentication features are separated under `src/auth/merchant-auth/` and `src/auth/admin-auth/`. This is a source organization change only: merchant routes remain under `/v1/auth`, and admin routes remain under `/v1/admin-auth`. The `merchants` module handles:

- merchant profile creation and update
- submission validation and admin review transitions
- KYC document upload request generation and document status tracking

### Administration domain

The `auth/admin-auth` and `admin` modules handle:

- internal admin authentication
- role-based authorization
- review of merchant applications
- approval and rejection logic
- audit history for status transitions

### Payment domain

The `transactions`, `checkout`, `payment-providers`, `provider-callbacks`, `ledger`, and `settlements` modules implement:

- payment transaction creation and lookup
- hosted checkout sessions
- server-side merchant payment creation and status retrieval
- idempotent transaction creation boundaries
- provider adapter registration for TEST, NOWPayments, Airtel Money, and TNM Mpamba via OneKhusa
- signed generic provider callbacks, NOWPayments IPNs, and event-specific OneKhusa webhooks with guarded lifecycle transitions
- crypto-native payment amounts and ledger postings, with a provider-only USD reference estimate for NOWPayments invoice creation
- immutable double-entry payment postings and fee snapshots in `ledger`
- provider-neutral statement import, matching, allocation, approval, and posting in `settlements`

These are implemented payment and settlement lifecycles, but neither establishes production readiness by itself. Provider- and bank-specific statement parsers are not included.

## 3. Provider abstraction

The provider layer is implemented through a registry and adapter contract:

- `src/payment-providers/contracts/payment-provider.interface.ts`
- `src/payment-providers/registry/payment-provider.registry.ts`
- `src/payment-providers/adapters/test-provider.adapter.ts`

The registry exposes `TEST`, `NOWPAYMENTS`, `AIRTEL_MONEY`, and `TN_MPAMBA` adapters. The Airtel and TNM adapters share the OneKhusa client and use separate connector configuration. A Direct Push `I100` response means only that the prompt was dispatched; the transaction remains in `PROCESSING` until an authenticated OneKhusa event is processed. The public route `/v1/provider-callbacks/onekhusa` verifies event-specific HMAC-SHA512 signatures over raw bytes and checks the configured merchant account. Success/failure transitions are correlated by the stored source reference, rail connector, amount and MWK currency. Reversal callbacks update both status records and post an idempotent compensating MWK ledger journal. Failure events without a source reference are retained for manual reconciliation and never correlated by phone number or amount alone. See [onekhusaIntegration.md](./onekhusaIntegration.md) for the complete callback contract.

The NOWPayments adapter sends the merchant's exact crypto amount as `pay_amount`. Because NOWPayments requires a fiat `price_amount` even when `pay_amount` is set, the adapter obtains a USD reference estimate; that reference does not change the transaction denomination or ledger credit. The adapter persists crypto payment details and returns address/amount instructions to checkout. Its IPN endpoint is `/v1/provider-callbacks/nowpayments`; the `x-nowpayments-sig` signature is verified before processing. A `finished` status transitions the attempt/transaction and posts the crypto ledger capture in the same Prisma transaction. Partial payments enter pending reconciliation. Refund IPNs received after success are retained for manual handling and do not automatically change the successful state or reverse the ledger. See [nowpaymentsIntegration.md](./nowpaymentsIntegration.md) for API usage and configuration.

### Settlement reconciliation

The settlement module provides provider-neutral normalized import interfaces for provider settlement rows and bank statement rows, matching, allocation controls, and a role-gated approval/posting workflow. `OPERATIONS` can import and reconcile; `SUPER_ADMIN` can approve and post. The workflow does not release merchant funds. Provider and bank parsers, report columns, and reference conventions remain undefined until their documentation and sanitized samples are available.

## 4. Callback processing

Callback handling is implemented in `src/provider-callbacks/provider-callbacks.service.ts` and is designed to:

- verify HMAC signatures against the raw request body
- reject expired or invalid timestamps
- ignore duplicates when the final outcome is unchanged
- guard against stale or contradictory state changes with transactional updates
- persist sanitized OneKhusa event audit fields and idempotently process success, failure, and reversal notifications

This protects the payment state from race conditions and duplicate callback payloads.

## 5. Ledger and financial cutover

The `ledger` module is called by MWK payment creation and successful callback processing. MWK fee policies are resolved and snapshotted when an MWK payment is created; crypto payments use their separate crypto fee setting and native-asset ledger. Only a valid successful callback creates a payment posting. The callback's payment, attempt, entries, ledger transaction, and balance projections commit or roll back together.

The V1 posting debits provider clearing and credits merchant pending settlement plus nonzero platform fee revenue. Provider clearing is a receivable, not proof of cash settlement. Historical backfill is controlled and dry-run by default. The legacy `MerchantLedger` is retained for reconciliation and is not imported as an opening balance. See [ledgerModule.md](./ledgerModule.md) for the account model, operational commands, backfill rules, and cutover limitations.

Provider-neutral settlement reconciliation and controlled posting are implemented separately from payment capture. Provider/bank-specific statement parsers, merchant fund release, withdrawals, refunds, available-balance operations, and public ledger APIs are not implemented.

## 6. Storage layer

The `storage` module uses AWS S3 SDK against MinIO locally or Cloudflare R2 in production:

- pre-signed upload URLs
- signed download URLs
- metadata inspection
- file-signature validation for PDF/JPEG/PNG uploads
- cleanup for rejected or invalid uploads

The actual document upload flow is implemented, but it remains a backend-only storage workflow. It is not yet a full user-facing file management UI.

## 7. Important limitations

The current repository does not yet implement:

- merchant fund release, withdrawals, refunds, and available-balance APIs
- automatic ledger reversal handling for non-OneKhusa refunds or disputes
- live NOWPayments sandbox/production verification and public IPN reachability checks
- durable asynchronous worker infrastructure for unrelated retries and webhook delivery
- merchant-configured outbound payment webhooks or separate TEST/LIVE payment environments
- production deployment hardening or multi-service operations

NOWPayments requires a fiat `price_amount`; the adapter obtains a USD reference estimate from the provider and supplies the exact crypto input separately as `pay_amount`. This reference is not an MWK conversion and does not determine the crypto ledger credit. Live provider sandbox/production behavior and public IPN delivery still need operational validation.
OneKhusa callback handling is implemented, but sandbox event delivery and production reachability still require operational validation. Callback events without reliable correlation remain pending for manual reconciliation.

The architecture is therefore current and valid for the implemented code, but it is not a complete production payment platform design document.

## 8. Design direction

The project is intentionally a modular monolith for now. It keeps separate business domains and allows later extraction if the operational need becomes real. The codebase already reflects this boundary-oriented structure without requiring distributed services today.