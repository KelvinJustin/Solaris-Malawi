import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, createFileRoute, useNavigate } from "@tanstack/react-router";
import { browserSupportsWebAuthn } from "@simplewebauthn/browser";
import Auth9, { Auth9Field } from "@/components/ui/auth-09";
import { FormMessage } from "@/components/AuthLayout";
import { Turnstile } from "@/components/Turnstile";
import { ApiError } from "@/lib/api";
import { isEmailNotVerified, LoginSessionError, useAuth } from "@/lib/auth";
import { genericErrorMessage } from "@/lib/messages";

export const Route = createFileRoute("/_guest/login")({
  validateSearch: (
    search: Record<string, unknown>,
  ): { verified?: true; email?: string; resetToken?: string } => ({
    ...(search.verified === true || search.verified === "true"
      ? { verified: true as const }
      : {}),
    ...(typeof search.email === "string" && search.email.trim()
      ? { email: search.email.trim() }
      : {}),
    ...(typeof search.resetToken === "string" && search.resetToken.trim()
      ? { resetToken: search.resetToken.trim() }
      : {}),
  }),
  head: () => ({
    meta: [
      { title: "Log in | Solaris" },
      { name: "referrer", content: "no-referrer" },
    ],
  }),
  component: Login,
});

// Password login checks credentials first, then asks for the configured second factor.
type Step =
  | { kind: "credentials" }
  | { kind: "email-code"; email: string }
  | { kind: "totp-code"; email: string; challengeToken: string }
  | { kind: "forgot-password" }
  | { kind: "reset-password"; token: string };

function passwordStepError(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.status === 401) return "Incorrect email or password.";
    if (err.status === 400) return err.message;
    if (err.status === 503) return "We couldn't send your login code. Please try again.";
  }
  return genericErrorMessage(err);
}

function codeStepError(err: unknown): string {
  if (err instanceof LoginSessionError) {
    return "Your code was accepted, but we couldn't start your session. Send a new code and try again.";
  }
  if (err instanceof ApiError) {
    if (err.status === 401) return "That code is wrong or has expired. Use “Send a new code” to get a fresh one.";
    if (err.status === 400) return "Enter the 6-digit code from your email.";
  }
  return genericErrorMessage(err);
}

