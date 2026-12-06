import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Monitor, Moon, Sun, type LucideIcon } from "lucide-react";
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
import { StatusPill } from "@/components/StatusPill";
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
  statusMeta,
  type MerchantProfile,
} from "@/lib/profile";
import { useResource } from "@/lib/use-resource";
import type { Theme } from "./theme-provider";
import { DashboardLink } from "./navigation";
import { useTheme } from "./theme-provider";
import { cn } from "@/lib/utils";

const settingCategories = [
  {
    title: "Account & Profile",
    description: "Business details, contact information, and account identity.",
    href: "/account",
    action: "Manage profile",
  },
  {
    title: "Security & Authentication",
    description: "Sign-in, verification, and account security.",
  },
  {
    title: "Notifications",
    description: "Updates about your account and payment activity.",
    href: "/notifications",
    action: "Manage notifications",
  },
  {
    title: "Payment Configuration",
    description: "Payment methods available to your customers.",
    href: "/payment-methods",
    action: "Manage payment methods",
  },
  {
    title: "Team & Access",
    description: "Team members, roles, and workspace access.",
  },
  {
    title: "Settlement & Financial",
    description: "Settlement, payout, and financial preferences.",
  },
] as const;

const themeOptions: {
  value: Theme;
  label: string;
  description: string;
  Icon: LucideIcon;
}[] = [
  {
    value: "system",
    label: "System",
    description: "Match your device preference.",
    Icon: Monitor,
  },
  {
    value: "light",
    label: "Light",
    description: "Use a bright appearance.",
    Icon: Sun,
  },
  {
    value: "dark",
    label: "Dark",
    description: "Use a dimmed appearance.",
    Icon: Moon,
  },
];

function SettingsSection({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: ReactNode;
}) {
  return (
    <section className="border bg-card px-4 py-4 sm:px-5 sm:py-5">
      <header className="mb-5 border-b pb-3">
        <h2 className="font-semibold tracking-tight">{title}</h2>
        {description ? (
          <p className="mt-1 text-sm text-muted-foreground">{description}</p>
        ) : null}
      </header>
      {children}
    </section>
  );
}

