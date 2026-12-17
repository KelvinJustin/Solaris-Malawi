import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from "react";
import { browserSupportsWebAuthn } from "@simplewebauthn/browser";
import { ResourceBoundary, Skeleton } from "@/components/states";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { api, ApiError } from "@/lib/api";
import {
  useAuth,
  type MerchantPasskey,
  type TotpSetup,
  type TotpStatus,
} from "@/lib/auth";
import { genericErrorMessage } from "@/lib/messages";
import {
  BUSINESS_TYPE_LABEL,
  isEditable,
  statusMeta,
  type MerchantProfile,
} from "@/lib/profile";
import { useResource } from "@/lib/use-resource";
import type { Theme } from "./theme-provider";
import { DashboardLink } from "./navigation";
import { useTheme } from "./theme-provider";
import { cn } from "@/lib/utils";

const themeOptions = [
  { value: "system", label: "System" },
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
] as const satisfies readonly { value: Theme; label: string }[];

function SettingsGroup({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <section className="mt-12">
      <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
        {title}
      </h2>
      <div className="mt-1">{children}</div>
    </section>
  );
}

function SettingsRow({
  title,
  description,
  meta,
  children,
}: {
  title: string;
  description?: string;
  meta?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="flex items-start justify-between gap-6 border-t py-4">
      <div className="min-w-0">
        <h3 className="text-sm font-semibold">{title}</h3>
        {description ? (
          <p className="mt-1 max-w-md text-[13px] leading-relaxed text-muted-foreground">
            {description}
          </p>
        ) : null}
        {meta ? (
          <div className="mt-1 text-xs text-muted-foreground">{meta}</div>
        ) : null}
      </div>
      {children ? (
        <div className="flex shrink-0 items-center gap-3 pt-0.5 text-right">
          {children}
        </div>
      ) : null}
    </div>
  );
}

function SettingsLink({
  href,
  children,
}: {
  href: string;
  children: ReactNode;
}) {
  return (
    <DashboardLink
      href={href}
      className="text-sm font-semibold text-primary hover:underline"
    >
      {children}
    </DashboardLink>
  );
}

function NotProvided() {
  return <span className="text-sm text-muted-foreground">Not provided</span>;
}

