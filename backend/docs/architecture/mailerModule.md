# Email Module

## Overview

`EmailModule` provides a shared Nodemailer SMTP service used by merchant registration and login verification. It sends plain-text messages and is not backed by a queue or delivery-tracking store.

The module is registered in `src/app.module.ts` and provides `EmailService` to the merchant-auth feature.

## Configuration

The transporter reads these settings through Nest `ConfigService`:

| Environment variable | Purpose |
|---|---|
| `SMTP_SERVER` | SMTP hostname; required. |
| `SMTP_PORT` | SMTP TCP port; required and validated as an integer from 1 to 65535. |
| `SMTP_FROM` | Sender address; required when sending. |
| `SMTP_USER` | Optional SMTP username. |
| `SMTP_API_KEY` | Optional SMTP password/API key, used with `SMTP_USER`. |
| `BREVO_API_KEY` | Optional Brevo API key used for HTTPS delivery when SMTP is unavailable. |
| `NODE_ENV` | In non-production mode, TLS negotiation is ignored to support local SMTP capture services. |

Port 465 enables Nodemailer's `secure` transport option. SMTP authentication is enabled only when both `SMTP_USER` and `SMTP_API_KEY` are configured. Never commit real SMTP credentials.

At module initialization, the service verifies the SMTP transporter with 10-second connection, greeting, and socket timeouts. If verification fails, the service sends through Brevo's HTTPS API when `BREVO_API_KEY` is configured. If SMTP fails during a send, the service falls back to Brevo and uses Brevo directly for subsequent sends in that process. The existing `SMTP_FROM` value must contain a sender address verified with Brevo. If both providers fail, the delivery error is propagated to the caller.

Brevo delivery uses `POST https://api.brevo.com/v3/smtp/email` over HTTPS (port 443); the API key is sent only in the `api-key` request header. No additional package is required.

## Supported messages

`EmailService` currently sends:

- Registration email verification links, valid for 10 minutes and single-use.
- Login second-factor codes, valid for 10 minutes.

Messages include responsive, table-based HTML templates with inline styles and matching plain-text alternatives. The templates use Solaris charcoal and warm orange colors and do not load external assets. Verification tokens are random and only their SHA-256 digests are stored. The service reuses a single transporter and exposes a generic `sendEmail(to, subject, text)` method plus verification-link and login-OTP methods.

## Failure behavior

Email send failures are handled differently by each auth flow:

- **Registration:** the merchant, initial profile, and verification-token digest are committed before email is sent. If send fails, the request returns `503 Service Unavailable`; the account remains created and the user may request a new verification link.
- **Login:** the login challenge is created before email send. If delivery fails, the challenge is marked consumed and the request returns `503`.
- **Resend verification:** a delivery failure consumes the new token and is surfaced by the auth service; the API does not claim delivery succeeded.

There is no automatic retry, background queue, or delivery-status tracking. A `503` during registration does not mean the database transaction rolled back.

## Local development and tests

Mailpit or another local SMTP capture service can be configured, for example:

```env
SMTP_SERVER=127.0.0.1
SMTP_PORT=1025
SMTP_FROM="Solaris Malawi <no-reply@solaris.local>"
SMTP_USER=
SMTP_API_KEY=
```

The unit tests in `src/email/email.service.spec.ts` mock Nodemailer and the Brevo adapter; they cover provider fallback behavior but do not prove delivery through either provider.

## Current scope

Not implemented:

- Retry/backoff or an email queue.
- Delivery/bounce tracking.
- Approval, settlement, payment receipt, password-reset, or other notification types.
