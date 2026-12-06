import { useState, type FormEvent } from "react";
import { KeyRound, Plus, ShieldCheck, X } from "lucide-react";
import { ResourceBoundary } from "@/components/states";
import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { api, ApiError } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { formatDate } from "@/lib/format";
import type { MerchantProfile } from "@/lib/profile";
import { useResource } from "@/lib/use-resource";

type ApiKeyEnvironment = "TEST" | "LIVE";
type ApiKeyStatus = "ACTIVE" | "REVOKED";

type MerchantApiKey = {
  id: string;
  keyId: string;
  name: string | null;
  environment: ApiKeyEnvironment;
  status: ApiKeyStatus;
  lastUsedAt: string | null;
  expiresAt: string | null;
  revokedAt: string | null;
  createdAt: string;
};

type CreatedMerchantApiKey = Omit<MerchantApiKey, "status" | "lastUsedAt" | "revokedAt"> & {
  secret: string;
  apiKey: string;
};

function formatDateTime(value: string | null) {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "—"
    : date.toLocaleString("en-GB", {
        day: "numeric",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      });
}

function localDateTimeNow() {
  const now = new Date();
  now.setMinutes(now.getMinutes() - now.getTimezoneOffset() + 1);
  return now.toISOString().slice(0, 16);
}

function statusFor(key: MerchantApiKey) {
  if (key.status === "REVOKED") return "Revoked";
  if (key.expiresAt && Date.parse(key.expiresAt) <= Date.now()) return "Expired";
  return "Active";
}

function statusClassName(status: string) {
  if (status === "Active") return "bg-success/10 text-success";
  if (status === "Expired") return "bg-warning/15 text-warning";
  return "bg-muted text-muted-foreground";
}

