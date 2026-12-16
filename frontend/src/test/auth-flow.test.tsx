import { describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { ME, calls, installFakeApi, me, renderApp, routes, unauth } from "./harness";

vi.mock("@/components/originkit/ui/hero-70/twist-ribbon", () => ({
  default: () => null,
}));

vi.mock("@simplewebauthn/browser", () => ({
  browserSupportsWebAuthn: () => true,
  startAuthentication: vi.fn().mockResolvedValue({
    id: "credential-id",
    rawId: "credential-id",
    type: "public-key",
    response: {
      clientDataJSON: "client-data",
      authenticatorData: "authenticator-data",
      signature: "signature",
      userHandle: "opaque-user-id",
    },
    clientExtensionResults: {},
  }),
  startRegistration: vi.fn(),
}));

vi.mock("@/components/Turnstile", async () => {
  const React = await import("react");
  return {
    Turnstile: ({ onReady }: { onReady: (ready: boolean) => void }) => {
      React.useEffect(() => { onReady(true); }, [onReady]);
      return null;
    },
    takeTurnstileToken: () => undefined,
  };
});

installFakeApi();

/** Fakes a merchant without 2FA or passkeys: password login emails an OTP. */
function fakeEmailOtpLogin(code = "123456") {
  let loggedIn = false;
  routes[ME] = () => (loggedIn ? { status: 200, json: me } : unauth());
  routes["POST /v1/auth/login"] = (body) => {
    expect(body).toEqual({ email: "merchant@example.com", password: "secret123" });
    return {
      status: 201,
      json: { method: "EMAIL_OTP", message: "Login verification code sent", email: "merchant@example.com" },
    };
  };
  routes["POST /v1/auth/verify-login"] = (body) => {
    expect(body).toEqual({ email: "merchant@example.com", code });
    loggedIn = true;
    return { status: 200, json: { message: "Login successful", accessToken: "otp-token" } };
  };
}

/** Fakes a merchant with a registered passkey: password login issues a session directly. */
function fakePasskeyHolderLogin() {
  let loggedIn = false;
  routes[ME] = () => (loggedIn ? { status: 200, json: me } : unauth());
  routes["POST /v1/auth/login"] = (body) => {
    expect(body).toEqual({ email: "merchant@example.com", password: "secret123" });
    loggedIn = true;
    return {
      status: 201,
      json: { method: "SESSION", accessToken: "session-token-1", redirectTo: "/home" },
    };
  };
}

async function submitCredentials(email = "merchant@example.com", password = "secret123") {
  const user = userEvent.setup();
  await user.type(await screen.findByLabelText("Email"), email);
  await user.type(screen.getByLabelText("Password"), password);
  await user.click(screen.getByRole("button", { name: "Log in" }));
  return user;
}

async function submitEmailCode(user: ReturnType<typeof userEvent.setup>, code = "123456") {
  const field = await screen.findByLabelText("Login code");
  await user.clear(field);
  await user.type(field, code);
  await user.click(screen.getByRole("button", { name: "Verify and log in" }));
}

describe("API base URL", () => {
  it("sends every request under /v1 with credentials", async () => {
    routes[ME] = unauth;
    renderApp("/login");
    await screen.findByRole("heading", { name: "Welcome" });
    expect(calls[0]!.key).toBe("GET /v1/auth/me");
    expect(calls.every((c) => c.key.split(" ")[1]!.startsWith("/v1/"))).toBe(true);
    expect(calls.every((c) => c.init?.credentials === "include")).toBe(true);
  });
});

describe("session restore", () => {
  it("shows the login page at /login when /auth/me returns 401", async () => {
    routes[ME] = unauth;
    renderApp("/login");
    expect(await screen.findByRole("heading", { name: "Welcome" })).toBeInTheDocument();
  });

  it("opens the dashboard when /auth/me succeeds (cookie restored on refresh)", async () => {
    routes[ME] = () => ({ status: 200, json: me });
    renderApp("/login");
    expect(await screen.findByRole("heading", { name: "Overview" })).toBeInTheDocument();
  });

  it("redirects a logged-out visitor from /dashboard to the login page", async () => {
    routes[ME] = unauth;
    renderApp("/dashboard");
    expect(await screen.findByRole("heading", { name: "Welcome" })).toBeInTheDocument();
  });

  it("shows the offline TV and retries a network failure without treating it as logged out", async () => {
    routes[ME] = () => "network-error";
    renderApp("/login");
    expect(await screen.findByRole("heading", { name: "Can't reach our systems" })).toBeInTheDocument();
    expect(document.querySelector('.server-offline[aria-hidden="true"] .screen')).toBeInTheDocument();
    expect(screen.queryByText(/check your network/i)).not.toBeInTheDocument();
    expect(screen.getByText("Please try again in a moment.")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Welcome" })).not.toBeInTheDocument();
    routes[ME] = unauth;
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("heading", { name: "Welcome" })).toBeInTheDocument();
  });

  it("treats a 500 from /auth/me as unknown, not as logged out", async () => {
    routes[ME] = () => ({ status: 500, json: { message: "Internal server error" } });
    renderApp("/login");
    expect(await screen.findByRole("heading", { name: "Can't reach our systems" })).toBeInTheDocument();
  });
});

describe("public landing page", () => {
  it("renders Hero 70 at / without waiting for merchant authentication", async () => {
    routes[ME] = () => "network-error";
    renderApp("/");

    expect(await screen.findByRole("link", { name: "Solaris home" })).toBeInTheDocument();
    expect(await screen.findByRole("heading", { level: 1 })).toBeInTheDocument();
    expect(
      screen.getByText(
        "Everything your business needs to accept, process and manage payments. One platform. Multiple payment rails. A simpler way to move money.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Read Documentation" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Get Started" })).toBeInTheDocument();
    for (const label of ["Products", "Developers", "Resources"]) {
      expect(screen.getByRole("button", { name: label })).toBeInTheDocument();
    }
    expect(
      screen
        .getAllByRole("link", { name: "Pricing" })
        .some((link) => link.getAttribute("href") === "/pricing"),
    ).toBe(true);
    expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute(
      "href",
      "/signin",
    );
    expect(screen.getByRole("link", { name: "Get started" })).toHaveAttribute(
      "href",
      "/register",
    );
    expect(screen.queryByRole("heading", { name: "Can't reach our systems" })).not.toBeInTheDocument();
  });

  it("routes the hero sign-in destination to the existing login screen", async () => {
    routes[ME] = unauth;
    renderApp("/signin");
    expect(await screen.findByRole("heading", { name: "Welcome" })).toBeInTheDocument();
  });
});

describe("login", () => {
  it("password login emails an OTP, then the code creates the session", async () => {
    fakeEmailOtpLogin();
    renderApp("/login");
    const user = await submitCredentials();
    expect(await screen.findByRole("heading", { name: "Check your email" })).toBeInTheDocument();
    await submitEmailCode(user);
    expect(await screen.findByRole("heading", { name: "Overview" })).toBeInTheDocument();
    expect(calls.map((c) => c.key).filter((k) => k.includes("/auth/"))).toEqual([
      ME,
      "POST /v1/auth/login",
      "POST /v1/auth/verify-login",
      ME,
    ]);
  });

  it("password login goes straight to the dashboard for passkey holders", async () => {
    fakePasskeyHolderLogin();
    renderApp("/login");
    await submitCredentials();
    expect(await screen.findByRole("heading", { name: "Overview" })).toBeInTheDocument();
    expect(calls.map((c) => c.key).filter((k) => k.includes("/auth/"))).toEqual([
      ME,
      "POST /v1/auth/login",
      ME,
    ]);
  });

  it("rejects a wrong email code and accepts a resent one", async () => {
    let attempts = 0;
    let loggedIn = false;
    routes[ME] = () => (loggedIn ? { status: 200, json: me } : unauth());
    routes["POST /v1/auth/login"] = () => ({
      status: 201,
      json: { method: "EMAIL_OTP", email: "merchant@example.com" },
    });
    routes["POST /v1/auth/verify-login"] = (body) => {
      attempts += 1;
      if ((body as { code: string }).code !== "654321") {
        return { status: 401, json: { message: "Invalid or expired login verification code" } };
      }
      loggedIn = true;
      return { status: 200, json: { message: "Login successful", accessToken: "otp-token" } };
    };
    renderApp("/login");
    const user = await submitCredentials();
    await screen.findByRole("heading", { name: "Check your email" });
    await submitEmailCode(user, "000000");
    expect(await screen.findByRole("alert")).toHaveTextContent("wrong or has expired");
    await user.click(screen.getByRole("button", { name: "Send a new code" }));
    expect(await screen.findByRole("status")).toHaveTextContent("We sent a new code");
    await submitEmailCode(user, "654321");
    expect(await screen.findByRole("heading", { name: "Overview" })).toBeInTheDocument();
    expect(attempts).toBe(2);
  });

  describe("TOTP login", () => {
    it("uses the authenticator challenge instead of email OTP when the merchant has enabled 2FA", async () => {
      let loggedIn = false;
      routes[ME] = () => (loggedIn ? { status: 200, json: me } : unauth());
      routes["POST /v1/auth/login"] = () => ({
        status: 201,
        json: { method: "TOTP", challengeToken: "a".repeat(43) },
      });
      routes["POST /v1/auth/verify-totp-login"] = (body) => {
        expect(body).toEqual({ challengeToken: "a".repeat(43), code: "123456" });
        loggedIn = true;
        return { status: 200, json: { message: "Login successful", accessToken: "totp-token" } };
      };

      renderApp("/login");
      const user = await submitCredentials();
      expect(await screen.findByRole("heading", { name: "Verify your identity" })).toBeInTheDocument();
      await user.type(await screen.findByLabelText("Authenticator code"), "123456");
      await user.click(screen.getByRole("button", { name: "Verify and log in" }));

      expect(await screen.findByRole("heading", { name: "Overview" })).toBeInTheDocument();
      expect(calls.map((call) => call.key).filter((k) => k.includes("/auth/"))).toEqual([
        ME,
        "POST /v1/auth/login",
        "POST /v1/auth/verify-totp-login",
        ME,
      ]);
      expect(calls.some((call) => call.key === "POST /v1/auth/verify-login")).toBe(false);
    });

    it("allows using a single-use recovery code instead", async () => {
      routes[ME] = unauth;
      routes["POST /v1/auth/login"] = () => ({
        status: 201,
        json: { method: "TOTP", challengeToken: "a".repeat(43) },
      });
      renderApp("/login");
      const user = await submitCredentials();
      await screen.findByRole("heading", { name: "Verify your identity" });
      await user.click(screen.getByRole("button", { name: "Use a recovery code" }));
      expect(screen.getByLabelText("Recovery code")).toBeInTheDocument();
      expect(screen.getByPlaceholderText("ABCD-1234-EF56-7890")).toBeInTheDocument();
    });
  });

  it("stores the session token and sends it as a Bearer header", async () => {
    fakeEmailOtpLogin();
    renderApp("/login");
    const user = await submitCredentials();
    await submitEmailCode(user);
    await screen.findByRole("heading", { name: "Overview" });
    expect(localStorage.getItem("solaris.session_token")).toBe("otp-token");
    const lastMe = calls.filter((c) => c.key === ME).at(-1)!;
    expect(lastMe.init?.headers).toMatchObject({
      Authorization: "Bearer otp-token",
    });
  });

  it("shows a friendly message for wrong credentials (401)", async () => {
    routes[ME] = unauth;
    routes["POST /v1/auth/login"] = () => ({ status: 401, json: { message: "Invalid email or password" } });
    renderApp("/login");
    await submitCredentials("a@b.com", "wrong");
    expect(await screen.findByRole("alert")).toHaveTextContent("Incorrect email or password.");
  });

  it("sends an unverified merchant to the verify-email screen and emails a fresh link", async () => {
    routes[ME] = unauth;
    routes["POST /v1/auth/login"] = () => ({
      status: 401,
      json: { message: "Please verify your email before logging in" },
    });
    routes["POST /v1/auth/resend-verification"] = (body) => {
      expect(body).toEqual({ email: "merchant@example.com" });
      return { status: 200, json: { message: "If that account is awaiting verification, a new verification link has been sent" } };
    };
    renderApp("/login");
    await submitCredentials();
    expect(await screen.findByRole("heading", { name: "Check your email" })).toBeInTheDocument();
    expect(screen.getByText("merchant@example.com")).toBeInTheDocument();
    expect(screen.getByText(/secure link/)).toBeInTheDocument();
    expect(calls.map((c) => c.key)).toContain("POST /v1/auth/resend-verification");
  });

  it("still reaches the verify-email screen if the automatic resend fails", async () => {
    routes[ME] = unauth;
    routes["POST /v1/auth/login"] = () => ({
      status: 401,
      json: { message: "Please verify your email before logging in" },
    });
    routes["POST /v1/auth/resend-verification"] = () => "network-error";
    renderApp("/login");
    await submitCredentials();
    expect(await screen.findByRole("heading", { name: "Check your email" })).toBeInTheDocument();
  });

  it("reports a network failure during login without signing in", async () => {
    routes[ME] = unauth;
    routes["POST /v1/auth/login"] = () => "network-error";
    renderApp("/login");
    await submitCredentials();
    expect(await screen.findByRole("alert")).toHaveTextContent("Can't reach the server");
    expect(screen.getByRole("heading", { name: "Welcome" })).toBeInTheDocument();
  });
});

describe("passkey login", () => {
  it("verifies a discoverable credential and restores the merchant session", async () => {
    let loggedIn = false;
    routes[ME] = () => (loggedIn ? { status: 200, json: me } : unauth());
    routes["POST /v1/auth/passkeys/authentication/options"] = () => ({
      status: 200,
      json: {
        challenge: "authentication-challenge",
        rpId: "solaris.example",
        userVerification: "required",
      },
    });
    routes["POST /v1/auth/passkeys/authentication/verify"] = (body) => {
      expect(body).toEqual({
        response: expect.objectContaining({ id: "credential-id" }),
      });
      loggedIn = true;
      return {
        status: 200,
        json: { message: "Login successful", redirectTo: "/home", accessToken: "passkey-token" },
      };
    };

    renderApp("/login");
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Use a passkey" }));

    expect(
      await screen.findByRole("heading", { name: "Overview" }),
    ).toBeInTheDocument();
    expect(calls.map((call) => call.key).filter((k) => k.includes("/auth/"))).toEqual([
      ME,
      "POST /v1/auth/passkeys/authentication/options",
      "POST /v1/auth/passkeys/authentication/verify",
      ME,
    ]);
  });
});

describe("register", () => {
  async function fillAndSubmit() {
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText("Business name"), "Example Business");
    await user.type(screen.getByLabelText("Email"), "merchant@example.com");
    await user.type(screen.getByLabelText("Phone number"), "+265 99 123 4567");
    await user.type(screen.getByLabelText("Password"), "ExamplePassword123!");
    await user.click(screen.getByRole("button", { name: "Sign up" }));
  }

  it("sends the contract payload, then goes to verify-email with the address filled in", async () => {
    routes[ME] = unauth;
    routes["POST /v1/auth/register"] = (body) => {
      expect(body).toEqual({
        name: "Example Business",
        email: "merchant@example.com",
        password: "ExamplePassword123!",
        phone: "+265991234567",
      });
      return { status: 201, json: { message: "Verification email sent", email: "merchant@example.com" } };
    };
    renderApp("/register");
    await fillAndSubmit();
    expect(await screen.findByRole("heading", { name: "Check your email" })).toBeInTheDocument();
    expect(screen.getByText("merchant@example.com")).toBeInTheDocument();
    expect(screen.getByText(/We sent a secure link to finish setting up your account/)).toBeInTheDocument();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("explains a duplicate email or phone (409)", async () => {
    routes[ME] = unauth;
    routes["POST /v1/auth/register"] = () => ({ status: 409, json: { message: "Conflict" } });
    renderApp("/register");
    await fillAndSubmit();
    expect(await screen.findByRole("alert")).toHaveTextContent("already registered");
  });

  it("shows backend validation messages (400, array form)", async () => {
    routes[ME] = unauth;
    routes["POST /v1/auth/register"] = () => ({ status: 400, json: { message: ["phone must be a valid phone number"] } });
    renderApp("/register");
    await fillAndSubmit();
    expect(await screen.findByRole("alert")).toHaveTextContent("phone must be a valid phone number");
  });
});

describe("verify email", () => {
  const magicToken = "a".repeat(43);

  it("continues an unverified login through a clicked magic link and password sign-in", async () => {
    let emailVerified = false;
    let loggedIn = false;
    routes[ME] = () => (loggedIn ? { status: 200, json: me } : unauth());
    routes["POST /v1/auth/login"] = (body) => {
      expect(body).toEqual({
        email: "merchant@example.com",
        password: "secret123",
      });
      if (!emailVerified) {
        return {
          status: 401,
          json: { message: "Please verify your email before logging in" },
        };
      }
      loggedIn = true;
      return {
        status: 201,
        json: { method: "EMAIL_OTP", email: "merchant@example.com" },
      };
    };
    routes["POST /v1/auth/verify-login"] = (body) => {
      expect(body).toEqual({ email: "merchant@example.com", code: "123456" });
      loggedIn = true;
      return { status: 200, json: { message: "Login successful", accessToken: "otp-token" } };
    };
    routes["POST /v1/auth/resend-verification"] = (body) => {
      expect(body).toEqual({ email: "merchant@example.com" });
      return {
        status: 200,
        json: {
          message: "If that account is awaiting verification, a new verification link has been sent",
        },
      };
    };
    routes["POST /v1/auth/verify-email"] = (body) => {
      expect(body).toEqual({ token: magicToken });
      emailVerified = true;
      return {
        status: 201,
        json: {
          message: "Email verified successfully",
          email: "merchant@example.com",
          redirectTo: "/login",
        },
      };
    };
    const router = renderApp("/login");
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText("Email"), "merchant@example.com");
    await user.type(screen.getByLabelText("Password"), "secret123");
    await user.click(screen.getByRole("button", { name: "Log in" }));

    expect(await screen.findByRole("heading", { name: "Check your email" })).toBeInTheDocument();
    await router.navigate({ to: "/verify-email", search: { token: magicToken } });
    expect(await screen.findByRole("button", { name: "Verify email" })).toBeInTheDocument();
    expect(calls.filter((call) => call.key === "POST /v1/auth/verify-email")).toHaveLength(0);
    await user.click(screen.getByRole("button", { name: "Verify email" }));

    expect(await screen.findByRole("heading", { name: "Welcome" })).toBeInTheDocument();
    expect(screen.getByLabelText("Email")).toHaveValue("merchant@example.com");
    expect(screen.getByRole("status")).toHaveTextContent(
      "Log in to continue",
    );

    await user.type(screen.getByLabelText("Password"), "secret123");
    await user.click(screen.getByRole("button", { name: "Log in" }));
    await submitEmailCode(user);

    expect(
      await screen.findByRole("heading", { name: "Overview" }),
    ).toBeInTheDocument();
    expect(
      calls.filter((call) => call.key === "POST /v1/auth/login"),
    ).toHaveLength(2);
  });

  it("verifies a registration link, starts the session and lands on the dashboard", async () => {
    let loggedIn = false;
    routes[ME] = () => (loggedIn ? { status: 200, json: me } : unauth());
    routes["POST /v1/auth/verify-email"] = (body) => {
      expect(body).toEqual({ token: magicToken });
      loggedIn = true; // the real server sets the cookie and returns the JWT
      return {
        status: 201,
        json: {
          message: "Email verified successfully",
          email: "merchant@example.com",
          redirectTo: "/home",
          accessToken: "registration-token",
        },
      };
    };
    renderApp("/verify-email?token=" + magicToken);
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Verify email" }));
    expect(await screen.findByRole("heading", { name: "Overview" })).toBeInTheDocument();
    expect(calls.map((c) => c.key).filter((k) => k.includes("/auth/"))).toEqual([
      ME,
      "POST /v1/auth/verify-email",
      ME,
    ]);
    expect(calls[1]!.init?.credentials).toBe("include");
    expect(JSON.parse(String(calls[1]!.init?.body))).toEqual({ token: magicToken });
    const lastMe = calls.filter((c) => c.key === ME).at(-1)!;
    expect(lastMe.init?.headers).toMatchObject({
      Authorization: "Bearer registration-token",
    });
  });

  it("returns to login with a success note if the registration session can't be confirmed", async () => {
    routes[ME] = unauth; // verification worked but /auth/me still answers 401
    routes["POST /v1/auth/verify-email"] = () => ({
      status: 201,
      json: {
        message: "Email verified successfully",
        email: "merchant@example.com",
        redirectTo: "/home",
      },
    });
    renderApp("/verify-email?token=" + magicToken);
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Verify email" }));
    expect(await screen.findByRole("heading", { name: "Welcome" })).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Email verified");
  });

  it("register -> emailed magic link -> dashboard, end to end", async () => {
    let loggedIn = false;
    routes[ME] = () => (loggedIn ? { status: 200, json: me } : unauth());
    routes["POST /v1/auth/register"] = () => ({
      status: 201,
      json: { message: "Verification email sent", email: "merchant@example.com" },
    });
    routes["POST /v1/auth/verify-email"] = (body) => {
      expect(body).toEqual({ token: magicToken });
      loggedIn = true;
      return {
        status: 201,
        json: {
          message: "Email verified successfully",
          email: "merchant@example.com",
          redirectTo: "/home",
          accessToken: "e2e-token",
        },
      };
    };
    const router = renderApp("/register");
    const user = userEvent.setup();
    await user.type(await screen.findByLabelText("Business name"), "Example Business");
    await user.type(screen.getByLabelText("Email"), "merchant@example.com");
    await user.type(screen.getByLabelText("Phone number"), "+265 99 123 4567");
    await user.type(screen.getByLabelText("Password"), "ExamplePassword123!");
    await user.click(screen.getByRole("button", { name: "Sign up" }));
    expect(await screen.findByRole("heading", { name: "Check your email" })).toBeInTheDocument();
    await router.navigate({ to: "/verify-email", search: { token: magicToken } });
    await user.click(screen.getByRole("button", { name: "Verify email" }));
    expect(await screen.findByRole("heading", { name: "Overview" })).toBeInTheDocument();
  });

  it("explains an invalid or expired link (401)", async () => {
    routes[ME] = unauth;
    routes["POST /v1/auth/verify-email"] = () => ({
      status: 401,
      json: { message: "Invalid or expired verification link" },
    });
    renderApp("/verify-email?token=" + magicToken);
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Verify email" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("invalid, expired, or already used");
  });

  it("requests a new verification link and locks the resend button", async () => {
    routes[ME] = unauth;
    routes["POST /v1/auth/resend-verification"] = (body) => {
      expect(body).toEqual({ email: "merchant@example.com" });
      return { status: 200, json: { message: "If that account is awaiting verification, a new verification link has been sent" } };
    };
    renderApp("/verify-email?email=merchant%40example.com");
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Send a new verification link" }));
    expect(await screen.findByRole("status")).toHaveTextContent("a new link has been sent");
    expect(screen.getByRole("button", { name: "Send a new verification link" })).toBeDisabled();
  });

  it("does not render a verification code field", async () => {
    routes[ME] = unauth;
    renderApp("/verify-email");
    expect(await screen.findByRole("heading", { name: "Check your email" })).toBeInTheDocument();
    expect(screen.queryByLabelText("Verification code")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Send a new verification link" })).not.toBeInTheDocument();
  });
});

describe("forgot and reset password", () => {
  it("requests a reset link from the login page and sets a new password via resetToken", async () => {
    routes[ME] = unauth;
    routes["POST /v1/auth/forgot-password"] = (body) => {
      expect(body).toEqual({ email: "merchant@example.com" });
      return {
        status: 200,
        json: {
          message:
            "If an account exists with this email address, you will receive instructions to reset your password.",
        },
      };
    };
    routes["POST /v1/auth/reset-password"] = (body) => {
      expect(body).toEqual({ token: "reset-token-123", newPassword: "NewPassword123!" });
      return {
        status: 200,
        json: {
          message: "Password reset successfully. You can now log in with your new password.",
        },
      };
    };

    const user = userEvent.setup();
    const router = renderApp("/login");
    await user.click(await screen.findByRole("button", { name: "Forgot password?" }));
    expect(await screen.findByRole("heading", { name: "Reset your password" })).toBeInTheDocument();

    await user.type(screen.getByLabelText("Email"), "merchant@example.com");
    await user.click(screen.getByRole("button", { name: "Send reset link" }));
    expect(await screen.findByRole("status")).toHaveTextContent("you will receive instructions");

    await router.navigate({ to: "/login", search: { resetToken: "reset-token-123" } });
    expect(await screen.findByRole("heading", { name: "Set a new password" })).toBeInTheDocument();

    await user.type(screen.getByLabelText("New password"), "NewPassword123!");
    await user.type(screen.getByLabelText("Confirm new password"), "NewPassword123!");
    await user.click(screen.getByRole("button", { name: "Reset password" }));

    expect(await screen.findByRole("heading", { name: "Welcome" })).toBeInTheDocument();
    expect(await screen.findByRole("status")).toHaveTextContent("Your password has been reset.");
  });
});
