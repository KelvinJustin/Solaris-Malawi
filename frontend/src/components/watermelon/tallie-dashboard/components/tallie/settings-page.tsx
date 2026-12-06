import { useState, type FormEvent, type ReactNode } from "react";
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
import { useAuth } from "@/lib/auth";
import {
  BUSINESS_TYPE_LABEL,
  statusMeta,
  type MerchantProfile,
} from "@/lib/profile";
import { useResource } from "@/lib/use-resource";
import { DashboardLink } from "./navigation";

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
  const { merchant, logout, expireSession } = useAuth();
  const profile = useResource(() =>
    api<MerchantProfile>("/merchants/profile"),
  );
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
          Manage your account, business, payout, branding, and security
          preferences.
        </p>
      </header>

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
                  value={
                    <StatusPill status={data.accountStatus} />
                  }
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
              title="Security"
              description="How you sign in to this account."
            >
              <dl className="grid gap-5 sm:grid-cols-2">
                <SettingRow
                  label="Login protection"
                  value="Password + emailed one-time code"
                />
                <SettingRow label="Signed in as" value={merchant?.email} />
              </dl>
              {logoutError ? (
                <p role="alert" className="mt-4 text-sm text-destructive">
                  {logoutError}
                </p>
              ) : null}
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="mt-5"
                disabled={isLoggingOut}
                onClick={() => void handleLogout()}
              >
                {isLoggingOut ? "Logging out…" : "Log out"}
              </Button>
            </SettingsSection>

            <section className="border border-destructive/30 bg-card px-4 py-4 sm:px-5 sm:py-5">
              <header className="mb-5 border-b border-destructive/20 pb-3">
                <h2 className="font-semibold tracking-tight text-destructive">
                  Danger zone
                </h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  Deleting your account soft-deletes your merchant profile and
                  signs you out. This cannot be undone from the dashboard.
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
          </div>
        )}
      </ResourceBoundary>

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
