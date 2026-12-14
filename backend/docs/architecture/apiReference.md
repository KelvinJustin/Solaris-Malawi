# Solaris API Reference

This document is the central endpoint index for the current backend implementation. Every route is versioned under `/v1` and the app is configured with URI versioning, so requests use paths such as `/v1/auth/login` rather than `/auth/login`.

Unless a route is explicitly public or identified as a merchant API route, a valid authentication cookie or JWT-bearing `Authorization` header is required. Merchant auth is issued in the `access_token` cookie; admin auth uses the `admin_access_token` cookie. Merchant API routes use server-side API keys, not JWT bearer tokens; see the [merchant integration guide](./merchantApiIntegration.md).

## 1. Route index

| Module | Method | Endpoint | Auth | Request contract | Primary response |
|---|---|---|---|---|---|
| App | `GET` | `/v1/test` | Public | none | simple API-running message; not a dependency readiness check |
| Auth | `POST` | `/v1/auth/register` | Public | `name`, `email`, `password`, `phone` | `201` with verification email status |
| Auth | `POST` | `/v1/auth/login` | Public | `email`, `password` | `201` with `SESSION`, `EMAIL_OTP`, or `TOTP` result |
| Auth | `POST` | `/v1/auth/verify-login` | Public | `email`, 6-digit `code` | verifies emailed OTP; returns `accessToken` + sets `access_token` cookie |
| Auth | `POST` | `/v1/auth/verify-totp-login` | Public | `challengeToken`, authenticator or recovery `code` | verifies TOTP and returns `accessToken` + sets `access_token` cookie |
| Auth | `POST` | `/v1/auth/password/change` | Merchant JWT | `currentPassword`, `newPassword` (10–100 characters) | verifies current password and updates password |
| Auth | `GET` | `/v1/auth/notifications/login-alerts` | Merchant JWT | none | current email login-alert preference |
| Auth | `PUT` | `/v1/auth/notifications/login-alerts` | Merchant JWT | `enabled` | updates email login-alert preference |
| Auth | `GET` | `/v1/auth/2fa/totp/status` | Merchant JWT | none | TOTP and recovery-code status |
| Auth | `POST` | `/v1/auth/2fa/totp/setup` | Merchant JWT | current `password` | TOTP enrollment QR, manual key, and expiry |
| Auth | `POST` | `/v1/auth/2fa/totp/verify-setup` | Merchant JWT | six-digit `code` | enables TOTP and returns recovery codes once |
| Auth | `POST` | `/v1/auth/2fa/totp/disable` | Merchant JWT | current `password`, fresh TOTP `code` | disables TOTP |
| Auth | `POST` | `/v1/auth/2fa/recovery-codes/regenerate` | Merchant JWT | current `password`, fresh TOTP `code` | replaces recovery codes and returns them once |
| Auth | `POST` | `/v1/auth/passkeys/authentication/options` | Public | none | discoverable WebAuthn sign-in options |
| Auth | `POST` | `/v1/auth/passkeys/authentication/verify` | Public | WebAuthn assertion response | verifies passkey and returns `accessToken` + sets `access_token` cookie |
| Auth | `GET` | `/v1/auth/passkeys` | Merchant JWT | none | registered credential metadata |
| Auth | `POST` | `/v1/auth/passkeys/registration/options` | Merchant JWT | current `password` | registration options; password re-authentication required |
| Auth | `POST` | `/v1/auth/passkeys/registration/verify` | Merchant JWT | credential `response`, passkey `name` | stores verified passkey |
| Auth | `DELETE` | `/v1/auth/passkeys/:id` | Merchant JWT | current `password` | removes the merchant's credential |
| Auth | `POST` | `/v1/auth/verify-email` | Public | `token` | verifies email; returns `accessToken` + sets `access_token` cookie for registration links |
| Auth | `POST` | `/v1/auth/resend-verification` | Public | `email` | generic success message; emails a verification link |
| Auth | `GET` | `/v1/auth/me` | Required | none | current merchant identity |
| Auth | `POST` | `/v1/auth/logout` | Required | none | clears cookie, returns success message |
| Auth | `DELETE` | `/v1/auth/account` | Required | none | soft-deletes the merchant account |
| Admin auth | `POST` | `/v1/admin-auth/login` | Public | `email`, `password` | sets `admin_access_token` cookie |
| Admin auth | `POST` | `/v1/admin-auth/logout` | Required | none | clears admin cookie, revokes token |
| Admin auth | `GET` | `/v1/admin-auth/me` | Required | none | current admin identity |
| Admin | `GET` | `/v1/admin/merchant-applications` | Required + role | `page`, `limit` query params | paginated applications |
| Admin | `GET` | `/v1/admin/merchant-applications/:profileId` | Required + role | path param `profileId` | single application |
| Admin | `POST` | `/v1/admin/merchant-applications/:profileId/start-review` | Required + role | path param `profileId` | review started payload |
| Admin | `POST` | `/v1/admin/merchant-applications/:profileId/approve` | Required + role | path param `profileId` | approval result |
| Admin | `POST` | `/v1/admin/merchant-applications/:profileId/reject` | Required + role | path param `profileId`, JSON `reason` | rejection result |
| Admin | `GET` | `/v1/admin/merchant-applications/:profileId/documents/:documentId/preview` | Required + role | path params `profileId`, `documentId` | signed preview URL |
| Merchants | `GET` | `/v1/merchants/profile` | Required | none | current merchant profile |
| Merchants | `PATCH` | `/v1/merchants/profile` | Required | partial `CreateProfileDto` data | updated profile |
| Merchants | `POST` | `/v1/merchants/profile/submit` | Required | none | submits for review |
| Merchants | `POST` | `/v1/merchants/documents/upload-url` | Required | JSON `type`, `contentType` | signed upload URL |
| Merchants | `POST` | `/v1/merchants/documents/:uploadId/complete` | Required | path param `uploadId` | finalize document upload |
| Merchants | `GET` | `/v1/merchants/documents` | Required | none | document list |
| Merchant API keys | `POST` | `/v1/merchants/api-keys` | Merchant JWT | JSON environment and optional name/expiry | creates TEST/LIVE key and returns full Bearer key once |
| Merchant API keys | `GET` | `/v1/merchants/api-keys` | Merchant JWT | none | credential metadata |
| Merchant API keys | `GET` | `/v1/merchants/api-keys/:id` | Merchant JWT | path param internal credential UUID | credential metadata |
| Merchant API keys | `DELETE` | `/v1/merchants/api-keys/:id` | Merchant JWT | path param internal credential UUID | revokes credential |
| Merchant API | `POST` | `/v1/payment-intents` | Merchant API key | transaction DTO + `Idempotency-Key` | payment record and hosted checkout URL |
| Merchant API | `GET` | `/v1/payment-intents/:id` | Merchant API key | public reference or internal transaction UUID | merchant-scoped transaction status |
| Merchant API | `POST` | `/v1/merchant-api/checkout/sessions` | Merchant API key | transaction DTO + `Idempotency-Key` | payment record and hosted checkout URL |
| Merchant API | `GET` | `/v1/merchant-api/checkout/sessions/:id` | Merchant API key | public reference or internal transaction UUID | merchant-scoped transaction status |
| Merchant API | `GET` | `/v1/merchant-api/transactions` | Merchant API key | status, payment type, reference/date filters, cursor, limit | cursor-paginated transactions |
| Merchant API | `GET` | `/v1/merchant-api/transactions/:transactionId` | Merchant API key | public reference or internal transaction UUID | merchant-scoped transaction details |
| Transactions | `POST` | `/v1/transactions` | Required | MWK: `amountTambala`; crypto: `paymentType`, `provider`, `asset`, `network`, decimal-string `amount` | payment session creation |
| Transactions | `GET` | `/v1/transactions/:reference` | Required | path param `reference` | transaction details |
| Checkout | `GET` | `/v1/checkout/:token` | Public | path param `token` | public checkout session metadata |
| Checkout | `POST` | `/v1/checkout/:token/pay` | Public | Mobile money: `provider`, `phoneNumber`; NOWPayments: `provider` only (crypto denomination was selected at transaction creation) | provider payment initiation; crypto success includes payment instructions |
| Provider callbacks | `POST` | `/v1/provider-callbacks` | Public, signed | raw JSON body + callback headers | callback acknowledgement |
| NOWPayments | `POST` | `/v1/provider-callbacks/nowpayments` | Public, signed | NOWPayments IPN body + `x-nowpayments-sig` | IPN acknowledgement |
| OneKhusa | `POST` | `/v1/provider-callbacks/onekhusa` | Public, signed | raw JSON body + three `x-onekhusa-*` headers | event acknowledgement/reconciliation status |
| Settlements | `POST` | `/v1/admin/settlements/provider-imports/normalized` | Admin `OPERATIONS` | normalized provider batch | imported batch |
| Settlements | `POST` | `/v1/admin/settlements/bank-statements/normalized` | Admin `OPERATIONS` | normalized bank statement | imported statement |
| Settlements | `POST` | `/v1/admin/settlements/:batchId/reconcile` | Admin `OPERATIONS` | batch identifier | reconciliation result |
| Settlements | `POST` | `/v1/admin/settlements/allocations` | Admin `OPERATIONS` | allocation request | allocation result |
| Settlements | `POST` | `/v1/admin/settlements/:batchId/approve` | Admin `SUPER_ADMIN` | batch identifier | approval result |
| Settlements | `POST` | `/v1/admin/settlements/:batchId/post` | Admin `SUPER_ADMIN` | batch identifier | posting result |

