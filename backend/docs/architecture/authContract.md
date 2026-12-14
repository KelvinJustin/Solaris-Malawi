# Solaris Malawi — Authentication API Contract

**Document:** Authentication API Contract
**Backend:** NestJS REST API
**Frontend:** Separate React application
**Development API URL:** `http://localhost:3000/v1` (every route is under the `/v1` URI version prefix)
**Authentication:** JWT in an HTTP-only cookie

---

## 1. Authentication Overview

Merchants can sign in with a registered passkey or with their password.
Password sign-in issues the session immediately unless the merchant has
enabled authenticator TOTP, which adds a second factor; passkey sign-in
remains a separate passwordless route. All successful methods issue the same
cookie-based JWT session.

- **Password:** `POST /auth/login` validates credentials, then picks the
  second factor by account state: TOTP enabled → short-lived challenge;
  passkey registered → session issued immediately (`{ "method": "SESSION" }`);
  otherwise (new accounts, no 2FA, no passkey) → emailed OTP challenge
  (`{ "method": "EMAIL_OTP" }`) verified by `POST /auth/verify-login`.
- **Password + TOTP:** `POST /auth/login` returns a short-lived challenge without
  sending an email. `POST /auth/verify-totp-login` accepts an authenticator or
  single-use recovery code and issues the cookie only after successful
  verification.
- **Password + email OTP:** `POST /auth/login` creates a 10-minute, single-use
  code and emails it. `POST /auth/verify-login` accepts the 6-digit code
  (max 5 attempts) and issues the session only after it matches.
- **Passkey:** `POST /auth/passkeys/authentication/options` starts discoverable
  sign-in; `POST /auth/passkeys/authentication/verify` verifies the assertion
  and issues the same cookie.

Registration is completed with a single-use magic link sent by email. After the user confirms the link on the frontend, `POST /auth/verify-email` verifies the address and starts a session (HTTP-only `access_token` cookie). Verification links sent by the resend endpoint never start a session; after confirming, the merchant returns to password login (plus TOTP when enabled). The link's behavior is stored server-side and cannot be changed by the client.

Authenticated merchants can change their password by submitting the current
password and a new password of at least 10 characters to
`POST /auth/password/change`. Email login alerts are enabled by default and can
be toggled through the authenticated `/auth/notifications/login-alerts`
endpoints. When enabled, a branded email is sent after successful password,
TOTP, or passkey sign-in; alert delivery does not block sign-in.

> All paths in this document are relative to `/v1` (e.g. `POST /auth/login` is `POST /v1/auth/login`).

The JWT strategy accepts tokens from two sources: the `access_token` cookie, or an `Authorization: Bearer <token>` header. Every session-issuing endpoint sets the cookie AND returns the JWT in the response body; the browser client stores it and sends it as a Bearer header because the cookie is third-party (and therefore unreliable) when the frontend and API are on different sites.

### Merchant API credentials are separate

The merchant API also accepts a server-side credential through
`Authorization: Bearer <full-api-key>`. This is not a merchant JWT and must not
be used as a dashboard session. Create/revoke API credentials through the
JWT-authenticated `/v1/merchants/api-keys` routes; the full API key is returned
only by the create response. Use the complete value as the Bearer token and
store it only on a trusted merchant server.

The legacy merchant API HMAC header flow remains supported for compatibility.
It is a separate authentication mechanism from both dashboard JWT sessions and
the new API-key Bearer format. See
[Merchant Server Integration](./merchantApiIntegration.md) for credential
lifecycle, allowed merchant API routes, and the current TEST/LIVE limitations.

### Endpoint Table

