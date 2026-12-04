import { useState, type FormEvent } from "react";
import { Link, createFileRoute, useNavigate } from "@tanstack/react-router";
import { AuthLayout, Field, FormMessage } from "@/components/AuthLayout";
import { ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { genericErrorMessage } from "@/lib/messages";

export const Route = createFileRoute("/_guest/register")({
  head: () => ({ meta: [{ title: "Create account | Solaris" }] }),
  component: Register,
});

function registerErrorMessage(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.status === 409) return "That email or phone number is already registered. Try logging in instead.";
    if (err.status === 400) return err.message;
    // The account exists but the code email failed; the verify screen can send a new code.
    if (err.status === 503) return "Your account was created but we couldn't send the verification email. Log in to request a new code.";
  }
  return genericErrorMessage(err);
}

function Register() {
  const { register } = useAuth();
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setError(null);
    setSubmitting(true);
    const email = String(form.get("email")).trim();
    try {
      await register({
        name: String(form.get("name")).trim(),
        email,
        password: String(form.get("password")),
        // Backend validates a Malawi number; spaces from "+265 99 123 4567" are just noise.
        phone: String(form.get("phone")).replace(/[\s-]/g, ""),
      });
      // Registration doesn't start a session. The backend emailed a 6-digit code: collect it next.
      await navigate({ to: "/verify-email", search: { email } });
    } catch (err) {
      setError(registerErrorMessage(err));
      setSubmitting(false);
    }
  }

  return (
    <AuthLayout title="Create account" subtitle="Enter your details to register.">
      <form className="space-y-4" onSubmit={onSubmit}>
        {error ? <FormMessage kind="error">{error}</FormMessage> : null}
        <Field label="Business name" icon="business" name="name" autoComplete="organization" placeholder="Chikondi Traders" minLength={2} maxLength={100} required />
        <Field label="Email" icon="email" name="email" type="email" autoComplete="email" placeholder="you@example.com" required />
        <Field label="Phone number" icon="phone" name="phone" type="tel" autoComplete="tel" placeholder="+265 99 123 4567" required />
        <Field label="Password" icon="password" name="password" type="password" autoComplete="new-password" placeholder="At least 6 characters" minLength={6} maxLength={100} required />
        <button type="submit" className="btn-primary mt-2 disabled:opacity-60" disabled={submitting}>
          {submitting ? "Creating account…" : "Sign up"}
        </button>
      </form>
      <p className="mt-6 text-center text-sm text-muted-foreground">
        Have an account?{" "}
        <Link to="/login" className="auth-layout__link">
          Log in
        </Link>
      </p>
    </AuthLayout>
  );
}
