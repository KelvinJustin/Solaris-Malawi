import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import logo from "@/assets/logo.png";
import paymentImage from "@/assets/payment-infrastructure.jpg";
import { ApiError, NetworkError, api } from "@/lib/api";
import "./HostedCheckout.css";

type MwkCheckout = {
  reference: string;
  status: string;
  amountTambala: number;
  currency: string;
  description: string | null;
  canPay: boolean;
};

type CryptoCheckout = {
  reference: string;
  status: string;
  paymentType: "CRYPTO";
  provider: "NOWPAYMENTS";
  asset: string;
  network: string | null;
  amount: string;
  description: string | null;
  canPay: boolean;
};

type CheckoutSession = MwkCheckout | CryptoCheckout;

type PaymentInstructions = {
  paymentAddress: string;
  payAmount: string;
  asset: string;
  network: string | null;
  expiresAt: string | null;
};

type InitiationResponse = {
  reference: string;
  status:
    | "CREATED"
    | "PROCESSING"
    | "SUCCEEDED"
    | "FAILED"
    | "PENDING_RECONCILIATION"
    | "REVERSED";
  provider: string;
  message: string;
  payment_instructions?: PaymentInstructions;
};

type LoadState =
  | { kind: "loading" }
  | { kind: "ready" }
  | { kind: "error"; message: string; canRetry: boolean };

type PaymentState =
  | "idle"
  | "submitting"
  | "mobile-pending"
  | "crypto-pending"
  | "success"
  | "failed"
  | "reversed"
  | "uncertain"
  | "unavailable";

type MobileMoneyProvider = "AIRTEL_MONEY" | "TN_MPAMBA" | "TEST";

const TEST_PROVIDER_AVAILABLE = import.meta.env.DEV;
const mobileMoneyProviders: {
  provider: MobileMoneyProvider;
  name: string;
  detail: string;
}[] = [
  {
    provider: "AIRTEL_MONEY",
    name: "Airtel Money",
    detail: "Pay from your Airtel Money wallet",
  },
  {
    provider: "TN_MPAMBA",
    name: "TNM Mpamba",
    detail: "Pay from your TNM Mpamba wallet",
  },
  ...(TEST_PROVIDER_AVAILABLE
    ? [
        {
          provider: "TEST" as const,
          name: "Test provider",
          detail: "Development only",
        },
      ]
    : []),
];

function formatMwk(amountTambala: number): string {
  return new Intl.NumberFormat("en-MW", {
    style: "currency",
    currency: "MWK",
    currencyDisplay: "code",
    minimumFractionDigits: 2,
  }).format(amountTambala / 100);
}

function loadErrorMessage(error: unknown): { message: string; canRetry: boolean } {
  if (error instanceof NetworkError) {
    return { message: "We couldn't reach the payment service. Check your connection and try again.", canRetry: true };
  }
  if (error instanceof ApiError && error.status === 404) {
    return { message: "This payment link is invalid, expired, or has already been used. Ask the merchant for a new link.", canRetry: false };
  }
  return { message: "We couldn't load this payment. Try again, or ask the merchant for help.", canRetry: true };
}

