import { describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import {
  ME,
  TRANSACTIONS,
  calls,
  installFakeApi,
  me,
  renderApp,
  routes,
} from "./harness";

vi.mock("@/components/originkit/ui/hero-70/twist-ribbon", () => ({
  default: () => null,
}));

installFakeApi();

describe("backend-backed dashboard pages", () => {
  it("lists transactions and opens details from the merchant endpoint", async () => {
    routes[ME] = () => ({ status: 200, json: me });
    routes[TRANSACTIONS] = () => ({
      status: 200,
      json: {
        data: [
          {
            publicReference: "sp_test_payment",
            status: "SUCCEEDED",
            amountTambala: 10050,
            currency: "MWK",
            createdAt: "2026-12-01T10:00:00.000Z",
            description: "Test invoice",
            merchantReference: "INV-100",
          },
        ],
        nextCursor: null,
      },
    });
    routes["GET /v1/transactions/sp_test_payment"] = () => ({
      status: 200,
      json: {
        publicReference: "sp_test_payment",
        status: "SUCCEEDED",
        amountTambala: 10050,
        currency: "MWK",
        provider: "AIRTEL_MONEY",
        description: "Test invoice",
        merchantReference: "INV-100",
        createdAt: "2026-12-01T10:00:00.000Z",
        processedAt: "2026-12-01T10:01:00.000Z",
      },
    });

    renderApp("/dashboard");
    const user = userEvent.setup();
    await user.click(await screen.findByRole("link", { name: "Transactions" }));

    expect(
      await screen.findByRole("heading", { name: "Transactions" }),
    ).toBeInTheDocument();
    await user.click(
      await screen.findByRole("link", { name: "sp_test_payment" }),
    );

    expect(await screen.findByText("MWK 100.50")).toBeInTheDocument();
    expect(screen.getByText("Airtel Money")).toBeInTheDocument();
    expect(calls.map((call) => call.key)).toContain(
      "GET /v1/transactions/sp_test_payment",
    );
  });

  it("shows verification actions only while the profile is editable", async () => {
    routes[ME] = () => ({ status: 200, json: me });
    renderApp("/dashboard");
    const user = userEvent.setup();

    await user.click(await screen.findByRole("link", { name: "Verification" }));

    expect(
      await screen.findByRole("heading", { name: "Verification" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Submit for review" }),
    ).toBeDisabled();
    expect(screen.getByLabelText("Document type")).toBeInTheDocument();
  });

  it("completes secure verification uploads through the existing endpoints", async () => {
    routes[ME] = () => ({ status: 200, json: me });
    routes["POST /v1/merchants/documents/upload-url"] = (body) => {
      expect(body).toEqual({
        type: "NATIONAL_ID_FRONT",
        contentType: "application/pdf",
      });
      return {
        status: 201,
        json: {
          uploadId: "upload-1",
          uploadUrl: "https://storage.example/upload",
          method: "PUT",
          contentType: "application/pdf",
          maxFileSizeBytes: 1024,
        },
      };
    };
    routes["PUT /upload"] = () => ({ status: 200 });
    routes["POST /v1/merchants/documents/upload-1/complete"] = () => ({
      status: 201,
      json: { id: "document-1", status: "PENDING" },
    });

    renderApp("/dashboard");
    const user = userEvent.setup();
    await user.click(await screen.findByRole("link", { name: "Verification" }));
    await user.upload(
      screen.getByLabelText("Choose a file"),
      new File(["%PDF-test"], "identity.pdf", { type: "application/pdf" }),
    );
    await user.click(
      screen.getByRole("button", { name: "Upload document" }),
    );

    expect(
      await screen.findByText("National ID (front) uploaded for review."),
    ).toBeInTheDocument();
    expect(calls.map((call) => call.key)).toEqual(
      expect.arrayContaining([
        "POST /v1/merchants/documents/upload-url",
        "PUT /upload",
        "POST /v1/merchants/documents/upload-1/complete",
      ]),
    );
    expect(calls.find((call) => call.key === "PUT /upload")?.init?.credentials)
      .toBe("omit");
  });

  it("shows only payment methods returned by the API", async () => {
    routes[ME] = () => ({ status: 200, json: me });
    renderApp("/dashboard");
    const user = userEvent.setup();

    await user.click(
      await screen.findByRole("link", { name: "Payment methods" }),
    );

    expect(
      await screen.findByRole("heading", { name: "Payment methods" }),
    ).toBeInTheDocument();
    expect(await screen.findByText("USDT")).toBeInTheDocument();
    expect(screen.getByText("TRC20")).toBeInTheDocument();
  });

  it("makes backend-supported payment-link creation discoverable", async () => {
    routes[ME] = () => ({ status: 200, json: me });
    renderApp("/dashboard");
    const user = userEvent.setup();

    await user.click(
      await screen.findByRole("link", { name: "Payment links" }),
    );
    await user.click(
      screen.getByRole("button", { name: "Create payment link" }),
    );

    expect(
      await screen.findByRole("heading", { name: "Create payment link" }),
    ).toBeInTheDocument();
    expect(calls.map((call) => call.key)).toContain(
      "GET /v1/transactions/payment-options",
    );
  });
});