| Method | Endpoint | Purpose | Auth Required |
|---|---|---|---|
| `POST` | `/auth/register` | Create a merchant account | No |
| `POST` | `/auth/verify-email` | Consume a single-use email-verification link | No |
| `POST` | `/auth/resend-verification` | Email a fresh verification link | No |
| `POST` | `/auth/login` | Validate credentials; issue session, or return TOTP/email-OTP challenge | No |
| `POST` | `/auth/verify-login` | Verify the emailed login code and issue the JWT session | No |
| `POST` | `/auth/verify-totp-login` | Verify TOTP/recovery code and issue JWT cookie | No |
| `POST` | `/auth/password/change` | Change password after current-password verification | Yes |
| `GET` | `/auth/notifications/login-alerts` | Read email login-alert preference | Yes |
| `PUT` | `/auth/notifications/login-alerts` | Update email login-alert preference | Yes |
| `GET` | `/auth/2fa/totp/status` | Read authenticator and recovery-code status | Yes |
| `POST` | `/auth/2fa/totp/setup` | Start password-reauthenticated TOTP setup | Yes |
| `POST` | `/auth/2fa/totp/verify-setup` | Verify the new authenticator and enable TOTP | Yes |
| `POST` | `/auth/2fa/totp/disable` | Disable TOTP after password and TOTP re-entry | Yes |
| `POST` | `/auth/2fa/recovery-codes/regenerate` | Replace recovery codes after password and TOTP re-entry | Yes |
| `POST` | `/auth/passkeys/authentication/options` | Start passwordless passkey sign-in | No |
| `POST` | `/auth/passkeys/authentication/verify` | Verify a passkey assertion and issue JWT cookie | No |
| `GET` | `/auth/passkeys` | List the merchant's registered passkeys | Yes |
| `POST` | `/auth/passkeys/registration/options` | Start password-reauthenticated passkey enrollment | Yes |
| `POST` | `/auth/passkeys/registration/verify` | Verify and save a new passkey | Yes |
| `DELETE` | `/auth/passkeys/:id` | Remove a passkey after password re-entry | Yes |
| `GET` | `/auth/me` | Retrieve current merchant identity | Yes |
| `POST` | `/auth/logout` | Revoke the token and clear the auth cookie | Yes |
| `DELETE` | `/auth/account` | Soft-delete the merchant account | Yes |

All endpoints are protected by `ArcjetGuard` (rate limiting, bot detection) at the controller level. `/auth/me` stacks `ArcjetGuard` then `JwtAuthGuard` explicitly — order matters, Arcjet runs first.

### Frontend Security Requirements

The frontend must **not**:
- Store JWTs in `localStorage` or `sessionStorage`.
- Expect the JWT in a response body.
- Attempt to read the HTTP-only cookie via JavaScript.
- Assume authentication succeeded before the login proof is verified — the cookie is issued only after a valid passkey assertion, email OTP, TOTP code, or recovery code.

The frontend must:
- Include credentials on every request that sends or receives the cookie.
- Call `GET /auth/me` on application start to restore authentication state.
- Treat `401 Unauthorized` on any protected endpoint as an authentication failure.
- Clear in-memory merchant identity after logout.
- Distinguish authentication failures from network and server errors.
- Keep passkey credential data and WebAuthn challenges on the server; only the browser's ceremony response is sent to the API.
- Keep the TOTP login challenge in memory and never persist the setup secret, QR code, or recovery codes in browser storage.

### Passkey security and configuration

- Passkey authentication is discoverable and does not ask for an email address.
- Registration requires a signed-in merchant to re-enter their current password.
  Removing a credential also requires password re-entry. Multiple passkeys are
  supported, and the password + email-OTP route remains available as fallback.
- Registration requires a discoverable credential and user verification;
  authentication also requires user verification. This allows synced passkeys
  and requires the authenticator to verify the user with a PIN or biometric.
  Attestation is set to `none`.
- Challenges are persisted in PostgreSQL, expire after five minutes, and are
  atomically consumed before response verification. Challenge state is therefore
  not lost on process restart and cannot be replayed.