function Login() {
  const {
    login,
    verifyLogin,
    verifyTotpLogin,
    loginWithPasskey,
    resendVerification,
    forgotPassword,
    resetPassword,
  } = useAuth();
  const navigate = useNavigate();
  const { verified, email: emailFromSearch, resetToken: resetTokenFromSearch } = Route.useSearch();
  const [step, setStep] = useState<Step>(() =>
    resetTokenFromSearch ? { kind: "reset-password", token: resetTokenFromSearch } : { kind: "credentials" },
  );
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [securityReady, setSecurityReady] = useState(false);
  const [securityAttempt, setSecurityAttempt] = useState(0);
  const [usingRecoveryCode, setUsingRecoveryCode] = useState(false);
  const supportsPasskeys = browserSupportsWebAuthn();
  // Kept in memory only so "Send a new code" can repeat step 1. Never persisted, cleared when done.
  const passwordRef = useRef("");

  useEffect(() => {
    if (!resetTokenFromSearch) return;
    setError(null);
    setNotice(null);
    setStep({ kind: "reset-password", token: resetTokenFromSearch });
    void navigate({
      to: "/login",
      search: (previous) => {
        const cleaned = { ...previous };
        delete cleaned.resetToken;
        return cleaned;
      },
      replace: true,
    });
  }, [navigate, resetTokenFromSearch]);

  async function onSubmitCredentials(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!securityReady) return;
    const form = new FormData(e.currentTarget);
    const email = String(form.get("email")).trim();
    const password = String(form.get("password"));
    setError(null);
    setNotice(null);
    setSubmitting(true);
    try {
      const challenge = await login(email, password);
      if (challenge.method === "SESSION") {
        passwordRef.current = "";
        await navigate({ to: "/dashboard", replace: true });
      } else if (challenge.method === "TOTP") {
        passwordRef.current = "";
        setUsingRecoveryCode(false);
        setStep({ kind: "totp-code", email, challengeToken: challenge.challengeToken });
      } else {
        passwordRef.current = password;
        setStep({ kind: "email-code", email: challenge.email });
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
      setSecurityReady(false);
      setSecurityAttempt((value) => value + 1);
      setSubmitting(false);
    }
  }

  async function onSubmitEmailCode(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (step.kind !== "email-code") return;
    const code = String(new FormData(e.currentTarget).get("code")).trim();
    setError(null);
    setNotice(null);
    setSubmitting(true);
    try {
      await verifyLogin(step.email, code);
      passwordRef.current = "";
      await navigate({ to: "/dashboard", replace: true });
    } catch (err) {
      setError(codeStepError(err));
      setSubmitting(false);
    }
  }

  async function onSubmitTotpCode(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (step.kind !== "totp-code") return;
    const code = String(new FormData(e.currentTarget).get("code")).trim();
    setError(null);
    setNotice(null);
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

  async function onResend() {
    if (step.kind !== "email-code" || !securityReady) return;
    setError(null);
    setNotice(null);
    setSubmitting(true);
    try {
      const challenge = await login(step.email, passwordRef.current);
      if (challenge.method === "SESSION") {
        passwordRef.current = "";
        await navigate({ to: "/dashboard", replace: true });
      } else if (challenge.method === "TOTP") {
        passwordRef.current = "";
        setUsingRecoveryCode(false);
        setStep({
          kind: "totp-code",
          email: step.email,
          challengeToken: challenge.challengeToken,
        });
      } else {
        setNotice("We sent a new code. Any earlier code no longer works.");
      }
    } catch (err) {
      setError(passwordStepError(err));
    } finally {
      setSecurityReady(false);
      setSecurityAttempt((value) => value + 1);
      setSubmitting(false);
    }
  }

  async function onPasskeyLogin() {
    setError(null);
    setNotice(null);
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
    passwordRef.current = "";
    setError(null);
    setNotice(null);
    setUsingRecoveryCode(false);
    setSecurityReady(false);
    setSecurityAttempt((value) => value + 1);
    setStep({ kind: "credentials" });
  }

  async function onSubmitForgotPassword(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!securityReady) return;
    const email = String(new FormData(e.currentTarget).get("email")).trim();
    setError(null);
    setNotice(null);
    setSubmitting(true);
    try {
      await forgotPassword(email);
      setNotice(
        "If an account exists with this email address, you will receive instructions to reset your password.",
      );
    } catch (err) {
      if (err instanceof ApiError && err.status === 503) {
        setError("We couldn't send the password reset email. Please try again.");
      } else {
        setError(genericErrorMessage(err));
      }
    } finally {
      setSecurityReady(false);
      setSecurityAttempt((value) => value + 1);
      setSubmitting(false);
    }
  }

  async function onSubmitResetPassword(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (step.kind !== "reset-password") return;
    const form = new FormData(e.currentTarget);
    const newPassword = String(form.get("newPassword"));
    const confirmPassword = String(form.get("confirmPassword"));
    if (newPassword !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }
    setError(null);
    setNotice(null);
    setSubmitting(true);
    try {
      await resetPassword(step.token, newPassword);
      setNotice("Your password has been reset. Log in with your new password.");
      setSecurityReady(false);
      setSecurityAttempt((value) => value + 1);
      setStep({ kind: "credentials" });
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setError(
          "This password reset link is invalid, expired, or already used. Request a new one.",
        );
      } else if (err instanceof ApiError && err.status === 400) {
        setError(err.message);
      } else {
        setError(genericErrorMessage(err));
      }
    } finally {
      setSubmitting(false);
    }
  }

  if (step.kind === "forgot-password") {
    return (
      <Auth9
        title="Reset your password"
        subtitle="Enter your email address and we'll send you a link to reset your password."
        footer={
          <button
            type="button"
            onClick={onBack}
            className="font-semibold text-neutral-900 hover:underline"
          >
            Back to log in
          </button>
        }
      >
        <form key="forgot-password-step" className="flex flex-col gap-4" onSubmit={onSubmitForgotPassword}>
          {notice && !error ? <FormMessage kind="success">{notice}</FormMessage> : null}
          {error ? <FormMessage kind="error">{error}</FormMessage> : null}
          <Auth9Field
            label="Email"
            name="email"
            type="email"
            autoComplete="email"
            placeholder="Enter your email"
            defaultValue={emailFromSearch}
            required
            autoFocus
          />
          <Turnstile key={securityAttempt} onReady={setSecurityReady} />
          <button
            type="submit"
            className="mt-2 w-full rounded-[4px] bg-[#e8560a] py-3.5 text-sm font-medium text-neutral-950 shadow-sm transition-colors hover:bg-[#d34c05] active:bg-[#bd4304] disabled:cursor-wait"
            disabled={submitting || !securityReady}
          >
            {submitting ? "Sending…" : "Send reset link"}
          </button>
        </form>
      </Auth9>
    );
  }

  if (step.kind === "reset-password") {
    return (
      <Auth9
        title="Set a new password"
        subtitle="Enter a new password for your Solaris account."
        footer={
          <button
            type="button"
            onClick={onBack}
            className="font-semibold text-neutral-900 hover:underline"
          >
            Back to log in
          </button>
        }
      >
        <form key="reset-password-step" className="flex flex-col gap-4" onSubmit={onSubmitResetPassword}>
          {error ? <FormMessage kind="error">{error}</FormMessage> : null}
          <Auth9Field
            label="New password"
            name="newPassword"
            type="password"
            autoComplete="new-password"
            placeholder="At least 6 characters"
            minLength={6}
            maxLength={100}
            required
            autoFocus
          />
          <Auth9Field
            label="Confirm new password"
            name="confirmPassword"
            type="password"
            autoComplete="new-password"
            placeholder="Re-enter your new password"
            minLength={6}
            maxLength={100}
            required
          />
          <button
            type="submit"
            className="mt-2 w-full rounded-[4px] bg-[#e8560a] py-3.5 text-sm font-medium text-neutral-950 shadow-sm transition-colors hover:bg-[#d34c05] active:bg-[#bd4304] disabled:cursor-wait"
            disabled={submitting}
          >
            {submitting ? "Resetting…" : "Reset password"}
          </button>
        </form>
      </Auth9>
    );
  }

  if (step.kind === "email-code") {
    return (
      <Auth9
        title="Check your email"
        subtitle={`We sent a 6-digit login code to ${step.email}.`}
        footer={
          <button
            type="button"
            onClick={onBack}
            className="font-semibold text-neutral-900 hover:underline"
          >
            Use a different account
          </button>
        }
      >
        <form key="email-code-step" className="flex flex-col gap-4" onSubmit={onSubmitEmailCode}>
          {notice && !error ? <FormMessage kind="success">{notice}</FormMessage> : null}
          {error ? <FormMessage kind="error">{error}</FormMessage> : null}
          <Auth9Field
            label="Login code"
            name="code"
            inputMode="numeric"
            autoComplete="one-time-code"
            placeholder="123456"
            pattern="\d{6}"
            maxLength={6}
            required
            autoFocus
          />
          <button
            type="submit"
            className="mt-2 w-full rounded-[4px] bg-[#e8560a] py-3.5 text-sm font-medium text-neutral-950 shadow-sm transition-colors hover:bg-[#d34c05] active:bg-[#bd4304] disabled:cursor-wait"
            disabled={submitting}
          >
            {submitting ? "Checking…" : "Verify and log in"}
          </button>
        </form>
        <div className="mt-6 flex flex-col items-center gap-2 text-sm text-neutral-600">
          <Turnstile key={securityAttempt} onReady={setSecurityReady} />
          <button
            type="button"
            onClick={onResend}
            disabled={submitting || !securityReady}
            className="font-semibold text-neutral-900 underline underline-offset-4 disabled:cursor-wait"
          >
            Send a new code
          </button>
        </div>
      </Auth9>
    );
  }

  if (step.kind === "totp-code") {
    return (
      <Auth9
        title="Verify your identity"
        subtitle={usingRecoveryCode
          ? `Enter a recovery code for ${step.email}.`
          : `Enter the 6-digit code from your authenticator app for ${step.email}.`}
        footer={
          <button
            type="button"
            onClick={onBack}
            className="font-semibold text-neutral-900 hover:underline"
          >
            Use a different account
          </button>
        }
      >
        <form
          key={usingRecoveryCode ? "recovery-code-step" : "totp-code-step"}
          className="flex flex-col gap-4"
          onSubmit={onSubmitTotpCode}
        >
          {error ? <FormMessage kind="error">{error}</FormMessage> : null}
          <Auth9Field
            label={usingRecoveryCode ? "Recovery code" : "Authenticator code"}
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
          <button
            type="submit"
            className="mt-2 w-full rounded-[4px] bg-[#e8560a] py-3.5 text-sm font-medium text-neutral-950 shadow-sm transition-colors hover:bg-[#d34c05] active:bg-[#bd4304] disabled:cursor-wait"
            disabled={submitting}
          >
            {submitting ? "Checking…" : "Verify and log in"}
          </button>
        </form>
        <div className="mt-6 flex flex-col items-center gap-2 text-sm text-neutral-600">
          <button
            type="button"
            onClick={() => {
              setUsingRecoveryCode((value) => !value);
              setError(null);
            }}
            disabled={submitting}
            className="font-semibold text-neutral-900 underline underline-offset-4 disabled:cursor-wait"
          >
            {usingRecoveryCode ? "Use an authenticator code" : "Use a recovery code"}
          </button>
        </div>
      </Auth9>
    );
  }

  return (
    <Auth9
      title="Welcome"
      subtitle={
        supportsPasskeys
          ? "Enter your email and password, or sign in with a passkey."
          : "Enter your email and password to log in."
      }
      passkeyAction={supportsPasskeys ? onPasskeyLogin : undefined}
      passkeyPending={submitting}
      footer={
        <>
          New here?{" "}
          <Link to="/register" className="font-semibold text-neutral-900 hover:underline">
            Create account
          </Link>
        </>
      }
    >
      <form key="credentials-step" className="flex flex-col gap-4" onSubmit={onSubmitCredentials}>
        {notice && !error ? <FormMessage kind="success">{notice}</FormMessage> : null}
        {verified && !notice && !error ? <FormMessage kind="success">Email verified. Log in to continue.</FormMessage> : null}
        {error ? <FormMessage kind="error">{error}</FormMessage> : null}
        <Auth9Field label="Email" name="email" type="email" autoComplete="email" placeholder="Enter your email" defaultValue={emailFromSearch} required />
        <Auth9Field label="Password" name="password" type="password" autoComplete="current-password" placeholder="Enter your password" required />
        <div className="flex justify-end">
          <button
            type="button"
            onClick={() => {
              setError(null);
              setNotice(null);
              setSecurityReady(false);
              setSecurityAttempt((value) => value + 1);
              setStep({ kind: "forgot-password" });
            }}
            className="text-xs font-medium text-neutral-600 hover:text-neutral-900 hover:underline"
          >
            Forgot password?
          </button>
        </div>
        <Turnstile key={securityAttempt} onReady={setSecurityReady} />
        <button
          type="submit"
          className="mt-2 w-full rounded-[4px] bg-[#e8560a] py-3.5 text-sm font-medium text-neutral-950 shadow-sm transition-colors hover:bg-[#d34c05] active:bg-[#bd4304] disabled:cursor-wait"
          disabled={submitting || !securityReady}
        >
          {submitting ? "Logging in…" : "Log in"}
        </button>
      </form>
    </Auth9>
  );
}
