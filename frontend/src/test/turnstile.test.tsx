import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Turnstile, takeTurnstileToken } from "@/components/Turnstile";
import { ME, calls, installFakeApi, renderApp, routes, unauth } from "./harness";

installFakeApi();
let options: Record<string, unknown>;
const renderWidget = vi.fn((_container: HTMLElement, config: Record<string, unknown>) => { options = config; return "widget-id"; });
const remove = vi.fn();
beforeEach(() => {
  vi.stubEnv("VITE_TURNSTILE_SITE_KEY", "test-site-key");
  window.turnstile = { render: renderWidget, remove };
  renderWidget.mockClear();
  remove.mockClear();
});
afterEach(() => {
  delete window.turnstile;
  vi.unstubAllEnvs();
  document.querySelector('script[data-solaris-turnstile]')?.remove();
});

describe("Turnstile", () => {
  it("enables on success, clears expired tokens, and removes the widget", () => {
    const ready = vi.fn();
    const { unmount } = render(<Turnstile onReady={ready} />);
    expect(options.sitekey).toBe("test-site-key");
    act(() => (options.callback as (token: string) => void)("first-token"));
    expect(ready).toHaveBeenLastCalledWith(true);
    expect(takeTurnstileToken()).toBe("first-token");
    expect(takeTurnstileToken()).toBe("");
    act(() => (options.callback as (token: string) => void)("expired-token"));
    act(() => (options["expired-callback"] as () => void)());
    expect(ready).toHaveBeenLastCalledWith(false);
    expect(takeTurnstileToken()).toBe("");
    unmount();
    expect(remove).toHaveBeenCalledWith("widget-id");
  });
  it("blocks sign in until verified, sends the token, and requires a fresh token after an error", async () => {
    routes[ME] = unauth;
    routes["POST /v1/auth/login"] = () => ({ status: 401, json: { message: "Invalid credentials" } });
    const user = userEvent.setup();
    renderApp("/login");
    await user.type(await screen.findByLabelText("Email"), "person@example.com");
    await user.type(screen.getByLabelText("Password"), "example-password");
    const submit = screen.getByRole("button", { name: "Log in" });
    expect(submit).toBeDisabled();
    act(() => (options.callback as (token: string) => void)("challenge-1"));
    expect(submit).toBeEnabled();
    await user.click(submit);
    await waitFor(() => expect(calls.some((call) => call.key === "POST /v1/auth/login")).toBe(true));
    const login = calls.find((call) => call.key === "POST /v1/auth/login");
    expect(JSON.parse(String(login?.init?.body))).toEqual({ email: "person@example.com", password: "example-password", turnstileToken: "challenge-1" });
    await waitFor(() => expect(submit).toBeDisabled());
    expect(renderWidget).toHaveBeenCalledTimes(2);
  });
  it("sends the completed registration form and security token", async () => {
    routes[ME] = unauth;
    routes["POST /v1/auth/register"] = () => ({ status: 201, json: {} });
    const user = userEvent.setup();
    renderApp("/register");
    await user.type(await screen.findByLabelText("Business name"), "Example business");
    await user.type(screen.getByLabelText("Email"), "person@example.com");
    await user.type(screen.getByLabelText("Phone number"), "+265XXXXXXXXX");
    await user.type(screen.getByLabelText("Password"), "example-password");
    expect(screen.getByRole("button", { name: "Sign up" })).toBeDisabled();
    act(() => (options.callback as (token: string) => void)("registration-token"));
    await user.click(screen.getByRole("button", { name: "Sign up" }));
    await waitFor(() => expect(calls.some((call) => call.key === "POST /v1/auth/register")).toBe(true));
    const registration = calls.find((call) => call.key === "POST /v1/auth/register");
    expect(JSON.parse(String(registration?.init?.body))).toEqual({ name: "Example business", email: "person@example.com", phone: "+265XXXXXXXXX", password: "example-password", turnstileToken: "registration-token" });
  });
  it("fails closed if the site key is absent", () => {
    vi.stubEnv("VITE_TURNSTILE_SITE_KEY", "");
    render(<Turnstile onReady={vi.fn()} />);
    expect(screen.getByRole("alert")).toHaveTextContent("Security check is unavailable");
    expect(renderWidget).not.toHaveBeenCalled();
  });
});