- The RP ID is the hostname of `FRONTEND_URL`; the expected WebAuthn origin is
  its exact origin. HTTPS is required except for localhost development. If the
  frontend host changes, credentials registered for the old RP ID cannot be
  used at the new host.
- No additional WebAuthn environment variable is required. `FRONTEND_URL` must
  be configured to the actual frontend origin in each environment.

---

## 2. Endpoint Specifications

### 2.1 Register

**`POST /auth/register`**

**Request body:**
```json
{
  "name": "Example Business",
  "email": "merchant@example.com",
  "password": "ExamplePassword123!",
  "phone": "+265991234567"
}
```

**Successful response — `201 Created`:**
```json
{
  "message": "Verification email sent",
  "email": "merchant@example.com"
}
```

**Errors:**

| Status | Meaning |
|---|---|
| `400 Bad Request` | Validation failed |
| `409 Conflict` | Email or phone already registered |

**Frontend behavior:**
1. Validate fields before submitting.
2. On success, inform the merchant to check their email and open the verify-email screen.
3. Registration itself does not create a session; the session starts after the emailed link is opened and confirmed (section 2.2), after which the merchant is redirected to the dashboard.

---

### 2.2 Verify Email

**`POST /auth/verify-email`**

Consumes the single-use token from the email link and verifies mailbox ownership. The GET of the frontend link is read-only; the user must confirm on the page before the frontend submits this POST. Initial registration links start a session. All resent links return the merchant to the password + login-OTP flow without creating a session.

**Request body:**
```json
{
  "token": "base64url-encoded-random-token"
}
```

**Successful response — `201 Created`:**
```json
{
  "message": "Email verified successfully",
  "email": "merchant@example.com",
  "redirectTo": "/home"
}
```
For registration links, the response sets the HTTP-only `access_token` cookie and includes `accessToken` in the body. The frontend calls `GET /auth/me` and opens the dashboard. For any resent link, no cookie is set and `redirectTo` is `/login`; the response includes the email for prefilling the login form.

Tokens are random, stored only as SHA-256 digests, expire after 10 minutes, and are single-use. The API answers `401` for invalid, expired, consumed, or already-verified tokens.

**Errors:**

| Status | Meaning |
|---|---|
| `400 Bad Request` | Validation failed |
| `401 Unauthorized` | Link invalid, expired, already consumed, or email already verified |

**Notes:**
- Opening the link with GET does not consume it; the frontend requires a confirmation action before POSTing the token, which avoids email scanners consuming it.
- The raw token is never stored in the database; requesting another link invalidates prior unconsumed links.

---

### 2.2b Resend Verification Link

**`POST /auth/resend-verification`** — body `{ "email": "merchant@example.com" }`.

Always answers `200` with a generic message whether or not the account exists, is already verified, or is inside the cooldown (no account enumeration). Resent links return the merchant to login and do not start a session. At most one email per minute per account; older unused links are invalidated. `503` if the email cannot be sent.

---

### 2.3 Login

**`POST /auth/login`**

Validates email and password, then chooses the second factor:

- **TOTP enabled** → returns a short-lived challenge for `POST /auth/verify-totp-login`.
- **Passkey registered** → issues the session immediately (`SESSION`).
- **Otherwise** → creates a 10-minute single-use OTP, emails it, and returns an `EMAIL_OTP` challenge for `POST /auth/verify-login`.

**Request body:**
```json
{
  "email": "merchant@example.com",
  "password": "ExamplePassword123!"
}
```

**Successful password response — `201 Created`** + `Set-Cookie: access_token=<jwt>` (passkey holders only):
```json
{
  "method": "SESSION",
  "accessToken": "<jwt>",
  "redirectTo": "/home"
}
```

When the merchant has no passkey or TOTP, no cookie is set yet. The response is:

```json
{
  "method": "EMAIL_OTP",
  "message": "Login verification code sent",
  "email": "merchant@example.com"
}
```

When TOTP is enabled, no cookie is set. The response is:

```json
{
  "method": "TOTP",
  "challengeToken": "short-lived-random-challenge"
}
```

**Errors:**

| Status | Meaning |
|---|---|
| `400 Bad Request` | Validation failed |
| `401 Unauthorized` | Invalid credentials, or email not yet verified |

The JWT is delivered in the HTTP-only cookie and also returned as `accessToken` in the body for Bearer-header authentication (required when third-party cookies are unavailable).

**Frontend behavior:**
1. Submit credentials with `credentials: 'include'`.
2. For `SESSION`, call `GET /auth/me` to retrieve the merchant identity, then navigate to the dashboard.
3. For `EMAIL_OTP`, show the "Check your email" code step; "Send a new code" replays `POST /auth/login` with the same credentials.
4. For `TOTP`, show the authenticator/recovery-code step and do not navigate yet.
5. On `401`, display a generic invalid credentials message (do not distinguish "wrong password" from "no account").

---

### 2.3a Email OTP login

**`POST /auth/verify-login`**

Second step for merchants without TOTP or a passkey. Verifies the 6-digit
code emailed by `POST /auth/login`.

**Request body:**
```json
{
  "email": "merchant@example.com",
  "code": "123456"
}
```

**Successful response — `200 OK`** + `Set-Cookie: access_token=<jwt>`:
```json
{
  "message": "Login successful",
  "redirectTo": "/home",
  "accessToken": "<jwt>"
}
```

Challenges expire after 10 minutes, are single-use, and allow 5 attempts.
A correct code for an account that later enables TOTP is rejected.

**Errors:**

| Status | Meaning |
|---|---|
| `400 Bad Request` | Validation failed (code must be 6 digits) |
| `401 Unauthorized` | Invalid, expired, or exhausted code |
| `503 Service Unavailable` | The login code email could not be sent (from `/auth/login`) |

---

### 2.4 Authenticator TOTP setup and management

TOTP uses the standard 30-second, six-digit authenticator format. Setup
requires the current password and expires after ten minutes. The authenticator
secret is encrypted at rest with AES-256-GCM using the stable
`TOTP_ENCRYPTION_KEY`; it is never returned after setup. Initial activation
returns ten recovery codes once. Only HMAC hashes of recovery codes are stored,
and each code can be used once.

#### Read status

**`GET /auth/2fa/totp/status`** — authenticated merchant session.

Returns `enabled`, `setupPending`, `confirmedAt`, and `recoveryCodesRemaining`.

#### Start setup

**`POST /auth/2fa/totp/setup`**

Request: `{ "password": "current password" }`.

Returns a QR data URL, a manual setup key, and expiry time. Both secret forms
are shown only for this setup attempt.

#### Confirm setup

**`POST /auth/2fa/totp/verify-setup`**

Request: `{ "code": "123456" }`.

On success, enables TOTP and returns ten recovery codes. Save these codes
immediately; they are not retrievable later.

#### Complete password login

**`POST /auth/verify-totp-login`**

Request: `{ "challengeToken": "<challenge from login>", "code": "123456" }`.
The code may also be a formatted recovery code. Challenges expire after five
minutes and allow five attempts. A TOTP time step or recovery code cannot be
replayed. Repeated failed authenticator checks temporarily lock TOTP
verification.

#### Disable or replace recovery codes

`POST /auth/2fa/totp/disable` and
`POST /auth/2fa/recovery-codes/regenerate` both require the current password
and a fresh authenticator code. Regenerating recovery codes invalidates all
previous codes and returns the replacements once.

---

### 2.5 Passkey sign-in and management

Passkey login is a separate passwordless sign-in route. It uses
discoverable credentials, so the merchant does not need to enter an email
before the browser prompts for a passkey.

#### Start passkey sign-in

**`POST /auth/passkeys/authentication/options`** — no request body.

