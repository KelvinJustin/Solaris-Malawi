import { useEffect, useState, type FormEvent } from "react";
import { Link, createFileRoute, useNavigate } from "@tanstack/react-router";
import { Mail } from "lucide-react";
import { AuthLayout, FormMessage } from "@/components/AuthLayout";
import { ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { genericErrorMessage } from "@/lib/messages";

export const Route = createFileRoute("/_guest/verify-email")({
  validateSearch: (
    search: Record<string, unknown>,
  ): { email?: string; reason?: "unverified"; token?: string } => ({
    ...(typeof search.email === "string" && search.email.trim()
      ? { email: search.email.trim() }
      : {}),
    ...(search.reason === "unverified" ? { reason: "unverified" as const } : {}),
    ...(typeof search.token === "string" ? { token: search.token } : {}),
  }),
  head: () => ({
    meta: [
      { title: "Verify email | Solaris" },
      { name: "referrer", content: "no-referrer" },
    ],
  }),
  component: VerifyEmail,
});

function verifyErrorMessage(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.status === 401)
      return "This verification link is invalid, expired, or already used. Log in to request a new one.";
    if (err.status === 400) return "This verification link is incomplete. Request a new one from login.";
  }
  return genericErrorMessage(err);
}

function VerifyEmail() {
  const { verifyEmail, resendVerification } = useAuth();
  const navigate = useNavigate();
  const { email: emailFromSearch, reason, token: tokenFromSearch } = Route.useSearch();
  const [token, setToken] = useState(tokenFromSearch ?? "");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [resent, setResent] = useState(false);

  useEffect(() => {
    if (!tokenFromSearch) return;

    setToken(tokenFromSearch);
    void navigate({
      to: "/verify-email",
      search: (previous) => {
        const cleanedSearch = { ...previous };
        delete cleanedSearch.token;
        return cleanedSearch;
      },
      replace: true,
    });
  }, [navigate, tokenFromSearch]);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setSubmitting(true);
    try {
      const result = await verifyEmail(token);
      if (result.signedIn) {
        await navigate({ to: "/dashboard", replace: true });
      } else {
        await navigate({
          to: "/login",
          search: { verified: true, email: result.email },
          replace: true,
        });
      }
    } catch (err) {
      setError(verifyErrorMessage(err));
      setSubmitting(false);
    }
  }

  async function onResend() {
    if (!emailFromSearch) {
      setError("Enter your email on the login page to request a new verification link.");
      return;
    }
    setError(null);
    setNotice(null);
    setSubmitting(true);
    try {
      await resendVerification(emailFromSearch);
      setNotice("If that account is awaiting verification, a new link has been sent. You'll log in after confirming it.");
      setResent(true);
      window.setTimeout(() => setResent(false), 60_000);
    } catch (err) {
      setError(
        err instanceof ApiError && err.status === 503
          ? "We couldn't send the email. Please try again."
          : genericErrorMessage(err),
      );
    } finally {
      setSubmitting(false);
    }
  }

  const hasToken = Boolean(token);

  return (
    <AuthLayout
      title={hasToken ? "Verify your email" : "Check your email"}
      subtitle={
        hasToken
          ? "Your secure link is ready. Confirm below to verify this email address."
          : reason === "unverified"
            ? "We sent a secure link to confirm your email. After verifying, return to login to receive your sign-in code."
            : "We sent a secure link to finish setting up your account. Open it to verify your email."
      }
    >
      {notice && !error ? <FormMessage kind="success">{notice}</FormMessage> : null}
      {error ? <FormMessage kind="error">{error}</FormMessage> : null}
      {emailFromSearch ? (
        <div className="auth-layout__field mt-4" role="group" aria-labelledby="verification-email-label">
          <span id="verification-email-label" className="auth-layout__field-label">
            Email
          </span>
          <div className="auth-layout__display-control">
            <Mail className="auth-layout__field-icon" aria-hidden="true" size={18} strokeWidth={1.8} />
            <span className="auth-layout__display-value">{emailFromSearch}</span>
          </div>
        </div>
      ) : null}
      {hasToken ? (
        <form className="mt-5 flex justify-center" onSubmit={onSubmit}>
          <button type="submit" className="btn-solid disabled:opacity-60" disabled={submitting}>
            {submitting ? "Verifying…" : "Verify email"}
          </button>
        </form>
      ) : null}
      <div className="mt-6 flex flex-col items-center gap-2 text-sm text-muted-foreground">
        {emailFromSearch ? (
          <button
            type="button"
            onClick={onResend}
            disabled={submitting || resent}
            className="font-semibold text-foreground underline underline-offset-4 disabled:opacity-60"
          >
            Send a new verification link
          </button>
        ) : null}
        <Link to="/login" className="underline underline-offset-4">
          Back to log in
        </Link>
      </div>
    </AuthLayout>
  );
}
