import { describe, expect, it } from "vitest";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import {
  CREATE_TRANSACTION,
  ME,
  PROFILE,
  calls,
  installFakeApi,
  me,
  profileFixture,
  renderApp,
  routes,
} from "./harness";

installFakeApi();

describe("dashboard payment links", () => {
  it("creates an MWK mobile-money checkout link with an idempotency key", async () => {
    routes[ME] = () => ({ status: 200, json: me });
    routes[PROFILE] = () => ({
      status: 200,
      json: profileFixture({ accountStatus: "APPROVED" }),
    });
    let submittedBody: unknown;
    routes[CREATE_TRANSACTION] = (body) => {
      submittedBody = body;
      return {
        status: 201,
        json: {
          publicReference: "sp_mwk_test",
          status: "CREATED",
          amountTambala: 2550,
          currency: "MWK",
          checkout_url: "https://checkout.example.com/checkout/mwk-test",
          expires_at: "2026-12-03T11:00:00.000Z",
        },
      };
    };

    const user = userEvent.setup();
    renderApp("/dashboard");

    await user.click(
      await screen.findByRole("button", { name: "Create payment" }),
    );
    await user.type(await screen.findByRole("textbox", { name: /Amount/ }), "25.50");
    await user.type(
      screen.getByRole("textbox", { name: /Customer mobile number/ }),
      "+265991234567",
    );
    await user.click(screen.getByRole("button", { name: "Create link" }));

    expect(
      await screen.findByRole("heading", { name: "Payment link created" }),
    ).toBeInTheDocument();
    expect(submittedBody).toEqual({
      paymentType: "MWK",
      amountTambala: 2550,
      customerPhone: "+265991234567",
    });
    expect(screen.getByText("MWK 25.50")).toBeInTheDocument();
    expect(
      screen.getByRole("textbox", { name: "Created payment link" }),
    ).toHaveValue("https://checkout.example.com/checkout/mwk-test");
  });

  it("creates a crypto checkout link with backend-supported options and an idempotency key", async () => {
    routes[ME] = () => ({ status: 200, json: me });
    routes[PROFILE] = () => ({
      status: 200,
      json: profileFixture({ accountStatus: "APPROVED" }),
    });
    let submittedBody: unknown;
    routes[CREATE_TRANSACTION] = (body) => {
      submittedBody = body;
      return {
        status: 201,
        json: {
          publicReference: "sp_crypto_test",
          status: "CREATED",
          paymentType: "CRYPTO",
          amount: "25.50",
          asset: "USDT",
          network: "TRC20",
          checkout_url: "https://checkout.example.com/checkout/crypto-test",
          expires_at: "2026-12-03T11:00:00.000Z",
        },
      };
    };

    const user = userEvent.setup();
    renderApp("/dashboard");

    await user.click(
      await screen.findByRole("button", { name: "Create payment" }),
    );
    await user.click(screen.getByRole("radio", { name: /Cryptocurrency/ }));
    await user.type(await screen.findByRole("textbox", { name: /Amount/ }), "25.50");
    await user.click(screen.getByRole("button", { name: "Create link" }));

    expect(
      await screen.findByRole("heading", { name: "Payment link created" }),
    ).toBeInTheDocument();
    expect(submittedBody).toEqual({
      paymentType: "CRYPTO",
      provider: "NOWPAYMENTS",
      asset: "USDT",
      network: "TRC20",
      amount: "25.50",
    });
    const createCall = calls.find((call) => call.key === CREATE_TRANSACTION);
    expect(
      new Headers(createCall?.init?.headers).get("Idempotency-Key"),
    ).toBeTruthy();
    expect(
      screen.getByRole("textbox", { name: "Created payment link" }),
    ).toHaveValue("https://checkout.example.com/checkout/crypto-test");
  });
});