Returns WebAuthn request options for `startAuthentication()`. The response
includes no account-specific information and leaves `allowCredentials` empty so
the authenticator can select a discoverable credential.

#### Complete passkey sign-in

**`POST /auth/passkeys/authentication/verify`**

Request body: `{ "response": <AuthenticationResponseJSON> }`.

On successful verification, returns `200 OK`, sets the HTTP-only
`access_token` cookie, and returns:

```json
{
  "message": "Login successful",
  "redirectTo": "/home"
}
```

The backend validates the stored challenge, credential ID, user handle,
signature, origin, RP ID, and user-verification flag before issuing a session.
Invalid, expired, replayed, unknown, or inactive credentials receive
`401 Unauthorized`.

#### Manage passkeys

- **`GET /auth/passkeys`** returns the signed-in merchant's passkey IDs, names,
  device type, backup status, and timestamps. Public keys and counters are never
  returned.
- **`POST /auth/passkeys/registration/options`** accepts
  `{ "password": "current password" }` and returns registration options.
- **`POST /auth/passkeys/registration/verify`** accepts
  `{ "response": <RegistrationResponseJSON>, "name": "Work laptop" }` and
  saves the verified credential.
- **`DELETE /auth/passkeys/:id`** accepts
  `{ "password": "current password" }` and removes only a credential owned by
  the signed-in merchant.

Registration and authentication challenges expire after five minutes and are
single-use. The Settings page requires a secure browser context to add
passkeys.

---

### 2.6 Get Current Merchant

**`GET /auth/me`**

Returns the identity attached to the current JWT. Called on app start to restore session state.

**Successful response — `200 OK`:**
```json
{
  "userId": "0664cc3a-5a3e-43ec-8fd3-9f04ed3cf31d",
  "email": "merchant@example.com"
}
```

> Note: `jti` and `exp` are present on `request.user` (logout needs them to revoke the token) but the controller returns only `userId` and `email`.

**Errors:**

| Status | Meaning |
|---|---|
| `401 Unauthorized` | Cookie missing, token invalid, token expired, or token revoked |
| `500 Internal Server Error` | Unexpected backend failure |

**Session restoration behavior:**
1. Show a loading state before the check completes.
2. Call `GET /auth/me` with `credentials: 'include'` on every app start / page refresh.
3. `200` → store the identity in memory, render the protected route.
4. `401` → mark session unauthenticated, render the public route.
5. Network or `5xx` error → handle separately; do not treat as a session expiry.

---

### 2.7 Logout

**`POST /auth/logout`**

Clears the `access_token` cookie. Requires a valid JWT.

The controller revokes the token's `jti` in the `revoked_tokens` table, then clears the cookie. A copied token is rejected (`401 Token has been revoked`) after logout.

**Successful response — `200 OK`:**
```json
{
  "message": "Logged out successfully"
}
```

**Errors:**

| Status | Meaning |
|---|---|
| `401 Unauthorized` | No valid JWT present |

**Frontend behavior:**
1. Send `POST /auth/logout` with `credentials: 'include'`.
2. On success, clear in-memory merchant identity and navigate to the login page.
3. Do not attempt to delete or overwrite the cookie from JavaScript.

---

### 2.8 Delete Account

**`DELETE /auth/account`**

Soft-deletes the authenticated merchant account and marks the profile as suspended so it cannot continue using the platform.

**Authentication:** required (`access_token` cookie or equivalent JWT bearer token)

**Request body:** none

**Successful response — `200 OK`**
```json
{
  "message": "Account deleted successfully"
}
```

**Errors:**

| Status | Meaning |
|---|---|
| `401 Unauthorized` | No valid JWT present or account not found |

This endpoint is intentionally soft-delete only: the merchant record is not hard-removed from the database because financial and compliance history must remain auditable.

---

## 3. Cookie Configuration

