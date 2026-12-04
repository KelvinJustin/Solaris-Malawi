import { describe, expect, it, vi } from "vitest";
import { screen, within } from "@testing-library/react";

import { ME, installFakeApi, renderApp, routes } from "./harness";

vi.mock("@/components/originkit/ui/hero-70/twist-ribbon", () => ({
  default: () => null,
}));

installFakeApi();

describe("public footer", () => {
  it("renders Solaris branding and working account destinations", async () => {
    routes[ME] = () => "network-error";
    renderApp("/");

    const ctaHeading = await screen.findByRole("heading", {
      name: "Simplify payments with Solaris.",
    });
    const footer = await screen.findByRole("contentinfo");
    expect(footer).toHaveClass("bg-white");
    expect(ctaHeading.compareDocumentPosition(footer)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
    const ctaSection = ctaHeading.closest("section");
    expect(ctaSection).not.toBeNull();
    if (!ctaSection) throw new Error("CTA heading must be inside its section");
    expect(
      within(ctaSection).getByRole("link", { name: "Create account" }),
    ).toHaveAttribute("href", "/register");
    expect(within(footer).getByText("Stay in the loop")).toBeInTheDocument();
    expect(within(footer).getByRole("link", { name: "Create account" })).toHaveAttribute(
      "href",
      "/register",
    );
    expect(within(footer).getByRole("link", { name: "Log in" })).toHaveAttribute(
      "href",
      "/login",
    );
    expect(within(footer).getByRole("link", { name: "Dashboard" })).toHaveAttribute(
      "href",
      "/dashboard",
    );
  });
});
