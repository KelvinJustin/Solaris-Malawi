import { useRef, useState, type FormEvent } from "react";
import { Banknote, CheckCircle2, Coins, Link2, Plus } from "lucide-react";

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
import { formatAmountFromMinorUnits } from "@/lib/merchant-transactions";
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

type MwkCreatePaymentResponse = {
  publicReference: string;
  amountTambala: number;
  currency: "MWK";
  checkout_url: string | null;
  expires_at: string | null;
};

type CryptoCreatePaymentResponse = {
  publicReference: string;
  amount: string;
  asset: string;
  network: string | null;
  checkout_url: string | null;
  expires_at: string | null;
};

type CreatePaymentResponse =
  | MwkCreatePaymentResponse
  | CryptoCreatePaymentResponse;

type CreatedPayment = CreatePaymentResponse & { checkout_url: string };
type PaymentType = "MWK" | "CRYPTO";
type CreateTransactionRequest =
  | {
      paymentType: "MWK";
      amountTambala: number;
      customerPhone?: string;
      description?: string;
      merchantReference?: string;
    }
  | {
      paymentType: "CRYPTO";
      provider: "NOWPAYMENTS";
      asset: string;
      network: string | null;
      amount: string;
      description?: string;
      merchantReference?: string;
    };

type CreatePaymentDialogProps = {
  onOpenChange: (open: boolean) => void;
  onCreated?: () => void;
};

const AMOUNT_PATTERN = /^(?:0|[1-9]\d{0,17})(?:\.\d{1,18})?$/;
const MWK_AMOUNT_PATTERN = /^(?:0|[1-9]\d*)(?:\.\d{1,2})?$/;

function parseMwkAmount(amount: string): number | undefined {
  if (!MWK_AMOUNT_PATTERN.test(amount)) return undefined;
  const [whole, fraction = ""] = amount.split(".");
  const tambala = BigInt(whole) * 100n + BigInt(fraction.padEnd(2, "0"));
  if (tambala <= 0n || tambala > 2_147_483_647n) return undefined;
  return Number(tambala);
}

