import { describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import {
  ME,
  OVERVIEW,
  TRANSACTIONS,
  calls,
  installFakeApi,
  me,
  renderApp,
  routes,
  unauth,
} from "./harness";

vi.mock("@/components/originkit/ui/hero-70/twist-ribbon", () => ({
  default: () => null,
}));

installFakeApi();

describe("dashboard route", () => {
  it("renders the payment dashboard with the create-payment action", async () => {
    routes[ME] = () => ({ status: 200, json: me });
    const router = renderApp("/dashboard");

    expect(
      await screen.findByRole("heading", { name: "Overview" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Create payment" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Team" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Settings" })).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Notifications" }),
    ).not.toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/dashboard");
    expect(await screen.findByText("No payments found.")).toBeInTheDocument();
    expect(calls.map((call) => call.key)).toEqual(
      expect.arrayContaining([ME, OVERVIEW, TRANSACTIONS]),
    );
  });

  it("requires authentication", async () => {
    routes[ME] = unauth;
    renderApp("/dashboard");

    expect(await screen.findByRole("heading", { name: "Welcome" })).toBeInTheDocument();
  });

  it("does not keep the old /home dashboard route", async () => {
    routes[ME] = unauth;
    const router = renderApp("/home");

    expect(await screen.findByRole("heading", { name: "Page not found" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Go back" })).toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole("button", { name: "Go to Solaris home" }));
    expect(router.state.location.pathname).toBe("/");
    expect(await screen.findByRole("link", { name: "Solaris home" })).toBeInTheDocument();
  });
});