export function HostedCheckout({ token }: { token: string }) {
  const [loadState, setLoadState] = useState<LoadState>({ kind: "loading" });
  const [session, setSession] = useState<CheckoutSession | null>(null);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [paymentState, setPaymentState] = useState<PaymentState>("idle");
  const [initiation, setInitiation] = useState<InitiationResponse | null>(null);
  const [phoneNumber, setPhoneNumber] = useState("");
  const [mobileProvider, setMobileProvider] =
    useState<MobileMoneyProvider>("AIRTEL_MONEY");
  const [phoneRequired, setPhoneRequired] = useState(false);
  const [requestError, setRequestError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState<string | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [checkError, setCheckError] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const instructions = initiation?.payment_instructions;

  useEffect(() => {
    let active = true;
    setLoadState({ kind: "loading" });
    setSession(null);
    setPaymentState("idle");
    setInitiation(null);
    setPhoneNumber("");
    setMobileProvider("AIRTEL_MONEY");
    setPhoneRequired(false);
    setRequestError(null);
    setCopied(false);
    setCopyError(null);
    setIsRefreshing(false);
    setCheckError(null);

    void api<CheckoutSession>(`/checkout/${encodeURIComponent(token)}`)
      .then((data) => {
        if (!active) return;
        setSession(data);
        setLoadState({ kind: "ready" });
      })
      .catch((error: unknown) => {
        if (!active) return;
        setLoadState({ kind: "error", ...loadErrorMessage(error) });
      });

    return () => {
      active = false;
    };
  }, [token, loadAttempt]);

  useEffect(() => {
    if (!instructions?.expiresAt) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1_000);
    return () => window.clearInterval(timer);
  }, [instructions?.expiresAt]);

  async function initiatePayment(event?: FormEvent<HTMLFormElement>) {
    event?.preventDefault();
    if (!session || !session.canPay || session.status !== "CREATED") return;

    const provider = "paymentType" in session ? "NOWPAYMENTS" : mobileProvider;
    if (provider === "TEST" && !TEST_PROVIDER_AVAILABLE) return;

    setRequestError(null);
    setPaymentState("submitting");

    try {
      const body =
        provider === "NOWPAYMENTS"
          ? { provider }
          : { provider, phoneNumber: phoneNumber.trim() };
      const result = await api<InitiationResponse>(
        `/checkout/${encodeURIComponent(token)}/pay`,
        { method: "POST", body },
      );
      setInitiation(result);

      if (result.status === "SUCCEEDED") {
        setPaymentState("success");
      } else if (result.status === "REVERSED") {
        setPaymentState("reversed");
      } else if (result.status === "FAILED") {
        setPaymentState("failed");
      } else if (result.status === "PENDING_RECONCILIATION") {
        setPaymentState("uncertain");
      } else if (provider === "NOWPAYMENTS" && result.payment_instructions) {
        setPaymentState("crypto-pending");
      } else if (provider === "NOWPAYMENTS") {
        setPaymentState("uncertain");
      } else {
        setPaymentState("mobile-pending");
      }
    } catch (error) {
      if (error instanceof ApiError && error.status === 400) {
        setRequestError(error.message);
        setPhoneRequired(/customer phone number is required/i.test(error.message));
        setPaymentState("idle");
        return;
      }

      if (error instanceof ApiError && (error.status === 404 || error.status === 409)) {
        setRequestError("This payment link is no longer available. Ask the merchant for a new link.");
        setPaymentState("unavailable");
        return;
      }

      setRequestError(
        error instanceof ApiError
          ? error.message
          : "We couldn't confirm whether the payment request reached the provider.",
      );
      setPaymentState("uncertain");
    }
  }

  async function checkStatus() {
    if (isRefreshing) return;

    setIsRefreshing(true);
    setCheckError(null);
    try {
      const data = await api<CheckoutSession>(
        `/checkout/${encodeURIComponent(token)}`,
      );
      setSession(data);

      if (data.status === "SUCCEEDED") {
        setPaymentState("success");
      } else if (data.status === "REVERSED") {
        setPaymentState("reversed");
      } else if (data.status === "FAILED") {
        setPaymentState("failed");
      } else if (data.status === "PENDING_RECONCILIATION") {
        setPaymentState("uncertain");
      }
      // Otherwise the payment is still pending; keep the current panel.
    } catch (error) {
      setCheckError(
        error instanceof ApiError
          ? error.message
          : "Couldn't check the payment status. Please try again.",
      );
    } finally {
      setIsRefreshing(false);
    }
  }

  async function copyAddress() {
    if (!instructions) return;
    setCopyError(null);
    setCopied(false);
    try {
      await navigator.clipboard.writeText(instructions.paymentAddress);
      setCopied(true);
    } catch {
      setCopyError("Copy isn't available here. Select and copy the address above.");
    }
  }

  if (loadState.kind === "loading") {
    return (
      <CheckoutFrame>
        <div className="hosted-checkout__loading" role="status" aria-live="polite">
          <span className="hosted-checkout__spinner" aria-hidden="true" />
          <p>Loading payment details…</p>
        </div>
      </CheckoutFrame>
    );
  }

  if (loadState.kind === "error") {
    return (
      <CheckoutFrame>
        <section className="hosted-checkout__message" role="alert">
          <span className="hosted-checkout__message-mark" aria-hidden="true">!</span>
          <h1>Payment link unavailable</h1>
          <p>{loadState.message}</p>
          {loadState.canRetry ? (
            <button
              type="button"
              className="btn-primary hosted-checkout__action"
              onClick={() => setLoadAttempt((attempt) => attempt + 1)}
            >
              Try again
            </button>
          ) : null}
        </section>
      </CheckoutFrame>
    );
  }

  if (!session) return null;

  const isCrypto = "paymentType" in session;
  const canPay = session.canPay && session.status === "CREATED";
  const expiryMs = instructions?.expiresAt ? Date.parse(instructions.expiresAt) : NaN;
  const secondsLeft = Number.isFinite(expiryMs) ? Math.max(0, Math.ceil((expiryMs - now) / 1_000)) : null;

  return (
    <CheckoutFrame>
      <header className="hosted-checkout__summary">
        <p className="hosted-checkout__eyebrow">Payment request</p>
        <h1>Complete your payment</h1>
        <p className="hosted-checkout__description">
          {session.description?.trim() || "Secure checkout"}
        </p>
        <div className="hosted-checkout__amount" aria-label="Amount due">
          {isCrypto ? (
            <>
              <span className="hosted-checkout__amount-value">{session.amount}</span>
              <span className="hosted-checkout__asset">{session.asset}</span>
            </>
          ) : (
            <span className="hosted-checkout__amount-value">{formatMwk(session.amountTambala)}</span>
          )}
        </div>
        {isCrypto ? (
          <p className="hosted-checkout__network">
            Network <span>{session.network ?? "Native"}</span>
          </p>
        ) : null}
        <p className="hosted-checkout__reference">
          Reference <span>{session.reference}</span>
        </p>
      </header>

      <section className="hosted-checkout__body" aria-live="polite" aria-atomic="true">
        {!canPay && paymentState === "idle" ? (
          <div className="hosted-checkout__notice" role="status">
            <h2>This payment is no longer available</h2>
            <p>Ask the merchant for a new payment link if you still need to pay.</p>
          </div>
        ) : null}

        {canPay && paymentState === "idle" && isCrypto ? (
          <div className="hosted-checkout__pay-panel">
            <p className="hosted-checkout__section-label">Pay with cryptocurrency</p>
            <p className="hosted-checkout__helper">
              The asset, network, and amount are set by the merchant. Send only the exact amount shown.
            </p>
            {requestError ? <p className="hosted-checkout__error" role="alert">{requestError}</p> : null}
            <button type="button" className="btn-primary hosted-checkout__action" onClick={() => void initiatePayment()}>
              Get payment address
            </button>
          </div>
        ) : null}

        {canPay && paymentState === "idle" && !isCrypto ? (
          <form
            className="hosted-checkout__pay-panel"
            onSubmit={(event) => void initiatePayment(event)}
          >
            <p className="hosted-checkout__section-label">Choose how to pay</p>
            <p className="hosted-checkout__helper">
              Select your mobile wallet. You’ll receive a payment prompt on your
              phone to approve.
            </p>
            <fieldset className="hosted-checkout__provider-options">
              <legend className="hosted-checkout__field-label">
                Mobile money provider
              </legend>
              {mobileMoneyProviders.map((option) => (
                <label
                  key={option.provider}
                  className={`hosted-checkout__provider-choice ${
                    mobileProvider === option.provider
                      ? "hosted-checkout__provider-choice--selected"
                      : ""
                  }`}
                >
                  <input
                    type="radio"
                    name="mobile-money-provider"
                    value={option.provider}
                    checked={mobileProvider === option.provider}
                    onChange={() => setMobileProvider(option.provider)}
                  />
                  <span>
                    <strong>{option.name}</strong>
                    <small>{option.detail}</small>
                  </span>
                </label>
              ))}
            </fieldset>
            <label className="hosted-checkout__field">
              <span>Mobile number</span>
              <input
                className="field"
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                value={phoneNumber}
                onChange={(event) => setPhoneNumber(event.target.value)}
                required={phoneRequired}
                placeholder="+265 991 234 567"
              />
            </label>
            <p className="hosted-checkout__helper">
              If the merchant specified a number, the prompt goes there.
              Otherwise, enter the number that should receive it.
            </p>
            {requestError ? (
              <p className="hosted-checkout__error" role="alert">
                {requestError}
              </p>
            ) : null}
            <button type="submit" className="btn-primary hosted-checkout__action">
              Send payment prompt
            </button>
          </form>
        ) : null}

        {paymentState === "submitting" ? (
          <div className="hosted-checkout__loading hosted-checkout__loading--inline" role="status">
            <span className="hosted-checkout__spinner" aria-hidden="true" />
            <p>Contacting the payment provider…</p>
          </div>
        ) : null}

        {paymentState === "crypto-pending" && instructions ? (
          <div className="hosted-checkout__invoice">
            <div className="hosted-checkout__invoice-heading">
              <span className="hosted-checkout__invoice-dot" aria-hidden="true" />
              <div>
                <h2>Send the exact amount</h2>
                <p>Use this address on the {instructions.network ?? "native"} network.</p>
              </div>
            </div>
            <div className="hosted-checkout__invoice-amount">
              <span>Amount to send</span>
              <strong>{instructions.payAmount} {instructions.asset}</strong>
            </div>
            <div className="hosted-checkout__address">
              <span className="hosted-checkout__address-label">Payment address</span>
              <code>{instructions.paymentAddress}</code>
            </div>
            <button type="button" className="hosted-checkout__copy" onClick={() => void copyAddress()}>
              {copied ? "Address copied" : "Copy address"}
            </button>
            {copyError ? <p className="hosted-checkout__error" role="alert">{copyError}</p> : null}
            <button
              type="button"
              className="btn-secondary hosted-checkout__action"
              disabled={isRefreshing}
              onClick={() => void checkStatus()}
            >
              {isRefreshing ? "Checking…" : "Check payment status"}
            </button>
            {checkError ? (
              <p className="hosted-checkout__error" role="alert">
                {checkError}
              </p>
            ) : null}
            {instructions.expiresAt ? (
              <p className="hosted-checkout__expiry">
                {secondsLeft === 0
                  ? "This payment address may have expired. Do not send funds; ask the merchant for a new link."
                  : `Payment address expires at ${new Date(instructions.expiresAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}${secondsLeft !== null ? ` · ${Math.floor(secondsLeft / 60)}:${String(secondsLeft % 60).padStart(2, "0")} left` : ""}`}
              </p>
            ) : null}
            <p className="hosted-checkout__pending-note">
              Waiting for provider confirmation. Use the button below to check
              again; do not send a second payment.
            </p>
          </div>
        ) : null}

        {paymentState === "mobile-pending" ? (
          <div className="hosted-checkout__result" role="status">
            <span className="hosted-checkout__result-mark hosted-checkout__result-mark--pending" aria-hidden="true">…</span>
            <h2>Check your phone</h2>
            <p>{initiation?.message || "Follow the payment prompt from your provider."}</p>
            <p className="hosted-checkout__pending-note">
              Check your wallet for the outcome. Use the button below to
              check again, or contact the merchant before trying again.
            </p>
            <button
              type="button"
              className="btn-secondary hosted-checkout__action"
              disabled={isRefreshing}
              onClick={() => void checkStatus()}
            >
              {isRefreshing ? "Checking…" : "Check payment status"}
            </button>
            {checkError ? (
              <p className="hosted-checkout__error" role="alert">
                {checkError}
              </p>
            ) : null}
          </div>
        ) : null}

        {paymentState === "success" ? (
          <div className="hosted-checkout__result" role="status">
            <span className="hosted-checkout__result-mark hosted-checkout__result-mark--success" aria-hidden="true">✓</span>
            <h2>Payment confirmed</h2>
            <p>{initiation?.message || "The provider confirmed this payment."}</p>
          </div>
        ) : null}

        {paymentState === "failed" ? (
          <div className="hosted-checkout__result" role="alert">
            <span className="hosted-checkout__result-mark hosted-checkout__result-mark--error" aria-hidden="true">!</span>
            <h2>Payment could not be started</h2>
            <p>{initiation?.message || "The provider did not accept this payment request."}</p>
            <p className="hosted-checkout__pending-note">Ask the merchant for a new payment link before trying again.</p>
          </div>
        ) : null}

        {paymentState === "reversed" ? (
          <div className="hosted-checkout__result" role="alert">
            <span className="hosted-checkout__result-mark hosted-checkout__result-mark--error" aria-hidden="true">!</span>
            <h2>Payment was reversed</h2>
            <p>{initiation?.message || "The provider reversed this payment."}</p>
            <p className="hosted-checkout__pending-note">Contact the merchant if you need help with this payment.</p>
          </div>
        ) : null}

        {paymentState === "uncertain" ? (
          <div className="hosted-checkout__result" role="alert">
            <span className="hosted-checkout__result-mark hosted-checkout__result-mark--pending" aria-hidden="true">?</span>
            <h2>Payment status is being checked</h2>
            <p>{initiation?.message || requestError || "We couldn't confirm whether the provider received the request."}</p>
            <p className="hosted-checkout__pending-note">Do not send another payment. Contact the merchant if you need help.</p>
            <button
              type="button"
              className="btn-secondary hosted-checkout__action"
              disabled={isRefreshing}
              onClick={() => void checkStatus()}
            >
              {isRefreshing ? "Checking…" : "Check payment status"}
            </button>
            {checkError ? (
              <p className="hosted-checkout__error" role="alert">
                {checkError}
              </p>
            ) : null}
          </div>
        ) : null}

        {paymentState === "unavailable" ? (
          <div className="hosted-checkout__result" role="alert">
            <span className="hosted-checkout__result-mark hosted-checkout__result-mark--error" aria-hidden="true">!</span>
            <h2>Payment link unavailable</h2>
            <p>{requestError}</p>
          </div>
        ) : null}
      </section>

      <footer className="hosted-checkout__footer">
        <span className="hosted-checkout__footer-rule" aria-hidden="true" />
        <p>Secure checkout by Solaris</p>
      </footer>
    </CheckoutFrame>
  );
}

function CheckoutFrame({ children }: { children: ReactNode }) {
  return (
    <main className="hosted-checkout">
      <div className="hosted-checkout__visual" aria-hidden="true">
        <img src={paymentImage} alt="" />
      </div>
      <section className="hosted-checkout__panel" aria-label="Checkout">
        <div className="hosted-checkout__brand">
          <div className="hosted-checkout__brand-identity">
            <img src={logo} alt="" />
            <span className="hosted-checkout__brand-name">Solaris</span>
          </div>
          <span className="hosted-checkout__brand-label">Hosted checkout</span>
        </div>
        <div className="hosted-checkout__content">{children}</div>
        <p className="hosted-checkout__support">
          Questions about this payment? Contact the merchant who sent this link.
        </p>
      </section>
    </main>
  );
}
