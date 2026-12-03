import { describe, expect, it, vi } from "vitest";
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { ME, installFakeApi, renderApp, routes } from "./harness";

vi.mock("@/components/originkit/ui/hero-70/twist-ribbon", () => ({
  default: () => null,
}));

installFakeApi();

describe("public announcement", () => {
  it("appears above the hero, links to account creation, and can be dismissed", async () => {
    routes[ME] = () => "network-error";
    renderApp("/");

    const announcement = await screen.findByRole("region", {
      name: "Announcement",
    });
    expect(announcement).toHaveTextContent(
      "Accept payments across multiple rails with Solaris.",
    );
    expect(
      within(announcement).getByRole("link", { name: "Create account" }),
    ).toHaveAttribute("href", "/register");
    expect(announcement.compareDocumentPosition(screen.getByRole("banner"))).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );

    await userEvent.click(
      within(announcement).getByRole("button", {
        name: "Dismiss announcement",
      }),
    );
    expect(
      screen.queryByRole("region", { name: "Announcement" }),
    ).not.toBeInTheDocument();
  });
});