function SettingRow({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs font-medium text-muted-foreground">{label}</dt>
      <dd className="mt-1 break-words text-sm font-medium">{value}</dd>
    </div>
  );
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

      <div className="grid gap-4 md:grid-cols-2">
        {settingCategories.map((category) => (
          <section key={category.title} className="border bg-card p-5 sm:p-6">
            <h2 className="font-semibold tracking-tight">{category.title}</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {category.description}
            </p>
            {"href" in category && "action" in category ? (
              <DashboardLink
                href={category.href}
                className="mt-4 inline-flex text-sm font-medium text-primary hover:underline"
              >
                {category.action}
              </DashboardLink>
            ) : null}
          </section>
        ))}
      </div>

      <ResourceBoundary
        resource={profile}
        errorTitle="Couldn't load your settings"
        loading={
          <div role="status" aria-live="polite" className="space-y-3">
            <span className="sr-only">Loading settings…</span>
            <Skeleton className="h-28 w-full" />
            <Skeleton className="h-40 w-full" />
            <Skeleton className="h-40 w-full" />
          </div>
        }
      >
        {(data) => (
          <div className="flex flex-col gap-5">
            <SettingsSection
              title="Account"
              description="The sign-in details for this Solaris account."
            >
              <dl className="grid gap-5 sm:grid-cols-3">
                <SettingRow label="Account holder" value={displayName} />
                <SettingRow label="Email address" value={merchant?.email} />
                <SettingRow
                  label="Account status"
                  value={<StatusPill status={data.accountStatus} />}
                />
              </dl>
            </SettingsSection>

            <SettingsSection
              title="Business & verification"
              description="Your registered business details and verification progress."
            >
              <dl className="grid gap-5 sm:grid-cols-3">
                <SettingRow
                  label="Business name"
                  value={data.businessName?.trim() || "Not provided"}
                />
                <SettingRow
                  label="Business type"
                  value={
                    data.businessType
                      ? BUSINESS_TYPE_LABEL[data.businessType]
                      : "Not provided"
                  }
                />
                <SettingRow
                  label="Verification"
                  value={statusMeta(data.accountStatus).label}
                />
              </dl>
              <div className="mt-5 flex flex-wrap gap-2">
                <Button asChild variant="outline" size="sm">
                  <DashboardLink href="/account">
                    Edit business details
                  </DashboardLink>
                </Button>
                <Button asChild variant="outline" size="sm">
                  <DashboardLink href="/verification">
                    Manage verification
                  </DashboardLink>
                </Button>
              </div>
            </SettingsSection>

            <SettingsSection
              title="Payouts"
              description="Where Solaris settles your collected payments."
            >
              <dl className="grid gap-5 sm:grid-cols-2">
                <SettingRow label="Settlement currency" value="MWK" />
                <SettingRow
                  label="Payout destination"
                  value="Registered with Solaris Operations"
                />
              </dl>
              <p className="mt-4 text-sm text-muted-foreground">
                Settlements are sent to the bank account or mobile wallet
                registered with Solaris. Contact support to change your payout
                destination.
              </p>
            </SettingsSection>

            <SettingsSection
              title="Checkout branding"
              description="The business logo shown on your profile."
            >
              {data.logoUrl ? (
                <img
                  src={data.logoUrl}
                  alt={`${data.businessName?.trim() || "Business"} logo`}
                  className="max-h-16 max-w-48 object-contain object-left"
                />
              ) : (
                <p className="text-sm text-muted-foreground">
                  No business logo has been added yet. Logo upload will be
                  available soon.
                </p>
              )}
            </SettingsSection>

            <SettingsSection
              title="Account access"
              description="Signed in as this account."
            >
              <dl className="mb-4">
                <SettingRow label="Email address" value={merchant?.email} />
              </dl>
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
            </SettingsSection>
          </div>
        )}
      </ResourceBoundary>

      <section className="border bg-card p-5 sm:p-6">
        <div>
          <h2 className="font-semibold tracking-tight">
            Login &amp; Authentication
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Manage passkeys and authenticator-based two-factor sign-in.
          </p>
        </div>

        <div className="mt-5 divide-y border-y">
          <PasswordSettings />
          <PasskeySettings />

          <TotpSettings />

          <LoginAlertsSettings />
        </div>
      </section>

      <section className="border bg-card p-5 sm:p-6">
        <div>
          <h2 className="font-semibold tracking-tight">Preferences</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Appearance settings for this device.
          </p>
        </div>

        <h3 className="mt-5 font-medium tracking-tight">Appearance</h3>
        <p className="mt-1 text-sm text-muted-foreground">
          Choose a theme or follow your device setting.
        </p>
        <fieldset className="mt-5 grid gap-3 sm:grid-cols-3">
          <legend className="sr-only">Theme</legend>
          {themeOptions.map(({ value, label, description, Icon }) => (
            <label key={value} className="relative block cursor-pointer">
              <input
                type="radio"
                name="theme"
                value={value}
                checked={theme === value}
                onChange={() => setTheme(value)}
                className="peer absolute inset-0 z-10 m-0 size-full cursor-pointer opacity-0"
              />
              <span className="relative flex min-h-32 flex-col gap-3 border bg-background p-4 transition-colors hover:border-primary peer-checked:border-primary peer-checked:bg-primary/5 peer-focus-visible:ring-2 peer-focus-visible:ring-ring">
                <Icon
                  className="size-5 text-muted-foreground"
                  aria-hidden="true"
                />
                <span className="font-medium">{label}</span>
                <span className="text-sm text-muted-foreground">
                  {description}
                </span>
              </span>
            </label>
          ))}
        </fieldset>
      </section>

      <section className="border border-destructive/30 bg-card px-4 py-4 sm:px-5 sm:py-5">
        <header className="mb-5 border-b border-destructive/20 pb-3">
          <h2 className="font-semibold tracking-tight text-destructive">
            Danger zone
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Deleting your account soft-deletes your merchant profile and signs
            you out. This cannot be undone from the dashboard.
          </p>
        </header>
        <Button
          type="button"
          variant="destructive"
          size="sm"
          onClick={() => setIsDeleteOpen(true)}
        >
          Delete account
        </Button>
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
    <div className="py-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h3 className="text-sm font-medium">Change password</h3>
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
    <div className="py-4">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h3 className="text-sm font-medium">Login alerts</h3>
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
    <div className="py-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h3 className="text-sm font-medium">Authenticator app (2FA)</h3>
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
    <div className="py-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h3 className="text-sm font-medium">Passkeys</h3>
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
