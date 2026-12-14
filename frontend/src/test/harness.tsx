import { afterEach, beforeEach, vi } from "vitest";
import { render } from "@testing-library/react";
import { RouterProvider, createMemoryHistory, createRouter } from "@tanstack/react-router";

import { routeTree } from "@/routeTree.gen";
import type { MerchantProfile } from "@/lib/profile";

// Minimal fake of the SmartPay API, keyed by "METHOD /path". Every real route lives under /v1
// (URI versioning in the backend's main.ts), so the keys include it on purpose: a client that
// forgets the prefix hits "Unhandled request" and the test fails.
export type Handler = (body: unknown) => { status: number; json?: unknown } | "network-error";

// Mutated in place (never reassigned) so importing files always see the current contents.
export const routes: Record<string, Handler> = {};
export const calls: { key: string; init?: RequestInit }[] = [];

export const ME = "GET /v1/auth/me";
export const PROFILE = "GET /v1/merchants/profile";
export const OVERVIEW = "GET /v1/transactions/overview";
export const TRANSACTIONS = "GET /v1/transactions";
export const PAYMENT_OPTIONS = "GET /v1/transactions/payment-options";
export const CREATE_TRANSACTION = "POST /v1/transactions";
export const MERCHANT_API_KEYS = "GET /v1/merchants/api-keys";

export const unauth = () => ({ status: 401, json: { message: "Unauthorized" } });
export const me = {
  userId: "u-1",
  name: "Test Merchant",
  email: "merchant@example.com",
};

export function profileFixture(overrides: Partial<MerchantProfile> = {}): MerchantProfile {
  return {
    id: "p-1",
    merchantId: "u-1",
    businessName: null,
    tradingName: null,
    businessType: null,
    businessRegistrationNo: null,
    taxIdentificationNo: null,
    merchantCategoryCode: null,
    industryDescription: null,
    supportEmail: null,
    supportPhone: null,
    websiteUrl: null,
    addressLine1: null,
    addressLine2: null,
    city: null,
    district: null,
    country: "MW",
    logoUrl: null,
    accountStatus: "PENDING_SUBMISSION",
    rejectionReason: null,
    submittedAt: null,
    approvedAt: null,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    documents: [],
    ...overrides,
  };
}

/** Call once at the top level of a test file: installs the fake fetch around every test. */
export function installFakeApi() {
  beforeEach(() => {
    calls.length = 0;
    localStorage.clear();
    sessionStorage.clear();
    for (const k of Object.keys(routes)) delete routes[k];
    // Signed-in screens load the profile; tests that care override this.
    routes[PROFILE] = () => ({ status: 200, json: profileFixture() });
    routes[OVERVIEW] = () => ({
      status: 200,
      json: {
        totalPayments: 0,
        pendingPayments: 0,
        fiatBalances: [],
        cryptoBalances: [],
      },
    });
    routes[TRANSACTIONS] = () => ({
      status: 200,
      json: { data: [], nextCursor: null },
    });
    routes[PAYMENT_OPTIONS] = () => ({
      status: 200,
      json: {
        crypto: [
          { currency: "usdttrc20", asset: "USDT", network: "TRC20" },
          { currency: "btc", asset: "BTC", network: null },
        ],
      },
    });
    routes[CREATE_TRANSACTION] = () => ({
      status: 201,
      json: {
        publicReference: "sp_test_payment",
        status: "CREATED",
        paymentType: "CRYPTO",
        amount: "1",
        asset: "USDT",
        network: "TRC20",
        checkout_url: "https://checkout.example.com/checkout/test-token",
        expires_at: "2026-12-03T11:00:00.000Z",
      },
    });
    routes[MERCHANT_API_KEYS] = () => ({ status: 200, json: [] });
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) => {
        const key = `${init?.method ?? "GET"} ${new URL(url).pathname}`;
        calls.push({ key, init });
        const h = routes[key];
        if (!h) throw new Error(`Unhandled request ${key}`);
        const contentType = new Headers(init?.headers).get("Content-Type");
        const body =
          init?.body && contentType?.includes("application/json")
            ? JSON.parse(String(init.body))
            : init?.body;
        const r = h(body);
        if (r === "network-error") throw new TypeError("Failed to fetch");
        return new Response(JSON.stringify(r.json ?? null), { status: r.status });
      }),
    );
  });
  afterEach(() => vi.unstubAllGlobals());
}

export function renderApp(path = "/") {
  const router = createRouter({ routeTree, history: createMemoryHistory({ initialEntries: [path] }) });
  render(<RouterProvider router={router} />);
  return router;
}
