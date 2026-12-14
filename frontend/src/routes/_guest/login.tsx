import { useState, type FormEvent } from "react";
import { Link, createFileRoute, useNavigate } from "@tanstack/react-router";
import { browserSupportsWebAuthn } from "@simplewebauthn/browser";
import { AuthLayout, Field, FormMessage } from "@/components/AuthLayout";
import { ApiError } from "@/lib/api";
import { isEmailNotVerified, LoginSessionError, useAuth } from "@/lib/auth";
import { genericErrorMessage } from "@/lib/messages";

export const Route = createFileRoute("/_guest/login")({
  validateSearch: (
    search: Record<string, unknown>,
  ): { verified?: true; email?: string } => ({
    ...(search.verified === true || search.verified === "true"
      ? { verified: true as const }
      : {}),
    ...(typeof search.email === "string" && search.email.trim()
      ? { email: search.email.trim() }
      : {}),
  }),
  head: () => ({ meta: [{ title: "Log in | Solaris" }] }),
  component: Login,
});

// Password login checks credentials; TOTP-enabled accounts then verify with their authenticator.
type Step =
  | { kind: "credentials" }
  | { kind: "totp-code"; email: string; challengeToken: string };

function passwordStepError(err: unknown): string {
  if (err instanceof LoginSessionError) {
    return "You're signed in, but we couldn't load your session. Refresh and try again.";
  }
  if (err instanceof ApiError) {
    if (err.status === 401) return "Incorrect email or password.";
    if (err.status === 400) return err.message;
  }
  return genericErrorMessage(err);
}

function Login() {
  const { login, verifyTotpLogin, loginWithPasskey, resendVerification } = useAuth();
  const navigate = useNavigate();
  const { verified, email: emailFromSearch } = Route.useSearch();
  const [step, setStep] = useState<Step>({ kind: "credentials" });
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [usingRecoveryCode, setUsingRecoveryCode] = useState(false);
  const supportsPasskeys = browserSupportsWebAuthn();

  async function onSubmitCredentials(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const email = String(form.get("email")).trim();
    const password = String(form.get("password"));
    setError(null);
    setSubmitting(true);
    try {
      const challenge = await login(email, password);
      if (challenge.method === "TOTP") {
        setUsingRecoveryCode(false);
        setStep({ kind: "totp-code", email, challengeToken: challenge.challengeToken });
      } else {
        await navigate({ to: "/dashboard", replace: true });
      }
    } catch (err) {
      if (isEmailNotVerified(err)) {
        // The password was right but the email was never confirmed: email a fresh verification link
        // before landing on that screen. Best effort (the backend rate-limits to one per minute and the
        // screen has its own resend button), so a failure here must not block the redirect.
        await resendVerification(email).catch(() => undefined);
        await navigate({ to: "/verify-email", search: { email, reason: "unverified" } });
        return;
      }
      setError(passwordStepError(err));
    } finally {
      setSubmitting(false);
    }
  }

  async function onSubmitTotpCode(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (step.kind !== "totp-code") return;
    const code = String(new FormData(e.currentTarget).get("code")).trim();
    setError(null);
    setSubmitting(true);
    try {
      await verifyTotpLogin(step.challengeToken, code);
      await navigate({ to: "/dashboard", replace: true });
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setError("That authenticator or recovery code is invalid or has expired.");
      } else if (err instanceof ApiError && err.status === 400) {
        setError("Enter a valid 6-digit authenticator code or recovery code.");
      } else {
        setError(genericErrorMessage(err));
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function onPasskeyLogin() {
    setError(null);
    setSubmitting(true);
    try {
      await loginWithPasskey();
      await navigate({ to: "/dashboard", replace: true });
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setError("We couldn't verify that passkey. Try again or use your password.");
      } else if (err instanceof Error && err.name === "NotAllowedError") {
        setError("Passkey sign-in was canceled or timed out. Try again or use your password.");
      } else {
        setError(genericErrorMessage(err));
      }
    } finally {
      setSubmitting(false);
    }
  }

  function onBack() {
    setError(null);
    setUsingRecoveryCode(false);
    setStep({ kind: "credentials" });
  }

  if (step.kind === "totp-code") {
    return (
      <AuthLayout
        title="Verify your identity"
        subtitle={
          usingRecoveryCode
            ? `Enter a recovery code for ${step.email}.`
            : `Enter the 6-digit code from your authenticator app for ${step.email}.`
        }
      >
        <form
          key={usingRecoveryCode ? "recovery-code-step" : "totp-code-step"}
          className="space-y-4"
          onSubmit={onSubmitTotpCode}
        >
          {error ? <FormMessage kind="error">{error}</FormMessage> : null}
          <Field
            label={usingRecoveryCode ? "Recovery code" : "Authenticator code"}
            mode={usingRecoveryCode ? undefined : "otp"}
            name="code"
            inputMode={usingRecoveryCode ? "text" : "numeric"}
            autoComplete={usingRecoveryCode ? "off" : "one-time-code"}
            placeholder={usingRecoveryCode ? "ABCD-1234-EF56-7890" : "123456"}
            pattern={
              usingRecoveryCode
                ? "(?:[A-Fa-f0-9]{4}-){3}[A-Fa-f0-9]{4}"
                : "\\d{6}"
            }
            maxLength={usingRecoveryCode ? 19 : 6}
            required
            autoFocus
          />
          <div className="flex justify-center">
            <button type="submit" className="btn-solid disabled:opacity-60" disabled={submitting}>
              {submitting ? "Checking…" : "Verify and log in"}
            </button>
          </div>
        </form>
        <div className="mt-6 flex flex-col items-center gap-2 text-sm text-muted-foreground">
          <button
            type="button"
            onClick={() => {
              setUsingRecoveryCode((value) => !value);
              setError(null);
            }}
            disabled={submitting}
            className="font-semibold text-foreground underline underline-offset-4 disabled:opacity-60"
          >
            {usingRecoveryCode ? "Use an authenticator code" : "Use a recovery code"}
          </button>
          <button type="button" onClick={onBack} className="underline underline-offset-4">
            Use a different account
          </button>
        </div>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout
      title="Welcome"
      subtitle={
        supportsPasskeys
          ? "Enter your email and password, or sign in with a passkey."
          : "Enter your email and password to log in."
      }
    >
      <form key="credentials-step" className="space-y-4" onSubmit={onSubmitCredentials}>
        {verified && !error ? <FormMessage kind="success">Email verified. Log in to continue.</FormMessage> : null}
        {error ? <FormMessage kind="error">{error}</FormMessage> : null}
        <Field label="Email" icon="email" name="email" type="email" autoComplete="email" placeholder="you@example.com" defaultValue={emailFromSearch} required />
        <Field label="Password" icon="password" name="password" type="password" autoComplete="current-password" placeholder="••••••••" required />
        <button type="submit" className="btn-primary mt-2 disabled:opacity-60" disabled={submitting}>
          {submitting ? "Logging in…" : "Log in"}
        </button>
      </form>
      {supportsPasskeys ? (
        <div className="mt-5">
          <p className="mb-3 text-center text-xs font-medium uppercase tracking-wide text-muted-foreground">
            Or
          </p>
          <button
            type="button"
            onClick={onPasskeyLogin}
            className="btn-solid w-full disabled:opacity-60"
            disabled={submitting}
          >
            {submitting ? "Checking passkey…" : "Use a passkey"}
          </button>
        </div>
      ) : null}
      <p className="mt-6 text-center text-sm text-muted-foreground">
        New here?{" "}
        <Link to="/register" className="auth-layout__link">
          Create account
        </Link>
      </p>
    </AuthLayout>
  );
}