export function IntegrationsPage() {
  const { expireSession } = useAuth();
  const apiKeys = useResource(() =>
    api<MerchantApiKey[]>("/merchants/api-keys"),
  );
  const profile = useResource(() =>
    api<MerchantProfile>("/merchants/profile"),
  );
  const [isCreateFormOpen, setIsCreateFormOpen] = useState(false);
  const [name, setName] = useState("");
  const [environment, setEnvironment] =
    useState<ApiKeyEnvironment>("TEST");
  const [expiresAt, setExpiresAt] = useState("");
  const [isCreating, setIsCreating] = useState(false);
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [confirmingRevokeId, setConfirmingRevokeId] = useState<string | null>(
    null,
  );
  const [createdKey, setCreatedKey] =
    useState<CreatedMerchantApiKey | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const canCreateLive =
    profile.status === "success" &&
    profile.data.accountStatus === "APPROVED";

  function showActionError(error: unknown, fallback: string) {
    if (error instanceof ApiError && error.status === 401) {
      expireSession();
      return;
    }
    setActionError(error instanceof Error ? error.message : fallback);
  }

  function openCreateForm() {
    setActionError(null);
    setActionMessage(null);
    setIsCreateFormOpen(true);
  }

  function closeCreateForm() {
    if (isCreating) return;
    setIsCreateFormOpen(false);
    setActionError(null);
    setName("");
    setEnvironment("TEST");
    setExpiresAt("");
  }

  async function createKey(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isCreating) return;
    if (environment === "LIVE" && !canCreateLive) {
      setActionError("Live API keys require an approved merchant account.");
      return;
    }

    let expiration: string | undefined;
    if (expiresAt) {
      const date = new Date(expiresAt);
      if (!Number.isFinite(date.getTime()) || date.getTime() <= Date.now()) {
        setActionError("Choose an expiration time in the future.");
        return;
      }
      expiration = date.toISOString();
    }

    setIsCreating(true);
    setActionError(null);
    setActionMessage(null);
    try {
      const credential = await api<CreatedMerchantApiKey>(
        "/merchants/api-keys",
        {
          method: "POST",
          body: {
            name: name.trim() || undefined,
            environment,
            expiresAt: expiration,
          },
        },
      );
      setCreatedKey(credential);
      setName("");
      setEnvironment("TEST");
      setExpiresAt("");
      setIsCreateFormOpen(false);
      apiKeys.reload();
    } catch (error) {
      showActionError(error, "Couldn't create the API key. Please try again.");
    } finally {
      setIsCreating(false);
    }
  }

  async function revokeKey(key: MerchantApiKey) {
    if (key.status === "REVOKED" || revokingId) return;
    setRevokingId(key.id);
    setActionError(null);
    setActionMessage(null);
    try {
      await api<unknown>(`/merchants/api-keys/${encodeURIComponent(key.id)}`, {
        method: "DELETE",
      });
      setConfirmingRevokeId(null);
      setActionMessage(`${key.name || key.keyId} was revoked.`);
      apiKeys.reload();
    } catch (error) {
      showActionError(error, "Couldn't revoke the API key. Please try again.");
    } finally {
      setRevokingId(null);
    }
  }

  return (
    <div className="flex flex-col gap-6 px-4 py-6 md:px-8 md:py-10">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-sm font-medium text-primary">Integrations</p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight">
            Developer API keys
          </h1>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
            Create HMAC credentials for server-to-server requests. Keep secrets
            on your server and never include them in browser or mobile code.
          </p>
        </div>
        {!isCreateFormOpen && !createdKey ? (
          <Button type="button" size="sm" onClick={openCreateForm}>
            <Plus />
            Create API key
          </Button>
        ) : null}
      </header>

      <section className="border bg-card p-5 sm:p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h2 className="font-semibold tracking-tight">
              Checkout Sessions API
            </h2>
            <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
              Initialize a hosted checkout from your server, then redirect the
              customer to the returned checkout URL.
            </p>
          </div>
        </div>
        <div className="mt-4 flex min-w-0 items-center gap-2">
          <code className="min-w-0 flex-1 overflow-x-auto rounded-lg bg-muted px-3 py-2 text-xs">
            POST /v1/merchant-api/checkout/sessions
          </code>
          <CopyButton
            value="POST /v1/merchant-api/checkout/sessions"
            label="checkout sessions endpoint"
          />
        </div>
        <p className="mt-3 text-xs text-muted-foreground">
          Send <code>X-Solaris-Key-Id</code>,{" "}
          <code>X-Solaris-Timestamp</code>, <code>X-Solaris-Nonce</code>, and{" "}
          <code>X-Solaris-Signature</code> with each signed request.
        </p>
      </section>

      {actionError ? (
        <p
          role="alert"
          className="rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive"
        >
          {actionError}
        </p>
      ) : null}
      {actionMessage ? (
        <p
          role="status"
          className="rounded-lg border border-success/30 bg-success/10 px-4 py-3 text-sm text-success"
        >
          {actionMessage}
        </p>
      ) : null}

      {createdKey ? (
        <section className="border border-primary/30 bg-card p-5 sm:p-6">
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-start gap-3">
              <ShieldCheck className="mt-0.5 size-5 shrink-0 text-primary" />
              <div>
                <h2 className="font-semibold tracking-tight">
                  Save this API secret now
                </h2>
                <p className="mt-1 text-sm font-medium">
                  {createdKey.name || "Unnamed API key"} ·{" "}
                  {createdKey.environment}
                </p>
                <p className="mt-1 text-sm text-muted-foreground">
                  The secret is shown once and cannot be retrieved later. Store
                  it in a server-side secrets manager; never expose it in
                  browser code.
                </p>
              </div>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Dismiss and hide the API secret"
              onClick={() => {
                setCreatedKey(null);
              }}
            >
              <X />
            </Button>
          </div>
          <div className="mt-5 grid gap-4">
            {[
              {
                field: "apiKey",
                label: "Bearer API key",
                value: createdKey.apiKey || `${createdKey.keyId}.${createdKey.secret}`,
              },
              { field: "keyId", label: "Key ID", value: createdKey.keyId },
            ].map((item) => (
              <div key={item.field} className="flex min-w-0 flex-col gap-2">
                <span className="text-xs font-medium text-muted-foreground">
                  {item.label}
                </span>
                <div className="flex min-w-0 items-center gap-2">
                  <code className="min-w-0 flex-1 break-all rounded-lg bg-muted px-3 py-2 text-xs">
                    {item.value}
                  </code>
                  <CopyButton
                    value={item.value}
                    label={
                      item.field === "apiKey"
                        ? "Bearer API key"
                        : "API key ID"
                    }
                  />
                </div>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {isCreateFormOpen ? (
        <form
          onSubmit={(event) => void createKey(event)}
          className="border bg-card p-5 sm:p-6"
        >
          <div className="mb-5">
            <h2 className="font-semibold tracking-tight">Create API key</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Choose an environment and give the key a recognizable name.
            </p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            <label className="flex flex-col gap-1.5 text-sm font-medium">
              Key name
              <Input
                value={name}
                maxLength={100}
                placeholder="e.g. Production checkout service"
                onChange={(event) => setName(event.currentTarget.value)}
              />
            </label>
            <label className="flex flex-col gap-1.5 text-sm font-medium">
              Environment
              <select
                className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                value={environment}
                onChange={(event) => {
                  const value = event.currentTarget.value;
                  if (value === "TEST" || value === "LIVE") {
                    setEnvironment(value);
                  }
                }}
              >
                <option value="TEST">TEST — development</option>
                <option value="LIVE" disabled={!canCreateLive}>
                  LIVE — production
                </option>
              </select>
              {!canCreateLive ? (
                <p className="text-xs font-normal text-muted-foreground">
                  Live API keys require an approved merchant account.
                </p>
              ) : null}
            </label>
            <label className="flex flex-col gap-1.5 text-sm font-medium">
              Expires at (optional)
              <Input
                type="datetime-local"
                min={localDateTimeNow()}
                value={expiresAt}
                onChange={(event) => setExpiresAt(event.currentTarget.value)}
              />
            </label>
          </div>
          {environment === "LIVE" ? (
            <p className="mt-3 text-sm text-muted-foreground">
              Live credentials can access production endpoints. Keep them out
              of client-side code.
            </p>
          ) : null}
          <div className="mt-5 flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={isCreating}
              onClick={closeCreateForm}
            >
              Cancel
            </Button>
            <Button type="submit" size="sm" disabled={isCreating}>
              <KeyRound />
              {isCreating ? "Creating…" : "Create key"}
            </Button>
          </div>
        </form>
      ) : null}

      <section className="border bg-card">
        <div className="flex flex-col gap-1 border-b p-5 sm:p-6">
          <h2 className="font-semibold tracking-tight">API credentials</h2>
          <p className="text-sm text-muted-foreground">
            Secrets are never included in this list. Revoke a key immediately if
            it may have been exposed.
          </p>
        </div>
        <ResourceBoundary
          resource={apiKeys}
          errorTitle="Couldn't load API keys"
          loading={
            <div
              role="status"
              className="p-6 text-sm text-muted-foreground"
            >
              Loading API keys…
            </div>
          }
        >
          {(keys) =>
            keys.length === 0 ? (
              <div className="flex flex-col items-center gap-2 px-5 py-12 text-center">
                <KeyRound className="size-6 text-muted-foreground" />
                <p className="font-medium">No API keys yet</p>
                <p className="text-sm text-muted-foreground">
                  Create a TEST key to start integrating with the Solaris API.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow className="hover:bg-transparent">
                      <TableHead className="min-w-56 px-5">Key</TableHead>
                      <TableHead className="min-w-24">Environment</TableHead>
                      <TableHead className="min-w-24">Status</TableHead>
                      <TableHead className="min-w-40">Last used</TableHead>
                      <TableHead className="min-w-40">Expires</TableHead>
                      <TableHead className="w-36 text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {keys.map((key) => {
                      const status = statusFor(key);
                      return (
                        <TableRow key={key.id}>
                          <TableCell className="px-5 py-4">
                            <div className="flex flex-col gap-1">
                              <span className="font-medium">
                                {key.name || "Unnamed API key"}
                              </span>
                              <code className="text-xs text-muted-foreground">
                                {key.keyId}
                              </code>
                              <span className="text-xs text-muted-foreground">
                                Created {formatDate(key.createdAt) ?? "—"}
                              </span>
                            </div>
                          </TableCell>
                          <TableCell>
                            <span
                              className={
                                key.environment === "LIVE"
                                  ? "rounded-full bg-primary/10 px-2.5 py-1 text-xs font-medium text-primary"
                                  : "rounded-full bg-muted px-2.5 py-1 text-xs font-medium text-muted-foreground"
                              }
                            >
                              {key.environment}
                            </span>
                          </TableCell>
                          <TableCell>
                            <span
                              className={`rounded-full px-2.5 py-1 text-xs font-medium ${statusClassName(status)}`}
                            >
                              {status}
                            </span>
                          </TableCell>
                          <TableCell className="text-sm text-muted-foreground">
                            {key.lastUsedAt
                              ? formatDateTime(key.lastUsedAt)
                              : "Never"}
                          </TableCell>
                          <TableCell className="text-sm text-muted-foreground">
                            {key.expiresAt
                              ? formatDateTime(key.expiresAt)
                              : "No expiry"}
                          </TableCell>
                          <TableCell className="text-right">
                            {key.status === "REVOKED" ? (
                              <span className="text-xs text-muted-foreground">
                                Revoked
                              </span>
                            ) : confirmingRevokeId === key.id ? (
                              <div className="flex justify-end gap-1">
                                <Button
                                  type="button"
                                  variant="destructive"
                                  size="sm"
                                  disabled={revokingId === key.id}
                                  onClick={() => void revokeKey(key)}
                                >
                                  {revokingId === key.id
                                    ? "Revoking…"
                                    : "Confirm"}
                                </Button>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  disabled={revokingId === key.id}
                                  onClick={() => setConfirmingRevokeId(null)}
                                >
                                  Cancel
                                </Button>
                              </div>
                            ) : (
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                disabled={revokingId !== null}
                                onClick={() => {
                                  setActionError(null);
                                  setConfirmingRevokeId(key.id);
                                }}
                              >
                                Revoke
                              </Button>
                            )}
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            )
          }
        </ResourceBoundary>
      </section>
    </div>
  );
}
