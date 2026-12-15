import { useRef, useState, type FormEvent } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { motion, type Variants } from "motion/react";
import { HugeiconsIcon } from "@hugeicons/react";
import { ArrowLeft01Icon } from "@hugeicons/core-free-icons";
import { browserSupportsWebAuthn } from "@simplewebauthn/browser";
import visual from "@/assets/platform-analytics.jpg";
import { ApiError } from "@/lib/api";
import { isEmailNotVerified, LoginSessionError, useAuth } from "@/lib/auth";
import { genericErrorMessage } from "@/lib/messages";
import { FormMessage } from "@/components/AuthLayout";

// Password login checks credentials first, then asks for the configured second factor.
type Step =
  | { kind: "credentials" }
  | { kind: "email-code"; email: string }
  | { kind: "totp-code"; email: string; challengeToken: string };

const inputClass =
  "w-full rounded-lg border border-neutral-200 bg-white px-4 py-3 text-sm text-neutral-900 placeholder:text-neutral-400 focus:border-blue-600 focus:outline-none focus:ring-1 focus:ring-blue-600";
const labelClass = "text-sm font-medium text-neutral-900";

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

export default function Auth9({
  verified,
  email: emailFromSearch,
}: {
  verified?: true;
  email?: string;
}) {
  const { login, verifyLogin, verifyTotpLogin, loginWithPasskey, resendVerification } = useAuth();
  const navigate = useNavigate();
  const [step, setStep] = useState<Step>({ kind: "credentials" });
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [usingRecoveryCode, setUsingRecoveryCode] = useState(false);
  const supportsPasskeys = browserSupportsWebAuthn();
  // Kept in memory only so "Send a new code" can repeat step 1. Never persisted, cleared when done.
  const passwordRef = useRef("");

  const containerVariants: Variants = {
    hidden: { opacity: 0 },
    visible: {
      opacity: 1,
      transition: { staggerChildren: 0.1, delayChildren: 0.2 },
    },
  };

  const itemVariants: Variants = {
    hidden: { opacity: 0, y: 15 },
    visible: {
      opacity: 1,
      y: 0,
      transition: { type: "spring", stiffness: 300, damping: 24 },
    },
  };

  async function onSubmitCredentials(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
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
    if (step.kind !== "email-code") return;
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
    setStep({ kind: "credentials" });
  }

  const titles: Record<Step["kind"], { title: string; subtitle: string }> = {
    credentials: {
      title: "Welcome",
      subtitle: supportsPasskeys
        ? "Enter your email and password, or sign in with a passkey."
        : "Enter your email and password to log in.",
    },
    "email-code": {
      title: "Check your email",
      subtitle:
        step.kind === "email-code"
          ? `We sent a 6-digit login code to ${step.email}.`
          : "",
    },
    "totp-code": {
      title: "Verify your identity",
      subtitle:
        step.kind === "totp-code"
          ? usingRecoveryCode
            ? `Enter a recovery code for ${step.email}.`
            : `Enter the 6-digit code from your authenticator app for ${step.email}.`
          : "",
    },
  };
  const { title, subtitle } = titles[step.kind];

  return (
    <div className="flex min-h-screen w-full flex-col bg-white font-sans text-neutral-950 antialiased selection:bg-blue-500/30 selection:text-neutral-900 lg:flex-row">
      {/* Left Image Panel */}
      <div className="relative flex w-full flex-col justify-between overflow-hidden p-8 md:p-12 lg:w-1/2 min-h-[40vh] lg:min-h-screen">
        <img
          src={visual}
          alt="Solaris payments platform"
          className="absolute inset-0 h-full w-full object-cover"
        />

        {/* Top Header */}
        <div className="relative z-10 flex items-center justify-between">
          <span className="md:text-lg lg:text-xl font-semibold tracking-tight text-white">Solaris</span>

          <Link
            to="/"
            className="flex items-center gap-2 text-xs md:text-sm lg:text-base font-medium text-white/90 transition-colors hover:text-white"
          >
            <HugeiconsIcon icon={ArrowLeft01Icon} className="size-4" />
            Back to Website
          </Link>
        </div>

        {/* Bottom Content */}
        <div className="relative z-10 mt-12 lg:mt-0">
          <h1 className="mb-4 max-w-xl text-4xl font-medium leading-[1.1] tracking-tight text-white sm:text-5xl lg:text-6xl">
            Payments that move
            <br />
            African commerce.
          </h1>
          <p className="max-w-md text-base leading-relaxed text-white/90 sm:text-lg">
            Solaris helps merchants accept payments, pay out, and grow with
            infrastructure built for the region.
          </p>
        </div>
      </div>

      {/* Right Form Panel */}
      <div className="flex w-full flex-col items-center justify-center p-6 sm:p-12 lg:w-1/2">
        <motion.div
          key={step.kind === "credentials" ? "credentials" : `${step.kind}-${step.email}`}
          variants={containerVariants}
          initial="hidden"
          animate="visible"
          className="w-full max-w-md md:max-w-lg xl:max-w-xl"
        >
          {/* Titles */}
          <motion.div variants={itemVariants} className="mb-6">
            <h2 className="mb-2 text-3xl font-medium tracking-tight text-neutral-900">
              {title}
            </h2>
            <p className="text-[15px] text-neutral-500">{subtitle}</p>
          </motion.div>

          {/* Passkey Login Button */}
          {step.kind === "credentials" && supportsPasskeys ? (
            <>
              <motion.div variants={itemVariants} className="mb-6">
                <button
                  type="button"
                  onClick={onPasskeyLogin}
                  disabled={submitting}
                  className="flex w-full items-center justify-center gap-3 rounded-lg border border-neutral-200 bg-white py-3 text-sm font-medium text-neutral-700 transition-colors hover:bg-neutral-50 active:bg-neutral-100 disabled:opacity-60"
                >
                  Use a passkey
                </button>
              </motion.div>

              {/* Divider */}
              <motion.div
                variants={itemVariants}
                className="relative mb-6 flex items-center"
              >
                <div className="grow border-t border-neutral-200"></div>
                <span className="px-4 text-[13px] text-neutral-400">or</span>
                <div className="grow border-t border-neutral-200"></div>
              </motion.div>
            </>
          ) : null}

          {/* Email OTP step */}
          {step.kind === "email-code" ? (
            <form
              key="email-code-step"
              className="flex flex-col gap-4"
              onSubmit={onSubmitEmailCode}
            >
              {notice && !error ? <FormMessage kind="success">{notice}</FormMessage> : null}
              {error ? <FormMessage kind="error">{error}</FormMessage> : null}
              <motion.div variants={itemVariants} className="flex flex-col gap-1.5">
                <label htmlFor="code" className={labelClass}>
                  Login code
                </label>
                <input
                  id="code"
                  name="code"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  placeholder="123456"
                  pattern="\d{6}"
                  maxLength={6}
                  required
                  autoFocus
                  className={`${inputClass} text-center tracking-[0.5em]`}
                />
              </motion.div>
              <motion.div variants={itemVariants}>
                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full rounded-lg bg-blue-600 py-3.5 text-sm font-medium text-white shadow-sm transition-all hover:bg-blue-700 active:scale-[0.98] disabled:opacity-60"
                >
                  {submitting ? "Checking…" : "Verify and log in"}
                </button>
              </motion.div>
            </form>
          ) : null}

          {/* TOTP step */}
          {step.kind === "totp-code" ? (
            <form
              key={usingRecoveryCode ? "recovery-code-step" : "totp-code-step"}
              className="flex flex-col gap-4"
              onSubmit={onSubmitTotpCode}
            >
              {error ? <FormMessage kind="error">{error}</FormMessage> : null}
              <motion.div variants={itemVariants} className="flex flex-col gap-1.5">
                <label htmlFor="code" className={labelClass}>
                  {usingRecoveryCode ? "Recovery code" : "Authenticator code"}
                </label>
                <input
                  id="code"
                  name="code"
                  type="text"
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
                  className={inputClass}
                />
              </motion.div>
              <motion.div variants={itemVariants}>
                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full rounded-lg bg-blue-600 py-3.5 text-sm font-medium text-white shadow-sm transition-all hover:bg-blue-700 active:scale-[0.98] disabled:opacity-60"
                >
                  {submitting ? "Checking…" : "Verify and log in"}
                </button>
              </motion.div>
            </form>
          ) : null}

          {/* Credentials step */}
          {step.kind === "credentials" ? (
            <form className="flex flex-col gap-4" onSubmit={onSubmitCredentials}>
              <motion.div variants={itemVariants} className="flex flex-col gap-1.5">
                {verified && !error ? (
                  <FormMessage kind="success">Email verified. Log in to continue.</FormMessage>
                ) : null}
                {error ? <FormMessage kind="error">{error}</FormMessage> : null}
              </motion.div>
              <motion.div variants={itemVariants} className="flex flex-col gap-1.5">
                <label htmlFor="email" className={labelClass}>
                  Email
                </label>
                <input
                  id="email"
                  name="email"
                  type="email"
                  placeholder="Enter your email"
                  autoComplete="email"
                  defaultValue={emailFromSearch}
                  required
                  className={inputClass}
                />
              </motion.div>

              <motion.div variants={itemVariants} className="flex flex-col gap-1.5">
                <label htmlFor="password" className={labelClass}>
                  Password
                </label>
                <input
                  id="password"
                  name="password"
                  type="password"
                  placeholder="Enter your password"
                  autoComplete="current-password"
                  required
                  className={inputClass}
                />
              </motion.div>

              <motion.div variants={itemVariants} className="mt-2">
                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full rounded-lg bg-blue-600 py-3.5 text-sm font-medium text-white shadow-sm transition-all hover:bg-blue-700 active:scale-[0.98] disabled:opacity-60"
                >
                  {submitting ? "Logging in…" : "Log in"}
                </button>
              </motion.div>
            </form>
          ) : null}

          {/* Step footers */}
          {step.kind === "email-code" ? (
            <motion.div variants={itemVariants} className="mt-6 flex flex-col items-center gap-2 text-[13px] text-neutral-600">
              <button
                type="button"
                onClick={onResend}
                disabled={submitting}
                className="font-semibold text-neutral-900 underline underline-offset-4 disabled:opacity-60"
              >
                Send a new code
              </button>
              <button
                type="button"
                onClick={onBack}
                className="underline underline-offset-4"
              >
                Use a different account
              </button>
            </motion.div>
          ) : null}

          {step.kind === "totp-code" ? (
            <motion.div variants={itemVariants} className="mt-6 flex flex-col items-center gap-2 text-[13px] text-neutral-600">
              <button
                type="button"
                onClick={() => {
                  setUsingRecoveryCode((value) => !value);
                  setError(null);
                }}
                disabled={submitting}
                className="font-semibold text-neutral-900 underline underline-offset-4 disabled:opacity-60"
              >
                {usingRecoveryCode ? "Use an authenticator code" : "Use a recovery code"}
              </button>
              <button
                type="button"
                onClick={onBack}
                className="underline underline-offset-4"
              >
                Use a different account
              </button>
            </motion.div>
          ) : null}

          {step.kind === "credentials" ? (
            <motion.div variants={itemVariants} className="mt-6 text-[13px] text-neutral-600">
              New here?{" "}
              <Link to="/register" className="font-semibold text-neutral-900 hover:underline">
                Create account
              </Link>
            </motion.div>
          ) : null}
        </motion.div>
      </div>
    </div>
  );
}
