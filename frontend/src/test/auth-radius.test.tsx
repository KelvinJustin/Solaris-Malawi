import { describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";

vi.mock("@simplewebauthn/browser", async (importOriginal) => ({
  ...await importOriginal<typeof import("@simplewebauthn/browser")>(),
  browserSupportsWebAuthn: () => true,
}));
import { ME, installFakeApi, renderApp, routes, unauth } from "./harness";

installFakeApi();

describe("login and signup control radius", () => {
  it("uses 4px for login fields and submit button", async () => {
    routes[ME] = unauth;
    renderApp("/login");
    expect(await screen.findByLabelText("Email")).toHaveClass("rounded-[4px]");
    expect(screen.getByLabelText("Password")).toHaveClass("rounded-[4px]");
    expect(screen.getByRole("button", { name: "Log in" })).toHaveClass("rounded-[4px]");
  });

  it("uses 4px for signup fields and submit button", async () => {
    routes[ME] = unauth;
    renderApp("/register");
    for (const label of ["Business name", "Email", "Phone number", "Password"]) {
      expect(await screen.findByLabelText(label)).toHaveClass("rounded-[4px]");
    }
    expect(screen.getByRole("button", { name: "Sign up" })).toHaveClass("rounded-[4px]", "bg-[#e8560a]", "text-neutral-950");
  });

  it("uses 4px for the passkey button", async () => {
    routes[ME] = unauth;
    renderApp("/login");
    expect(await screen.findByRole("button", { name: "Use a passkey" })).toHaveClass("rounded-[4px]");
  });
});
