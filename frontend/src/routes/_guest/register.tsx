import { useState, type FormEvent } from "react";
import { Link, createFileRoute, useNavigate } from "@tanstack/react-router";
import Auth9, { Auth9Field } from "@/components/ui/auth-09";
import { FormMessage } from "@/components/AuthLayout";
import { Turnstile } from "@/components/Turnstile";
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
  const [securityReady, setSecurityReady] = useState(false);
  const [securityAttempt, setSecurityAttempt] = useState(0);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!securityReady) return;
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
      // Registration doesn't start a session until the user opens the verification link.
      await navigate({ to: "/verify-email", search: { email } });
    } catch (err) {
      setError(registerErrorMessage(err));
      setSecurityReady(false);
      setSecurityAttempt((value) => value + 1);
      setSubmitting(false);
    }
  }

  return (
    <Auth9
      title="Create your Account"
      subtitle="Enter your business details to get started."
      footer={
        <>
          Already have an account?{" "}
          <Link to="/login" className="font-semibold text-neutral-900 hover:underline">
            Log in
          </Link>
        </>
      }
    >
      <form className="flex flex-col gap-4" onSubmit={onSubmit}>
        {error ? <FormMessage kind="error">{error}</FormMessage> : null}
        <Auth9Field label="Business name" name="name" autoComplete="organization" placeholder="Chikondi Traders" minLength={2} maxLength={100} required />
        <Auth9Field label="Email" name="email" type="email" autoComplete="email" placeholder="Enter your email" required />
        <Auth9Field label="Phone number" name="phone" type="tel" autoComplete="tel" placeholder="+265 99 123 4567" required />
        <Auth9Field label="Password" name="password" type="password" autoComplete="new-password" placeholder="At least 6 characters" minLength={6} maxLength={100} required />
        <Turnstile key={securityAttempt} onReady={setSecurityReady} />
        <button
          type="submit"
          className="mt-2 w-full rounded-[4px] bg-[#e8560a] py-3.5 text-sm font-medium text-neutral-950 shadow-sm transition-colors hover:bg-[#d34c05] active:bg-[#bd4304] disabled:cursor-wait"
          disabled={submitting || !securityReady}
        >
          {submitting ? "Creating account…" : "Sign up"}
        </button>
      </form>
    </Auth9>
  );
}