## 2. Related documents

- [authContract.md](./authContract.md)
- [AdminAuthModule.md](./AdminAuthModule.md)
- [adminModule.md](./adminModule.md)
- [merchantModule.md](./merchantModule.md)
- [merchantApiIntegration.md](./merchantApiIntegration.md)
- [transactionsModule.md](./transactionsModule.md)
- [nowpaymentsIntegration.md](./nowpaymentsIntegration.md)
- [overview.md](./overview.md)

## 3. API conventions

- JSON payloads are validated by NestJS `ValidationPipe` with `whitelist` and `forbidNonWhitelisted` enabled.
- Request bodies must match the DTO field names exactly.
- Provider callback endpoints have provider-specific signature contracts. The generic provider callback verifies its raw-body signature; NOWPayments verifies its `x-nowpayments-sig` IPN signature; OneKhusa verifies an event-specific HMAC-SHA512 signature over the exact raw body and checks the merchant-account header.
- Public checkout links are short-lived and expire after 30 minutes by default.
- MWK payment amounts use tambala. Crypto transaction amounts use positive decimal strings in the selected asset; see the [NOWPayments integration guide](./nowpaymentsIntegration.md).
- Merchant API credentials are server-side credentials, separate from merchant JWT cookies. Use `Authorization: Bearer <full-api-key>` for new integrations; legacy signed `X-Solaris-*` requests remain supported.
- TEST/LIVE key labels do not currently provide isolated payment data or downstream provider environments. Transaction creation requires an approved merchant in either mode.
- Merchant-configured outgoing webhooks are not implemented. Query payment status using the authenticated merchant API until delivery support is added.