export function SettingsPage() {
  const { theme, setTheme } = useTheme();
  const { merchant, logout, expireSession } = useAuth();
  const profile = useResource(() => api<MerchantProfile>("/merchants/profile"));
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [logoutError, setLogoutError] = useState<string | null>(null);
  const [isDeleteOpen, setIsDeleteOpen] = useState(false);
  const [confirmEmail, setConfirmEmail] = useState("");
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const displayName =
    merchant?.name.trim() || merchant?.email.split("@")[0] || "Account";
  const canDelete = Boolean(
    merchant?.email &&
      confirmEmail.trim().toLowerCase() === merchant.email.toLowerCase(),
  );

  async function handleLogout() {
    setLogoutError(null);
    setIsLoggingOut(true);
    try {
      await logout();
    } catch {
      setLogoutError("Couldn't log out. Please try again.");
      setIsLoggingOut(false);
    }
  }

  function closeDeleteDialog() {
    if (isDeleting) return;
    setIsDeleteOpen(false);
    setConfirmEmail("");
    setDeleteError(null);
  }

  async function handleDeleteAccount(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canDelete || isDeleting) return;

    setIsDeleting(true);
    setDeleteError(null);
    try {
      await api("/auth/account", { method: "DELETE" });
      expireSession();
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        expireSession();
        return;
      }
      setDeleteError(
        error instanceof Error
          ? error.message
          : "Couldn't delete your account. Please try again.",
      );
    } finally {
      setIsDeleting(false);
    }
  }

  return (
    <div className="flex flex-col gap-6 px-4 py-6 md:px-8 md:py-10">
      <header>
        <p className="text-sm font-medium text-primary">Account</p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight">Settings</h1>
        <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
          Manage your account, business, payout, security, and appearance
          preferences.
        </p>
      </header>

      <section className="border bg-card px-4 py-4 sm:px-5 sm:py-5">
        <div className="mx-auto w-full max-w-[720px]">
      <ResourceBoundary
        resource={profile}
        errorTitle="Couldn't load your settings"
        loading={
          <div role="status" aria-live="polite" className="space-y-3">
            <span className="sr-only">Loading settings…</span>
            <Skeleton className="mt-8 h-12 w-full" />
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
          </div>
        }
      >
        {(data) => (
          <>
            <div className="mt-8 flex items-center gap-4 border-t pt-5">
              <div className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-sm font-bold text-primary">
                {displayName.charAt(0).toUpperCase()}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="truncate text-sm font-semibold">
                    {displayName}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {statusMeta(data.accountStatus).label}
                  </span>
                </div>
                <p className="truncate text-[13px] text-muted-foreground">
                  {merchant?.email}
                </p>
              </div>
              <DashboardLink
                href="/verification"
                className="shrink-0 text-sm font-semibold text-primary hover:underline"
              >
                {isEditable(data.accountStatus)
                  ? "Complete verification"
                  : "View verification"}
              </DashboardLink>
            </div>

            <SettingsGroup title="Business & verification">
              <SettingsRow title="Business name">
                {data.businessName?.trim() ? (
                  <span className="text-sm">
                    {data.businessName.trim()}
                  </span>
                ) : (
                  <NotProvided />
                )}
                <SettingsLink href="/account">Edit</SettingsLink>
              </SettingsRow>
              <SettingsRow title="Business type">
                {data.businessType ? (
                  <span className="text-sm">
                    {BUSINESS_TYPE_LABEL[data.businessType]}
                  </span>
                ) : (
                  <NotProvided />
                )}
              </SettingsRow>
              <SettingsRow
                title="Verification status"
                description={
                  data.accountStatus === "APPROVED"
                    ? undefined
                    : "Required before you can accept live payments."
                }
              >
                <span className="text-sm">
                  {statusMeta(data.accountStatus).label}
                </span>
                <SettingsLink href="/verification">Manage</SettingsLink>
              </SettingsRow>
              <SettingsRow
                title="Checkout branding"
                description="The business logo shown on your checkout and profile."
              >
                {data.logoUrl ? (
                  <img
                    src={data.logoUrl}
                    alt={`${data.businessName?.trim() || "Business"} logo`}
                    className="h-8 w-auto max-w-32 object-contain"
                  />
                ) : (
                  <NotProvided />
                )}
              </SettingsRow>
            </SettingsGroup>

            <SettingsGroup title="Payouts & settlement">
              <SettingsRow title="Settlement currency">
                <span className="text-sm">MWK</span>
              </SettingsRow>
              <SettingsRow
                title="Payout destination"
                description="Settlements are sent to the bank account or mobile wallet registered with Solaris. Contact support to change your payout destination."
              >
                <span className="text-sm">Registered with Solaris</span>
              </SettingsRow>
            </SettingsGroup>
          </>
        )}
      </ResourceBoundary>

      <SettingsGroup title="Security">
        <PasswordSettings />
        <PasskeySettings />
        <TotpSettings />
        <LoginAlertsSettings />
        <SettingsRow
          title="Log out"
          description="Sign out of this Solaris account on this device."
        >
          <div className="flex flex-col items-end gap-2">
            {logoutError ? (
              <p role="alert" className="text-sm text-destructive">
                {logoutError}
              </p>
            ) : null}
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={isLoggingOut}
              onClick={() => void handleLogout()}
            >
              {isLoggingOut ? "Logging out…" : "Log out"}
            </Button>
          </div>
        </SettingsRow>
      </SettingsGroup>

      <SettingsGroup title="More">
        <SettingsRow
          title="Notifications"
          description="Updates about your account and payment activity."
        >
          <SettingsLink href="/notifications">Manage</SettingsLink>
        </SettingsRow>
        <SettingsRow
          title="Payment methods"
          description="Payment methods available to your customers."
        >
          <SettingsLink href="/payment-methods">Manage</SettingsLink>
        </SettingsRow>
        <SettingsRow
          title="Payment links"
          description="Create and share payment links with your customers."
        >
          <SettingsLink href="/payment-links">Manage</SettingsLink>
        </SettingsRow>
        <SettingsRow
          title="Team & access"
          description="Team members, roles, and workspace access."
        />
      </SettingsGroup>

      <SettingsGroup title="Appearance">
        <SettingsRow
          title="Theme"
          description="Choose a theme or follow your device setting."
        >
          <div
            className="inline-flex rounded-md border p-0.5"
            role="radiogroup"
            aria-label="Theme"
          >
            {themeOptions.map(({ value, label }) => (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={theme === value}
                onClick={() => setTheme(value)}
                className={cn(
                  "px-3 py-1.5 text-sm font-medium transition-colors",
                  theme === value
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {label}
              </button>
            ))}
          </div>
        </SettingsRow>
      </SettingsGroup>

      <section className="mt-12 border-t">
        <div className="flex items-start justify-between gap-6 py-4">
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-destructive">
              Delete account
            </h3>
            <p className="mt-1 max-w-md text-[13px] leading-relaxed text-muted-foreground">
              Soft-deletes your merchant profile and signs you out. This cannot
              be undone from the dashboard.
            </p>
          </div>
          <Button
            type="button"
            variant="destructive"
            size="sm"
            className="shrink-0"
            onClick={() => setIsDeleteOpen(true)}
          >
            Delete account
          </Button>
        </div>
      </section>
        </div>
      </section>

      <Dialog
        open={isDeleteOpen}
        onOpenChange={(open) => {
          if (!open) closeDeleteDialog();
        }}
      >
        <DialogContent showCloseButton={!isDeleting}>
          <form
            onSubmit={(event) => void handleDeleteAccount(event)}
            className="flex flex-col gap-4"
          >
            <DialogHeader>
              <DialogTitle>Delete this account?</DialogTitle>
              <DialogDescription>
                This permanently deletes your merchant account and business
                profile from Solaris and signs you out.
              </DialogDescription>
            </DialogHeader>
            <label className="flex flex-col gap-1.5 text-sm font-medium">
              Type your account email to confirm
              <Input
                value={confirmEmail}
                onChange={(event) => {
                  setConfirmEmail(event.currentTarget.value);
                  setDeleteError(null);
                }}
                placeholder={merchant?.email ?? ""}
                autoComplete="off"
                disabled={isDeleting}
              />
            </label>
            {deleteError ? (
              <p role="alert" className="text-sm text-destructive">
                {deleteError}
              </p>
            ) : null}
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={isDeleting}
                onClick={closeDeleteDialog}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                variant="destructive"
                size="sm"
                disabled={isDeleting || !canDelete}
              >
                {isDeleting ? "Deleting…" : "Delete account"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function PasswordSettings() {
  const { changePassword } = useAuth();
  const [isOpen, setIsOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const currentPassword = String(form.get("currentPassword"));
    const newPassword = String(form.get("newPassword"));
    const confirmPassword = String(form.get("confirmPassword"));

    setError(null);
    setNotice(null);
    if (newPassword !== confirmPassword) {
      setError("New passwords do not match.");
      return;
    }

    setSaving(true);
    try {
      await changePassword(currentPassword, newPassword);
      setIsOpen(false);
      setNotice("Password changed successfully.");
    } catch (err) {
      setError(passwordActionError(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="border-t py-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h3 className="text-sm font-semibold">Change password</h3>
          <p className="mt-1 text-sm text-muted-foreground">
            Change the password used to sign in.
          </p>
        </div>
        {!isOpen ? (
          <button
            type="button"
            onClick={() => {
              setIsOpen(true);
              setError(null);
              setNotice(null);
            }}
            className="h-9 shrink-0 border px-3 text-sm font-medium hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring"
          >
            Change password
          </button>
        ) : null}
      </div>

      {error ? (
        <p role="alert" className="mt-3 border border-destructive/40 bg-destructive/5 px-3 py-2 text-sm text-destructive">
          {error}
        </p>
      ) : null}
      {notice ? (
        <p role="status" className="mt-3 border bg-muted px-3 py-2 text-sm">
          {notice}
        </p>
      ) : null}

      {isOpen ? (
        <form
          className="mt-4 grid gap-3 border bg-muted/30 p-4 sm:grid-cols-2"
          onSubmit={onSubmit}
        >
          <label className="flex flex-col gap-1 text-sm">
            <span>Current password</span>
            <input
              name="currentPassword"
              type="password"
              autoComplete="current-password"
              maxLength={100}
              required
              className="h-9 border bg-background px-3 focus-visible:outline-2 focus-visible:outline-ring"
            />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            <span>New password</span>
            <input
              name="newPassword"
              type="password"
              autoComplete="new-password"
              minLength={10}
              maxLength={100}
              required
              className="h-9 border bg-background px-3 focus-visible:outline-2 focus-visible:outline-ring"
            />
            <span className="text-xs text-muted-foreground">
              Use at least 10 characters.
            </span>
          </label>
          <label className="flex flex-col gap-1 text-sm sm:col-span-2">
            <span>Confirm new password</span>
            <input
              name="confirmPassword"
              type="password"
              autoComplete="new-password"
              minLength={10}
              maxLength={100}
              required
              className="h-9 border bg-background px-3 focus-visible:outline-2 focus-visible:outline-ring"
            />
          </label>
          <div className="flex gap-2 sm:col-span-2">
            <button
              type="submit"
              disabled={saving}
              className="h-9 border px-3 text-sm font-medium hover:bg-muted disabled:opacity-60"
            >
              {saving ? "Updating…" : "Update password"}
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => {
                setIsOpen(false);
                setError(null);
              }}
              className="h-9 px-3 text-sm underline underline-offset-4"
            >
              Cancel
            </button>
          </div>
        </form>
      ) : null}
    </div>
  );
}

function LoginAlertsSettings() {
  const { merchant, getLoginAlertPreference, setLoginAlertPreference } =
    useAuth();
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadPreference = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const preference = await getLoginAlertPreference();
      setEnabled(preference.enabled);
    } catch (err) {
      setError(genericErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [getLoginAlertPreference]);

  useEffect(() => {
    void loadPreference();
  }, [loadPreference]);

  async function onChange() {
    if (enabled === null || saving) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const preference = await setLoginAlertPreference(!enabled);
      setEnabled(preference.enabled);
      setNotice(
        preference.enabled
          ? "Email login alerts are on."
          : "Email login alerts are off.",
      );
    } catch (err) {
      setError(genericErrorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="border-t py-4">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h3 className="text-sm font-semibold">Login alerts</h3>
          <p className="mt-1 break-all text-sm text-muted-foreground">
            Email after each successful sign-in
            {merchant?.email ? ` to ${merchant.email}` : ""}.
          </p>
        </div>
        <SettingsSwitch
          label="Login alerts"
          checked={enabled ?? false}
          disabled={loading || saving || enabled === null}
          onChange={onChange}
        />
      </div>
      {loading ? (
        <p role="status" className="mt-2 text-sm text-muted-foreground">
          Loading login alert preference…
        </p>
      ) : null}
      {error ? (
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <p role="alert" className="text-sm text-destructive">{error}</p>
          {enabled === null ? (
            <button
              type="button"
              onClick={() => void loadPreference()}
              className="text-sm font-medium underline underline-offset-4"
            >
              Try again
            </button>
          ) : null}
        </div>
      ) : null}
      {notice ? (
        <p role="status" className="mt-2 text-sm text-muted-foreground">
          {notice}
        </p>
      ) : null}
    </div>
  );
}

function passwordActionError(err: unknown): string {
  if (err instanceof ApiError && (err.status === 400 || err.status === 401)) {
    return err.message;
  }
  return genericErrorMessage(err);
}

function TotpSettings() {
  const {
    getTotpStatus,
    beginTotpSetup,
    confirmTotpSetup,
    disableTotp,
    regenerateRecoveryCodes,
  } = useAuth();
  const [status, setStatus] = useState<TotpStatus | null>(null);
  const [setup, setSetup] = useState<TotpSetup | null>(null);
  const [recoveryCodes, setRecoveryCodes] = useState<string[]>([]);
  const [action, setAction] = useState<"setup" | "disable" | "regenerate" | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refreshStatus = useCallback(async () => {
    setLoading(true);
    try {
      setStatus(await getTotpStatus());
      setError(null);
    } catch (err) {
      setError(totpActionError(err));
    } finally {
      setLoading(false);
    }
  }, [getTotpStatus]);

  useEffect(() => {
    void refreshStatus();
  }, [refreshStatus]);

  async function onBeginSetup(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const password = String(new FormData(event.currentTarget).get("password"));
    setSaving(true);
    setError(null);
    try {
      setSetup(await beginTotpSetup(password));
      setAction(null);
    } catch (err) {
      setError(totpActionError(err));
    } finally {
      setSaving(false);
    }
  }

  async function onConfirmSetup(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const code = String(new FormData(event.currentTarget).get("code")).trim();
    setSaving(true);
    setError(null);
    try {
      setRecoveryCodes(await confirmTotpSetup(code));
      setSetup(null);
      setAction(null);
      await refreshStatus();
    } catch (err) {
      setError(totpActionError(err));
    } finally {
      setSaving(false);
    }
  }

  async function onDisable(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setSaving(true);
    setError(null);
    try {
      await disableTotp(
        String(form.get("password")),
        String(form.get("code")).trim(),
      );
      setSetup(null);
      setRecoveryCodes([]);
      setAction(null);
      await refreshStatus();
    } catch (err) {
      setError(totpActionError(err));
    } finally {
      setSaving(false);
    }
  }

  async function onRegenerateRecoveryCodes(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setSaving(true);
    setError(null);
    try {
      setRecoveryCodes(
        await regenerateRecoveryCodes(
          String(form.get("password")),
          String(form.get("code")).trim(),
        ),
      );
      setAction(null);
      await refreshStatus();
    } catch (err) {
      setError(totpActionError(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="border-t py-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h3 className="text-sm font-semibold">Authenticator app (2FA)</h3>
          <p className="mt-1 max-w-xl text-sm text-muted-foreground">
            Require a time-based code from an authenticator app after your password at sign-in.
          </p>
          <p className="mt-2 text-sm" role="status">
            {loading
              ? "Checking authenticator status…"
              : status?.enabled
                ? `Enabled${status.confirmedAt ? ` since ${new Date(status.confirmedAt).toLocaleDateString()}` : ""}. ${status.recoveryCodesRemaining} recovery codes remain.`
                : "Not enabled. Password sign-in will continue to use an email code."}
          </p>
        </div>
        {status?.enabled ? (
          <div className="flex shrink-0 flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                setAction(action === "regenerate" ? null : "regenerate");
                setError(null);
              }}
              disabled={loading || saving}
              className="h-9 border px-3 text-sm font-medium hover:bg-muted disabled:opacity-60"
            >
              Replace recovery codes
            </button>
            <button
              type="button"
              onClick={() => {
                setAction(action === "disable" ? null : "disable");
                setError(null);
              }}
              disabled={loading || saving}
              className="h-9 border border-destructive px-3 text-sm font-medium text-destructive hover:bg-destructive/5 disabled:opacity-60"
            >
              Turn off
            </button>
          </div>
        ) : !setup ? (
          <button
            type="button"
            onClick={() => {
              setAction(action === "setup" ? null : "setup");
              setError(null);
            }}
            disabled={loading || saving}
            className="h-9 shrink-0 border px-3 text-sm font-medium hover:bg-muted disabled:opacity-60"
          >
            Set up authenticator
          </button>
        ) : null}
      </div>

      {error ? (
        <p role="alert" className="mt-3 border border-destructive/40 bg-destructive/5 px-3 py-2 text-sm text-destructive">
          {error}
        </p>
      ) : null}

      {action === "setup" && !setup ? (
        <form className="mt-4 flex flex-col gap-3 border bg-muted/30 p-4 sm:flex-row sm:items-end" onSubmit={onBeginSetup}>
          <label className="flex flex-1 flex-col gap-1 text-sm">
            <span>Current password</span>
            <input
              name="password"
              type="password"
              autoComplete="current-password"
              required
              className="h-9 border bg-background px-3 focus-visible:outline-2 focus-visible:outline-ring"
            />
          </label>
          <button type="submit" disabled={saving} className="h-9 border px-3 text-sm font-medium hover:bg-muted disabled:opacity-60">
            {saving ? "Preparing…" : "Continue"}
          </button>
          <button type="button" disabled={saving} onClick={() => setAction(null)} className="h-9 px-3 text-sm underline underline-offset-4">
            Cancel
          </button>
        </form>
      ) : null}

      {setup ? (
        <div className="mt-4 grid gap-5 border bg-muted/30 p-4 sm:grid-cols-[auto_1fr] sm:items-center">
          <img
            src={setup.qrCodeDataUrl}
            alt="Scan this QR code with your authenticator app"
            className="size-48 border bg-white p-3"
          />
          <div>
            <h4 className="font-medium">Scan to connect your authenticator</h4>
            <p className="mt-1 text-sm text-muted-foreground">
              This setup code expires at {new Date(setup.expiresAt).toLocaleTimeString()}. If it expires, start setup again.
            </p>
            <p className="mt-3 text-sm">Can’t scan? Enter this key in your app:</p>
            <code className="mt-1 block break-all border bg-background p-2 text-sm">
              {setup.manualSetupKey}
            </code>
            <form className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-end" onSubmit={onConfirmSetup}>
              <label className="flex flex-col gap-1 text-sm">
                <span>6-digit authenticator code</span>
                <input
                  name="code"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  pattern="\d{6}"
                  maxLength={6}
                  required
                  autoFocus
                  className="h-9 w-40 border bg-background px-3 tracking-[0.3em] focus-visible:outline-2 focus-visible:outline-ring"
                />
              </label>
              <button type="submit" disabled={saving} className="h-9 border px-3 text-sm font-medium hover:bg-muted disabled:opacity-60">
                {saving ? "Verifying…" : "Verify and enable"}
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => {
                  setSetup(null);
                  setError(null);
                }}
                className="h-9 px-3 text-sm underline underline-offset-4"
              >
                Cancel
              </button>
            </form>
          </div>
        </div>
      ) : null}

      {action === "disable" || action === "regenerate" ? (
        <form
          className="mt-4 grid gap-3 border bg-muted/30 p-4 sm:grid-cols-2"
          onSubmit={action === "disable" ? onDisable : onRegenerateRecoveryCodes}
        >
          <label className="flex flex-col gap-1 text-sm">
            <span>Current password</span>
            <input
              name="password"
              type="password"
              autoComplete="current-password"
              required
              className="h-9 border bg-background px-3 focus-visible:outline-2 focus-visible:outline-ring"
            />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            <span>Current authenticator code</span>
            <input
              name="code"
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="\d{6}"
              maxLength={6}
              required
              className="h-9 border bg-background px-3 tracking-[0.3em] focus-visible:outline-2 focus-visible:outline-ring"
            />
          </label>
          <div className="flex gap-2 sm:col-span-2">
            <button type="submit" disabled={saving} className="h-9 border px-3 text-sm font-medium hover:bg-muted disabled:opacity-60">
              {saving ? "Checking…" : action === "disable" ? "Confirm and turn off" : "Replace codes"}
            </button>
            <button type="button" disabled={saving} onClick={() => setAction(null)} className="h-9 px-3 text-sm underline underline-offset-4">
              Cancel
            </button>
          </div>
        </form>
      ) : null}

      {recoveryCodes.length > 0 ? (
        <div className="mt-4 border border-primary/40 bg-primary/5 p-4">
          <h4 className="font-medium">Save these recovery codes</h4>
          <p className="mt-1 text-sm text-muted-foreground">
            Each code works once. They’re shown only now; store them somewhere private.
          </p>
          <ul className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-5">
            {recoveryCodes.map((code) => (
              <li key={code} className="border bg-background px-2 py-1 text-center font-mono text-sm">
                {code}
              </li>
            ))}
          </ul>
          <button
            type="button"
            onClick={() => setRecoveryCodes([])}
            className="mt-4 h-9 border px-3 text-sm font-medium hover:bg-background"
          >
            I’ve saved these codes
          </button>
        </div>
      ) : null}
    </div>
  );
}

function totpActionError(err: unknown): string {
  if (err instanceof ApiError && err.status === 401) {
    return err.message;
  }
  if (err instanceof ApiError && err.status === 409) {
    return err.message;
  }
  return genericErrorMessage(err);
}

function PasskeySettings() {
  const { listPasskeys, registerPasskey, removePasskey } = useAuth();
  const [passkeys, setPasskeys] = useState<MerchantPasskey[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [removePassword, setRemovePassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const supportsPasskeys = browserSupportsWebAuthn();

  const refreshPasskeys = useCallback(async () => {
    setLoading(true);
    try {
      setPasskeys(await listPasskeys());
      setLoadError(null);
    } catch (err) {
      setLoadError(genericErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [listPasskeys]);

  useEffect(() => {
    void refreshPasskeys();
  }, [refreshPasskeys]);

  async function onAddPasskey(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setNotice(null);
    setSaving(true);
    try {
      await registerPasskey(newPassword, newName.trim());
      setNewPassword("");
      setNewName("");
      setAdding(false);
      setNotice("Passkey added.");
      await refreshPasskeys();
    } catch (err) {
      setNewPassword("");
      setError(passkeyActionError(err));
    } finally {
      setSaving(false);
    }
  }

  async function onRemovePasskey(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!removingId) return;
    setError(null);
    setNotice(null);
    setSaving(true);
    try {
      await removePasskey(removingId, removePassword);
      setRemovingId(null);
      setRemovePassword("");
      setNotice("Passkey removed.");
      await refreshPasskeys();
    } catch (err) {
      setRemovePassword("");
      setError(passkeyActionError(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="border-t py-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h3 className="text-sm font-semibold">Passkeys</h3>
          <p className="mt-1 text-sm text-muted-foreground">
            Use Face ID, fingerprint, or your device PIN to sign in.
          </p>
        </div>
        {!adding ? (
          <button
            type="button"
            onClick={() => {
              setAdding(true);
              setError(null);
              setNotice(null);
            }}
            disabled={!supportsPasskeys || saving}
            className="h-9 shrink-0 border px-3 text-sm font-medium hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-50"
          >
            Add passkey
          </button>
        ) : null}
      </div>

      {error ? (
        <p role="alert" className="mt-3 border border-destructive/40 bg-destructive/5 px-3 py-2 text-sm text-destructive">
          {error}
        </p>
      ) : null}
      {loadError ? (
        <p role="alert" className="mt-3 border border-destructive/40 bg-destructive/5 px-3 py-2 text-sm text-destructive">
          {loadError}
        </p>
      ) : null}
      {notice ? (
        <p role="status" className="mt-3 border bg-muted px-3 py-2 text-sm">
          {notice}
        </p>
      ) : null}
      {!supportsPasskeys ? (
        <p className="mt-3 text-sm text-muted-foreground">
          Passkeys are not supported by this browser.
        </p>
      ) : null}

      {loading ? (
        <p className="mt-4 text-sm text-muted-foreground">Loading passkeys…</p>
      ) : loadError ? null : passkeys.length === 0 ? (
        <p className="mt-4 text-sm text-muted-foreground">
          No passkeys have been added.
        </p>
      ) : (
        <ul className="mt-4 divide-y border-y">
          {passkeys.map((passkey) => (
            <li
              key={passkey.id}
              className="flex flex-col gap-3 py-4 sm:flex-row sm:items-start sm:justify-between"
            >
              <div>
                <p className="text-sm font-medium">{passkey.name}</p>
                <p className="mt-1 text-sm text-muted-foreground">
                  {passkey.deviceType === "multiDevice"
                    ? "Synced passkey"
                    : "Device-bound passkey"}
                  {passkey.backedUp ? " · Backed up" : ""}
                  {" · Added "}
                  {new Date(passkey.createdAt).toLocaleDateString()}
                  {passkey.lastUsedAt
                    ? ` · Last used ${new Date(passkey.lastUsedAt).toLocaleDateString()}`
                    : ""}
                </p>
                {removingId === passkey.id ? (
                  <form
                    className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-end"
                    onSubmit={onRemovePasskey}
                  >
                    <label className="flex flex-col gap-1 text-sm">
                      <span>Current password</span>
                      <input
                        type="password"
                        autoComplete="current-password"
                        value={removePassword}
                        onChange={(event) =>
                          setRemovePassword(event.currentTarget.value)
                        }
                        required
                        className="h-9 border bg-background px-3 focus-visible:outline-2 focus-visible:outline-ring"
                      />
                    </label>
                    <button
                      type="submit"
                      disabled={saving}
                      className="h-9 border border-destructive px-3 text-sm font-medium text-destructive hover:bg-destructive/5"
                    >
                      Confirm removal
                    </button>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => {
                        setRemovingId(null);
                        setRemovePassword("");
                      }}
                      className="h-9 px-3 text-sm underline underline-offset-4"
                    >
                      Cancel
                    </button>
                  </form>
                ) : null}
              </div>
              {removingId !== passkey.id ? (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => {
                    setRemovingId(passkey.id);
                    setRemovePassword("");
                    setError(null);
                    setNotice(null);
                  }}
                  className="h-9 shrink-0 border px-3 text-sm font-medium hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring"
                >
                  Remove
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      )}

      {adding ? (
        <form className="mt-4 grid gap-3 border bg-muted/30 p-4 sm:grid-cols-2" onSubmit={onAddPasskey}>
          <label className="flex flex-col gap-1 text-sm">
            <span>Passkey name</span>
            <input
              value={newName}
              onChange={(event) => setNewName(event.currentTarget.value)}
              maxLength={80}
              placeholder="e.g. Work laptop"
              required
              className="h-9 border bg-background px-3 focus-visible:outline-2 focus-visible:outline-ring"
            />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            <span>Current password</span>
            <input
              type="password"
              autoComplete="current-password"
              value={newPassword}
              onChange={(event) => setNewPassword(event.currentTarget.value)}
              required
              className="h-9 border bg-background px-3 focus-visible:outline-2 focus-visible:outline-ring"
            />
          </label>
          <div className="flex gap-2 sm:col-span-2">
            <button
              type="submit"
              disabled={saving}
              className="h-9 border px-3 text-sm font-medium hover:bg-muted"
            >
              Continue
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => {
                setAdding(false);
                setNewPassword("");
              }}
              className="h-9 px-3 text-sm underline underline-offset-4"
            >
              Cancel
            </button>
          </div>
        </form>
      ) : null}
    </div>
  );
}

function passkeyActionError(err: unknown): string {
  if (err instanceof ApiError && err.status === 401) {
    return err.message;
  }
  if (err instanceof Error && err.name === "NotAllowedError") {
    return "Passkey setup was canceled or timed out. Try again.";
  }
  return genericErrorMessage(err);
}

function SettingsSwitch({
  label,
  checked,
  disabled,
  onChange,
}: {
  label: string;
  checked: boolean;
  disabled: boolean;
  onChange: () => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-label={label}
      aria-checked={checked}
      disabled={disabled}
      onClick={onChange}
      className={cn(
        "relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-60",
        checked ? "bg-primary" : "bg-muted",
      )}
    >
      <span
        className={cn(
          "size-4 rounded-full bg-background shadow-sm transition-transform",
          checked ? "translate-x-6" : "translate-x-1",
        )}
      />
    </button>
  );
}
