import { describe, expect, it } from "vitest";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { ME, installFakeApi, renderApp, routes, unauth } from "./harness";

installFakeApi();

const checkoutGet = "GET /v1/checkout/example-token";
const checkoutPay = "POST /v1/checkout/example-token/pay";

const cryptoCheckout = {
  reference: "SOL-CRYPTO-101",
  status: "CREATED",
  paymentType: "CRYPTO",
  provider: "NOWPAYMENTS",
  asset: "USDT",
  network: "TRC20",
  amount: "25.75",
  description: "Order 101",
  canPay: true,
};

describe("hosted checkout", () => {
  it("renders a public checkout even when the merchant session request fails", async () => {
    routes[ME] = () => "network-error";
    routes[checkoutGet] = () => ({ status: 200, json: cryptoCheckout });

    renderApp("/checkout/example-token");

    expect(await screen.findByRole("heading", { name: "Complete your payment" })).toBeInTheDocument();
    expect(screen.getByText("25.75")).toBeInTheDocument();
    expect(screen.queryByText("Can't reach SmartPay")).not.toBeInTheDocument();
  });

  it("uses the saved crypto denomination and displays the provider address without claiming payment", async () => {
    routes[ME] = unauth;
    routes[checkoutGet] = () => ({ status: 200, json: cryptoCheckout });
    routes[checkoutPay] = (body) => {
      expect(body).toEqual({ provider: "NOWPAYMENTS" });
      return {
        status: 201,
        json: {
          reference: "SOL-CRYPTO-101",
          status: "PROCESSING",
          provider: "NOWPAYMENTS",
          message: "Payment request accepted. Awaiting customer completion.",
          payment_instructions: {
            paymentAddress: "TQx9exampleWalletAddress",
            payAmount: "25.75",
            asset: "USDT",
            network: "TRC20",
            expiresAt: null,
          },
        },
      };
    };

    const user = userEvent.setup();
    renderApp("/checkout/example-token");
    await user.click(await screen.findByRole("button", { name: "Get payment address" }));

    expect(await screen.findByText("TQx9exampleWalletAddress")).toBeInTheDocument();
    expect(screen.getByText("25.75 USDT")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Send the exact amount" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Payment confirmed" })).not.toBeInTheDocument();
    expect(screen.getByText(/Use the button below to check/)).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Check payment status" }),
    ).toBeInTheDocument();
  });

  it("does not allow a duplicate attempt when the payment request outcome is unknown", async () => {
    routes[ME] = unauth;
    routes[checkoutGet] = () => ({ status: 200, json: cryptoCheckout });
    routes[checkoutPay] = () => "network-error";

    const user = userEvent.setup();
    renderApp("/checkout/example-token");
    await user.click(await screen.findByRole("button", { name: "Get payment address" }));

    expect(await screen.findByRole("heading", { name: "Payment status is being checked" })).toBeInTheDocument();
    expect(screen.getByText(/Do not send another payment/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Get payment address" })).not.toBeInTheDocument();
  });

  it("lets a mobile-money customer supply a number after the backend requires one", async () => {
    routes[ME] = unauth;
    routes[checkoutGet] = () => ({
      status: 200,
      json: {
        reference: "SOL-MWK-201",
        status: "CREATED",
        amountTambala: 123450,
        currency: "MWK",
        description: "Order 201",
        canPay: true,
      },
    });
    routes[checkoutPay] = (body) => {
      const request = body as { provider: string; phoneNumber: string };
      if (!request.phoneNumber) {
        return { status: 400, json: { message: "A customer phone number is required." } };
      }
      expect(request).toEqual({
        provider: "AIRTEL_MONEY",
        phoneNumber: "+265991234567",
      });
      return {
        status: 201,
        json: {
          reference: "SOL-MWK-201",
          status: "PROCESSING",
          provider: "AIRTEL_MONEY",
          message: "Payment request accepted. Awaiting customer completion.",
        },
      };
    };

    const user = userEvent.setup();
    renderApp("/checkout/example-token");
    expect(await screen.findByText(/MWK\s+1,234\.50/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Send payment prompt" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("A customer phone number is required.");

    await user.type(screen.getByLabelText("Mobile number"), "+265991234567");
    await user.click(screen.getByRole("button", { name: "Send payment prompt" }));
    expect(await screen.findByRole("heading", { name: "Check your phone" })).toBeInTheDocument();
    expect(screen.getByText(/Use the button below to check again/)).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Check payment status" }),
    ).toBeInTheDocument();
  });

  it("initiates a TNM Mpamba prompt with the TNM payment rail", async () => {
    routes[ME] = unauth;
    routes[checkoutGet] = () => ({
      status: 200,
      json: {
        reference: "SOL-MWK-202",
        status: "CREATED",
        amountTambala: 5000,
        currency: "MWK",
        description: "Order 202",
        canPay: true,
      },
    });
    routes[checkoutPay] = (body) => {
      expect(body).toEqual({
        provider: "TN_MPAMBA",
        phoneNumber: "+265881234567",
      });
      return {
        status: 201,
        json: {
          reference: "SOL-MWK-202",
          status: "PROCESSING",
          provider: "TN_MPAMBA",
          message: "Payment request accepted. Awaiting customer completion.",
        },
      };
    };

    const user = userEvent.setup();
    renderApp("/checkout/example-token");
    await user.click(
      await screen.findByRole("radio", { name: /TNM Mpamba/ }),
    );
    await user.type(
      screen.getByLabelText("Mobile number"),
      "+265881234567",
    );
    await user.click(screen.getByRole("button", { name: "Send payment prompt" }));

    expect(
      await screen.findByRole("heading", { name: "Check your phone" }),
    ).toBeInTheDocument();
  });
});