| Property | Development | Production |
|---|---|---|
| Name | `access_token` | `access_token` |
| `httpOnly` | `true` | `true` |
| `secure` | `false` | `true` |
| `sameSite` | `lax` | `lax` (confirm for deployment topology) |
| `path` | `/` | `/` |
| `maxAge` | 24h | 24h (matches the 1-day JWT) |

Cookie lifetime and JWT expiration are separate controls — both must be configured to match the intended session duration.

---

## 4. Frontend Request Configuration

### 4.1 API Base URL

```env
VITE_API_URL=http://localhost:3000   # origin only; the client appends /v1
```

The client (`frontend/src/lib/api.ts`) builds `API_URL = <VITE_API_URL>/v1`.

### 4.2 Sending Credentials

All requests that send or receive the auth cookie must include:

```typescript
const response = await fetch(`${API_URL}/auth/me`, {
  method: 'GET',
  credentials: 'include',
});
```

Apply `credentials: 'include'` to: login (both steps), verify-email, session restoration, logout, and all protected API requests.

### 4.3 CORS Requirements

The backend must:
- Allow the exact frontend origin (e.g. `http://localhost:5173` in development).
- Enable credentialed requests (`Access-Control-Allow-Credentials: true`).
- Never use `Access-Control-Allow-Origin: *` for credentialed requests.

---

## 5. Error Handling

| Status | Meaning | Frontend behavior |
|---|---|---|
| `200 OK` | Success | Process response |
| `201 Created` | Resource created (NestJS POST default) | Process response |
| `400 Bad Request` | Validation failed | Display field errors |
| `401 Unauthorized` | Auth missing or invalid | Handle per endpoint |
| `409 Conflict` | Duplicate registration | Offer login or different email |
| `503 Service Unavailable` | Verification-link email send failed | Prompt retry |
| `500 Internal Server Error` | Unexpected failure | Generic error, allow retry |

---

## 6. Known Issues and Deviations from Original Contract

| # | Issue | Location |
|---|---|---|
| 1 | Password login is single-step unless TOTP is enabled; the original contract described a single-step login | `POST /auth/login`, `POST /auth/verify-totp-login` |

---

## 7. Scope

### Implemented and covered
- Merchant registration
- Email verification (single-use magic link)
- Password login with optional TOTP second factor
- Cookie-based JWT authentication
- Session restoration (`/auth/me`)
- Logout (token revocation + cookie clearing)
- Resend of the email-verification link

### Not yet covered
- Password reset
- Refresh-token rotation and revocation
- Merchant profile updates
- Merchant approval and account-status management
- API-key management
- Payment creation and hosted checkout
- Transaction status and reconciliation
- Webhook management
- Merchant settlements and withdrawals

---

## 8. Acceptance Tests

- [ ] A merchant can register successfully.
- [ ] Invalid registration data returns `400`.
- [ ] Duplicate email or phone returns `409`.
- [ ] Unverified merchant cannot log in — receives `401`.
- [ ] Valid email-verification link marks the account verified.
- [ ] Invalid, expired, or replayed verification link returns `401`.
- [ ] A frontend link GET does not consume or verify the token.
- [ ] Valid credentials trigger an OTP email (step 1).
- [ ] Invalid credentials return `401` with a generic message.
- [ ] Valid OTP issues the `access_token` cookie (step 2).
- [ ] Invalid or expired OTP returns `401`.
- [ ] 5 consecutive wrong OTPs lock the challenge.
- [ ] `/auth/me` returns merchant identity with a valid cookie.
- [ ] Page refresh restores session while the token is valid.
- [ ] Missing, invalid, or expired token returns `401` on protected endpoints.
- [ ] Logout clears the cookie and revokes the token (replaying it returns `401`).
- [ ] `/auth/me` returns `401` after logout.
- [ ] Account deletion soft-deletes the authenticated merchant and prevents further authenticated use.
- [ ] Network failures are handled separately from auth failures.
- [ ] Credentialed CORS works from the configured React origin.