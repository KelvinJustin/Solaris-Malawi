import { useRef, useState, type FormEvent } from "react";
import { CheckCircle2, Link2, Plus } from "lucide-react";

import { ResourceBoundary } from "@/components/states";
import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";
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
import { useAuth } from "@/lib/auth";
import type { MerchantProfile } from "@/lib/profile";
import { useResource } from "@/lib/use-resource";

type CryptoPaymentOption = {
  currency: string;
  asset: string;
  network: string | null;
};

type PaymentOptionsResponse = {
  crypto: CryptoPaymentOption[];
};

type CreatePaymentResponse = {
  publicReference: string;
  amount: string;
  asset: string;
  network: string | null;
  checkout_url: string | null;
  expires_at: string | null;
};

type CreatedPayment = Omit<CreatePaymentResponse, "checkout_url"> & {
  checkout_url: string;
};

type CreatePaymentDialogProps = {
  onOpenChange: (open: boolean) => void;
  onCreated: () => void;
};

const AMOUNT_PATTERN = /^(?:0|[1-9]\d{0,17})(?:\.\d{1,18})?$/;

function formatExpiry(value: string | null) {
  if (!value) return "No expiry information provided";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "the expiry time shown in checkout"
    : date.toLocaleString();
}

export function CreatePaymentDialog({
  onOpenChange,
  onCreated,
}: CreatePaymentDialogProps) {
  const { expireSession } = useAuth();
  const paymentOptions = useResource(() =>
    api<PaymentOptionsResponse>("/transactions/payment-options"),
  );
  const profile = useResource(() => api<MerchantProfile>("/merchants/profile"));
  const [currency, setCurrency] = useState("");
  const [amount, setAmount] = useState("");
  const [description, setDescription] = useState("");
  const [merchantReference, setMerchantReference] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [createdPayment, setCreatedPayment] = useState<CreatedPayment | null>(
    null,
  );
  const idempotencyKey = useRef<string | null>(null);

  function changeField(setValue: (value: string) => void, value: string) {
    setValue(value);
    idempotencyKey.current = null;
    setFormError(null);
  }

  async function createPayment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (
      isSubmitting ||
      paymentOptions.status !== "success" ||
      profile.status !== "success"
    ) {
      return;
    }

    const availableOptions = paymentOptions.data.crypto;
    const merchantProfile = profile.data;

    if (merchantProfile.accountStatus !== "APPROVED") {
      setFormError("Your merchant account must be approved before creating payments.");
      return;
    }

    const selectedOption =
      availableOptions.find((option) => option.currency === currency) ??
      availableOptions[0];
    if (!selectedOption) {
      setFormError("No crypto payment options are currently available.");
      return;
    }

    if (!AMOUNT_PATTERN.test(amount) || !/[1-9]/.test(amount)) {
      setFormError("Enter a positive amount with up to 18 decimal places.");
      return;
    }

    const key = idempotencyKey.current ?? crypto.randomUUID();
    idempotencyKey.current = key;
    setIsSubmitting(true);
    setFormError(null);

    try {
      const payment = await api<CreatePaymentResponse>("/transactions", {
        method: "POST",
        headers: { "Idempotency-Key": key },
        body: {
          paymentType: "CRYPTO",
          provider: "NOWPAYMENTS",
          asset: selectedOption.asset,
          network: selectedOption.network,
          amount,
          description: description.trim() || undefined,
          merchantReference: merchantReference.trim() || undefined,
        },
      });
      idempotencyKey.current = null;
      if (!payment.checkout_url) {
        onCreated();
        setFormError(
          "This payment was already created, but its checkout link has expired. Submit again to create a fresh payment link.",
        );
        return;
      }
      setCreatedPayment({
        ...payment,
        checkout_url: payment.checkout_url,
      });
      onCreated();
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        expireSession();
      } else {
        setFormError(
          error instanceof Error
            ? error.message
            : "Couldn't create the payment link. Please try again.",
        );
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  function startAnotherPayment() {
    setCreatedPayment(null);
    setAmount("");
    setDescription("");
    setMerchantReference("");
    setFormError(null);
    idempotencyKey.current = null;
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!isSubmitting) onOpenChange(open);
      }}
    >
      <DialogContent
        showCloseButton={!isSubmitting}
        aria-describedby="create-payment-description"
      >
        <DialogHeader className="min-w-0">
          <DialogTitle>
            {createdPayment ? "Payment link created" : "Create payment link"}
          </DialogTitle>
          <DialogDescription id="create-payment-description">
            {createdPayment
              ? "Share this secure checkout link with your customer."
              : "Create a hosted checkout link for a crypto payment."}
          </DialogDescription>
        </DialogHeader>

        {createdPayment ? (
          <section className="flex min-w-0 flex-col gap-4">
            <div className="flex min-w-0 items-start gap-3 rounded-lg border border-success/30 bg-success/5 p-4">
              <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-success" />
              <div className="min-w-0">
                <p className="font-medium">Ready to share</p>
                <p className="mt-1 text-sm text-muted-foreground">
                  {createdPayment.amount} {createdPayment.asset}
                  {createdPayment.network ? ` · ${createdPayment.network}` : ""}
                </p>
                <p className="mt-1 text-sm text-muted-foreground">
                  Reference{" "}
                  <code className="break-all font-mono text-foreground">
                    {createdPayment.publicReference}
                  </code>
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Expires {formatExpiry(createdPayment.expires_at)}
                </p>
              </div>
            </div>
            <div className="flex min-w-0 flex-col gap-1.5 text-sm font-medium">
              <label htmlFor="created-payment-link">Checkout link</label>
              <div className="flex min-w-0 gap-2">
                <Input
                  id="created-payment-link"
                  aria-label="Created payment link"
                  readOnly
                  value={createdPayment.checkout_url}
                  className="min-w-0 flex-1"
                  onFocus={(event) => event.currentTarget.select()}
                />
                <CopyButton value={createdPayment.checkout_url} label="payment link" />
              </div>
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => onOpenChange(false)}
              >
                Done
              </Button>
              <Button type="button" size="sm" onClick={startAnotherPayment}>
                <Plus />
                Create another
              </Button>
            </DialogFooter>
          </section>
        ) : (
          <ResourceBoundary
            resource={paymentOptions}
            errorTitle="Couldn't load crypto payment options"
            loading={
              <div role="status" className="py-8 text-center text-sm text-muted-foreground">
                Loading supported crypto…
              </div>
            }
          >
            {(options) => (
              <ResourceBoundary
                resource={profile}
                errorTitle="Couldn't check merchant account status"
                loading={
                  <div
                    role="status"
                    className="py-8 text-center text-sm text-muted-foreground"
                  >
                    Checking account status…
                  </div>
                }
              >
                {(merchantProfile) => {
                  const approved =
                    merchantProfile.accountStatus === "APPROVED";
                  const selectedOption =
                    options.crypto.find(
                      (option) => option.currency === currency,
                    ) ?? options.crypto[0];

                  return (
                    <form
                      onSubmit={(event) => void createPayment(event)}
                      className="flex min-w-0 flex-col gap-4"
                    >
                      <div className="rounded-lg border border-primary/20 bg-primary/5 px-3 py-2.5 text-sm">
                        <span className="font-medium">Crypto only</span>
                        <span className="text-muted-foreground">
                          {" "}· Mobile money and bank payment adapters are not available yet.
                        </span>
                      </div>

                      {!approved ? (
                        <p
                          role="alert"
                          className="rounded-lg border border-warning/30 bg-warning/10 px-3 py-2.5 text-sm text-warning"
                        >
                          Your merchant account must be approved before you can
                          create payment links.
                        </p>
                      ) : null}

                      {formError ? (
                        <p
                          role="alert"
                          className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2.5 text-sm text-destructive"
                        >
                          {formError}
                        </p>
                      ) : null}

                      {options.crypto.length === 0 ? (
                        <p
                          role="alert"
                          className="rounded-lg border border-warning/30 bg-warning/10 px-3 py-2.5 text-sm text-warning"
                        >
                          No crypto payment options are currently available.
                        </p>
                      ) : (
                        <>
                          <label className="flex flex-col gap-1.5 text-sm font-medium">
                            Asset and network
                            <select
                              className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                              value={selectedOption?.currency ?? ""}
                              onChange={(event) =>
                                changeField(setCurrency, event.currentTarget.value)
                              }
                              disabled={isSubmitting}
                            >
                              {options.crypto.map((option) => (
                                <option
                                  key={option.currency}
                                  value={option.currency}
                                >
                                  {option.asset}
                                  {option.network
                                    ? ` · ${option.network}`
                                    : " · Native"}
                                </option>
                              ))}
                            </select>
                          </label>

                          <label className="flex flex-col gap-1.5 text-sm font-medium">
                            Amount
                            <Input
                              type="text"
                              inputMode="decimal"
                              required
                              maxLength={37}
                              placeholder="e.g. 25.50"
                              value={amount}
                              onChange={(event) =>
                                changeField(setAmount, event.currentTarget.value)
                              }
                              disabled={isSubmitting}
                            />
                            <span className="text-xs font-normal text-muted-foreground">
                              Enter the amount in {selectedOption?.asset ?? "the selected asset"}.
                            </span>
                          </label>

                          <label className="flex flex-col gap-1.5 text-sm font-medium">
                            Description <span className="font-normal text-muted-foreground">(optional)</span>
                            <Input
                              maxLength={255}
                              placeholder="What is this payment for?"
                              value={description}
                              onChange={(event) =>
                                changeField(
                                  setDescription,
                                  event.currentTarget.value,
                                )
                              }
                              disabled={isSubmitting}
                            />
                          </label>

                          <label className="flex flex-col gap-1.5 text-sm font-medium">
                            Your reference <span className="font-normal text-muted-foreground">(optional)</span>
                            <Input
                              maxLength={100}
                              placeholder="Order or invoice number"
                              value={merchantReference}
                              onChange={(event) =>
                                changeField(
                                  setMerchantReference,
                                  event.currentTarget.value,
                                )
                              }
                              disabled={isSubmitting}
                            />
                          </label>
                        </>
                      )}

                      <DialogFooter className="mt-2">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={isSubmitting}
                          onClick={() => onOpenChange(false)}
                        >
                          Cancel
                        </Button>
                        <Button
                          type="submit"
                          size="sm"
                          disabled={
                            isSubmitting ||
                            !approved ||
                            options.crypto.length === 0
                          }
                        >
                          <Link2 />
                          {isSubmitting ? "Creating link…" : "Create link"}
                        </Button>
                      </DialogFooter>
                    </form>
                  );
                }}
              </ResourceBoundary>
            )}
          </ResourceBoundary>
        )}
      </DialogContent>
    </Dialog>
  );
}