function formatMwkAmount(amountTambala: number) {
  return formatAmountFromMinorUnits(amountTambala, "MWK");
}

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
  const [paymentType, setPaymentType] = useState<PaymentType>("MWK");
  const [currency, setCurrency] = useState("");
  const [amount, setAmount] = useState("");
  const [merchantPhone, setMerchantPhone] = useState("");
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
    if (isSubmitting || profile.status !== "success") {
      return;
    }

    const merchantProfile = profile.data;

    if (merchantProfile.accountStatus !== "APPROVED") {
      setFormError("Your merchant account must be approved before creating payments.");
      return;
    }

    let requestBody: CreateTransactionRequest;
    if (paymentType === "CRYPTO") {
      if (paymentOptions.status !== "success") return;
      const selectedOption =
        paymentOptions.data.crypto.find(
          (option) => option.currency === currency,
        ) ?? paymentOptions.data.crypto[0];
      if (!selectedOption) {
        setFormError("No crypto payment options are currently available.");
        return;
      }
      if (!AMOUNT_PATTERN.test(amount) || !/[1-9]/.test(amount)) {
        setFormError("Enter a positive amount with up to 18 decimal places.");
        return;
      }
      requestBody = {
        paymentType: "CRYPTO",
        provider: "NOWPAYMENTS",
        asset: selectedOption.asset,
        network: selectedOption.network,
        amount,
        description: description.trim() || undefined,
        merchantReference: merchantReference.trim() || undefined,
      };
    } else {
      const amountTambala = parseMwkAmount(amount);
      if (amountTambala === undefined) {
        setFormError(
          "Enter a positive MWK amount with up to 2 decimal places.",
        );
        return;
      }
      requestBody = {
        paymentType: "MWK",
        amountTambala,
        customerPhone: merchantPhone.trim() || undefined,
        description: description.trim() || undefined,
        merchantReference: merchantReference.trim() || undefined,
      };
    }

    const key = idempotencyKey.current ?? crypto.randomUUID();
    idempotencyKey.current = key;
    setIsSubmitting(true);
    setFormError(null);

    try {
      const payment = await api<CreatePaymentResponse>("/transactions", {
        method: "POST",
        headers: { "Idempotency-Key": key },
        body: requestBody,
      });
      idempotencyKey.current = null;
      if (!payment.checkout_url) {
        onCreated?.();
        setFormError(
          "This payment was already created, but its checkout link has expired. Submit again to create a fresh payment link.",
        );
        return;
      }
      setCreatedPayment({
        ...payment,
        checkout_url: payment.checkout_url,
      });
      onCreated?.();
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
    setMerchantPhone("");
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
        className="tallie-dashboard payment-link-dialog no-scrollbar"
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
              : "Create a hosted checkout link for mobile money or crypto."}
          </DialogDescription>
        </DialogHeader>

        {createdPayment ? (
          <section className="flex min-w-0 flex-col gap-4">
            <div className="flex min-w-0 items-start gap-3 rounded-lg border border-success/30 bg-success/5 p-4">
              <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-success" />
              <div className="min-w-0">
                <p className="font-medium">Ready to share</p>
                <p className="mt-1 text-sm text-muted-foreground">
                  {"amountTambala" in createdPayment
                    ? formatMwkAmount(createdPayment.amountTambala)
                    : `${createdPayment.amount} ${createdPayment.asset}${createdPayment.network ? ` · ${createdPayment.network}` : ""}`}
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
                  className="min-w-0 flex-1 bg-white focus-visible:ring-accent-foreground dark:border-white/25 dark:bg-white/5"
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
              const approved = merchantProfile.accountStatus === "APPROVED";
              const selectedOption =
                paymentOptions.status === "success"
                  ? paymentOptions.data.crypto.find(
                      (option) => option.currency === currency,
                    ) ?? paymentOptions.data.crypto[0]
                  : undefined;

              return (
                <form
                  onSubmit={(event) => void createPayment(event)}
                  className="flex min-w-0 flex-col gap-4"
                >
                  <fieldset className="grid gap-2">
                    <legend className="mb-1.5 text-sm font-medium">
                      Payment type
                    </legend>
                    <div className="grid grid-cols-2 gap-2">
                      {([
                        {
                          value: "MWK",
                          label: "Mobile money",
                          detail: "Airtel Money · TNM Mpamba",
                          Icon: Banknote,
                        },
                        {
                          value: "CRYPTO",
                          label: "Cryptocurrency",
                          detail: "USDT, BTC and more",
                          Icon: Coins,
                        },
                      ] as const).map(({ value, label, detail, Icon }) => (
                        <label
                          key={value}
                          className={`flex cursor-pointer items-start gap-2.5 rounded-lg border p-3 transition-colors focus-within:ring-2 focus-within:ring-(--status-processing) focus-within:ring-offset-2 focus-within:ring-offset-background ${
                            paymentType === value
                              ? "border-(--status-processing) bg-card"
                              : "border-border bg-card hover:bg-muted/60 dark:border-white/15 dark:bg-white/5"
                          }`}
                        >
                          <input
                            type="radio"
                            name="payment-type"
                            value={value}
                            checked={paymentType === value}
                            onChange={() => {
                              setPaymentType(value);
                              setFormError(null);
                              idempotencyKey.current = null;
                            }}
                            disabled={isSubmitting}
                            className="sr-only"
                          />
                          <Icon className="mt-0.5 size-4 shrink-0 text-primary" />
                          <span className="min-w-0">
                            <span className="block text-sm font-medium">
                              {label}
                            </span>
                            <span className="mt-0.5 block text-xs text-muted-foreground">
                              {detail}
                            </span>
                          </span>
                        </label>
                      ))}
                    </div>
                  </fieldset>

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

                  {paymentType === "CRYPTO" ? (
                    <ResourceBoundary
                      resource={paymentOptions}
                      errorTitle="Couldn't load crypto payment options"
                      loading={
                        <p
                          role="status"
                          className="py-4 text-center text-sm text-muted-foreground"
                        >
                          Loading supported crypto…
                        </p>
                      }
                    >
                      {(options) =>
                        options.crypto.length === 0 ? (
                          <p
                            role="alert"
                            className="rounded-lg border border-warning/30 bg-warning/10 px-3 py-2.5 text-sm text-warning"
                          >
                            No crypto payment options are currently available.
                          </p>
                        ) : (
                          <label className="flex flex-col gap-1.5 text-sm font-medium">
                            Asset and network
                            <select
                              className="h-10 w-full rounded-md border border-input bg-white px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-foreground dark:border-white/25 dark:bg-white/5"
                              value={selectedOption?.currency ?? ""}
                              onChange={(event) =>
                                changeField(
                                  setCurrency,
                                  event.currentTarget.value,
                                )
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
                        )
                      }
                    </ResourceBoundary>
                  ) : null}

                  <label className="flex flex-col gap-1.5 text-sm font-medium">
                    Amount
                    <Input
                      type="text"
                      inputMode="decimal"
                      required
                      maxLength={paymentType === "MWK" ? 11 : 37}
                      placeholder={
                        paymentType === "MWK" ? "e.g. 25000.00" : "e.g. 25.50"
                      }
                      value={amount}
                      onChange={(event) =>
                        changeField(setAmount, event.currentTarget.value)
                      }
                      disabled={isSubmitting}
                      className="bg-white focus-visible:ring-accent-foreground dark:border-white/25 dark:bg-white/5"
                    />
                    <span className="text-xs font-normal text-muted-foreground">
                      {paymentType === "MWK"
                        ? "Enter the amount in MWK. 100 tambala = MWK 1.00."
                        : `Enter the amount in ${selectedOption?.asset ?? "the selected asset"}.`}
                    </span>
                  </label>

                  {paymentType === "MWK" ? (
                    <label className="flex flex-col gap-1.5 text-sm font-medium">
                      Customer mobile number{" "}
                      <span className="font-normal text-muted-foreground">
                        (optional)
                      </span>
                      <Input
                        type="tel"
                        inputMode="tel"
                        autoComplete="tel"
                        placeholder="+265 991 234 567"
                        value={merchantPhone}
                        onChange={(event) =>
                          changeField(setMerchantPhone, event.currentTarget.value)
                        }
                        disabled={isSubmitting}
                        className="bg-white focus-visible:ring-accent-foreground dark:border-white/25 dark:bg-white/5"
                      />
                      <span className="text-xs font-normal text-muted-foreground">
                        If provided, the payment prompt will be sent to this number.
                      </span>
                    </label>
                  ) : null}

                  <label className="flex flex-col gap-1.5 text-sm font-medium">
                    Description{" "}
                    <span className="font-normal text-muted-foreground">
                      (optional)
                    </span>
                    <Input
                      maxLength={255}
                      placeholder="What is this payment for?"
                      value={description}
                      onChange={(event) =>
                        changeField(setDescription, event.currentTarget.value)
                      }
                      disabled={isSubmitting}
                      className="bg-white focus-visible:ring-accent-foreground dark:border-white/25 dark:bg-white/5"
                    />
                  </label>

                  <label className="flex flex-col gap-1.5 text-sm font-medium">
                    Your reference{" "}
                    <span className="font-normal text-muted-foreground">
                      (optional)
                    </span>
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
                      className="bg-white focus-visible:ring-accent-foreground dark:border-white/25 dark:bg-white/5"
                    />
                  </label>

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
                        (paymentType === "CRYPTO" &&
                          (paymentOptions.status !== "success" ||
                            paymentOptions.data.crypto.length === 0))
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
      </DialogContent>
    </Dialog>
  );
}