## 4. Notes for frontend and integration clients

- Always include `credentials: 'include'` when using cookie-based auth endpoints.
- All auth cookies are `HttpOnly` and should not be read from JavaScript.
- WebAuthn uses `FRONTEND_URL` as its exact expected origin and hostname-based RP ID; production frontend origins must use HTTPS. The backend runtime must be Node.js 22 or newer.
- Password login uses email OTP unless TOTP is enabled. Keep `TOTP_ENCRYPTION_KEY` configured as the same stable 32-byte Base64 key in every backend instance; rotating it without re-encrypting stored secrets makes existing authenticator setups unusable.
- TOTP setup secrets and recovery codes are shown only during enrollment/regeneration. Do not store them in browser storage or logs.
- The transaction creation flow is idempotent only when the same `Idempotency-Key` header is reused with identical payload data.
- Merchant API keys are created/managed with a merchant JWT session; the complete API key is displayed only in the creation response. The transaction request itself uses the merchant API credential.
- Callback providers must send `x-provider-timestamp` and `x-provider-signature`; the server rejects stale or invalid signatures.
- NOWPayments asset, network, and amount are fixed when the merchant creates a transaction. Accepted initiation returns payment instructions but does not mean payment has completed. See [nowpaymentsIntegration.md](./nowpaymentsIntegration.md) for the API flow and IPN lifecycle.
- OneKhusa Direct Push is registered behind Airtel Money and TNM Mpamba. The event callbacks are `pushpayment.success`, `pushpayment.failed`, and `pushpayment.reversed`; see [onekhusaIntegration.md](./onekhusaIntegration.md) for headers, secrets, and lifecycle behavior.
- Settlement import/reconciliation endpoints accept normalized data only. Provider- and bank-specific parsers are not included until documented formats and sanitized samples are available. Operations users import/reconcile/allocate; super admins approve/post.
