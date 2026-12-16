import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import {
  startAuthentication,
  startRegistration,
  type PublicKeyCredentialCreationOptionsJSON,
  type PublicKeyCredentialRequestOptionsJSON,
} from "@simplewebauthn/browser";
import { api, ApiError, setSessionToken } from "./api";
import { takeTurnstileToken } from "@/components/Turnstile";

export type Merchant = { userId: string; name: string; email: string };

export type RegisterInput = { name: string; email: string; password: string; phone: string };

export type MerchantPasskey = {
  id: string;
  name: string;
  deviceType: "singleDevice" | "multiDevice";
  backedUp: boolean;
  lastUsedAt: string | null;
  createdAt: string;
};

export type LoginChallenge =
  | { method: "SESSION"; accessToken: string; redirectTo?: string }
  | { method: "EMAIL_OTP"; email: string; message?: string }
  | { method: "TOTP"; challengeToken: string };

export type TotpStatus = {
  enabled: boolean;
  setupPending: boolean;
  confirmedAt: string | null;
  recoveryCodesRemaining: number;
};

export type TotpSetup = {
  qrCodeDataUrl: string;
  manualSetupKey: string;
  expiresAt: string;
};

export type LoginAlertPreference = {
  enabled: boolean;
};

type Status =
  | "loading" // checking the session with GET /auth/me
  | "authenticated"
  | "unauthenticated" // server said 401
  | "error"; // network/server failure: we do NOT know whether the session is valid

type AuthContextValue = {
  status: Status;
  merchant: Merchant | null;
  /** Checks credentials. Returns the second factor the account must complete (email OTP or TOTP), or a ready session. */
  login: (email: string, password: string) => Promise<LoginChallenge>;
  /** Completes the emailed-code sign-in for accounts without TOTP or a passkey. */
  verifyLogin: (email: string, code: string) => Promise<void>;
  /** Completes TOTP or recovery-code sign-in. */
  verifyTotpLogin: (challengeToken: string, code: string) => Promise<void>;
  /** Passwordless sign-in with a discoverable WebAuthn credential. */
  loginWithPasskey: () => Promise<void>;
  listPasskeys: () => Promise<MerchantPasskey[]>;
  registerPasskey: (password: string, name: string) => Promise<void>;
  removePasskey: (id: string, password: string) => Promise<void>;
  getTotpStatus: () => Promise<TotpStatus>;
  changePassword: (currentPassword: string, newPassword: string) => Promise<void>;
  getLoginAlertPreference: () => Promise<LoginAlertPreference>;
  setLoginAlertPreference: (enabled: boolean) => Promise<LoginAlertPreference>;
  beginTotpSetup: (password: string) => Promise<TotpSetup>;
  confirmTotpSetup: (code: string) => Promise<string[]>;
  disableTotp: (password: string, code: string) => Promise<void>;
  regenerateRecoveryCodes: (password: string, code: string) => Promise<string[]>;
  register: (input: RegisterInput) => Promise<void>;
  /** Consumes an email-verification link. Registration may start a session. */
  verifyEmail: (token: string) => Promise<{ signedIn: boolean; email: string }>;
  /** Emails a fresh verification link (the response is generic to avoid account enumeration). */
  resendVerification: (email: string) => Promise<void>;
  /** Requests a password reset email link (generic response to avoid account enumeration). */
  forgotPassword: (email: string) => Promise<void>;
  /** Completes a password reset using the single-use email token. */
  resetPassword: (token: string, newPassword: string) => Promise<void>;
  logout: () => Promise<void>;
  /**
   * Call when ANY authenticated request answers 401 (token expired or revoked mid-session).
   * Drops the local identity so the app returns to the login page.
   */
  expireSession: () => void;
  retry: () => void;
};

const AuthContext = createContext<AuthContextValue | null>(null);

/**
 * POST /auth/login answers 401 both for a bad password and for "email not verified yet",
 * and only the message differs. The UI needs to tell them apart to send the merchant to the
 * verification screen instead of saying "wrong password".
 */
export function isEmailNotVerified(err: unknown): boolean {
  return err instanceof ApiError && err.status === 401 && /verify your email/i.test(err.message);
}

export class LoginSessionError extends Error {
  constructor(cause: unknown) {
    super("Login succeeded, but your session could not be established.", { cause });
    this.name = "LoginSessionError";
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<Status>("loading");
  const [merchant, setMerchant] = useState<Merchant | null>(null);

  // Restore the session. 401 = logged out; anything else = unknown (don't assume expired).
  const restore = useCallback(async () => {
    setStatus("loading");
    try {
      setMerchant(await api<Merchant>("/auth/me"));
      setStatus("authenticated");
    } catch (err) {
      setMerchant(null);
      setStatus(err instanceof ApiError && err.status === 401 ? "unauthenticated" : "error");
    }
  }, []);

  useEffect(() => {
    void restore();
  }, [restore]);

  const login = useCallback(async (email: string, password: string) => {
    const challenge = await api<LoginChallenge>("/auth/login", {
      method: "POST",
      body: { email, password, turnstileToken: takeTurnstileToken() },
    });

    if (challenge.method === "SESSION") {
      // The server set the HTTP-only cookie AND returned the JWT; keep the
      // token so requests authenticate even where third-party cookies are
      // blocked, then load the identity it represents.
      setSessionToken(challenge.accessToken);
      try {
        setMerchant(await api<Merchant>("/auth/me"));
      } catch (error) {
        throw new LoginSessionError(error);
      }
      setStatus("authenticated");
    }

    return challenge;
  }, []);

  const verifyLogin = useCallback(async (email: string, code: string) => {
    const result = await api<{ accessToken: string }>("/auth/verify-login", {
      method: "POST",
      body: { email, code },
    });
    setSessionToken(result.accessToken);
    try {
      setMerchant(await api<Merchant>("/auth/me"));
    } catch (error) {
      throw new LoginSessionError(error);
    }
    setStatus("authenticated");
  }, []);

  const verifyTotpLogin = useCallback(
    async (challengeToken: string, code: string) => {
      const result = await api<{ accessToken: string }>("/auth/verify-totp-login", {
        method: "POST",
        body: { challengeToken, code },
      });
      setSessionToken(result.accessToken);
      setMerchant(await api<Merchant>("/auth/me"));
      setStatus("authenticated");
    },
    [],
  );

  const loginWithPasskey = useCallback(async () => {
    const options = await api<PublicKeyCredentialRequestOptionsJSON>(
      "/auth/passkeys/authentication/options",
      { method: "POST" },
    );
    const response = await startAuthentication({ optionsJSON: options });
    const result = await api<{ accessToken: string }>(
      "/auth/passkeys/authentication/verify",
      {
        method: "POST",
        body: { response },
      },
    );
    setSessionToken(result.accessToken);
    setMerchant(await api<Merchant>("/auth/me"));
    setStatus("authenticated");
  }, []);

  const registerPasskey = useCallback(
    async (password: string, name: string) => {
      const options = await api<PublicKeyCredentialCreationOptionsJSON>(
        "/auth/passkeys/registration/options",
        { method: "POST", body: { password } },
      );
      const response = await startRegistration({ optionsJSON: options });
      await api("/auth/passkeys/registration/verify", {
        method: "POST",
        body: { response, name },
      });
    },
    [],
  );

  const removePasskey = useCallback(
    async (id: string, password: string) => {
      await api(`/auth/passkeys/${encodeURIComponent(id)}`, {
        method: "DELETE",
        body: { password },
      });
    },
    [],
  );

  const register = useCallback(async (input: RegisterInput) => {
    // Registration does not create a session; the caller sends the merchant to verify their email.
    await api("/auth/register", { method: "POST", body: { ...input, turnstileToken: takeTurnstileToken() } });
  }, []);

  const verifyEmail = useCallback(async (token: string) => {
    const result = await api<{ email: string; redirectTo: string; accessToken?: string }>(
      "/auth/verify-email",
      {
        method: "POST",
        body: { token },
      },
    );
    if (result.redirectTo === "/login") {
      return { signedIn: false, email: result.email };
    }

    // Registration verification starts a session; keep the bearer token (when
    // the server returned one) and ask who we are.
    if (result.accessToken) setSessionToken(result.accessToken);
    try {
      setMerchant(await api<Merchant>("/auth/me"));
      setStatus("authenticated");
      return { signedIn: true, email: result.email };
    } catch (err) {
      if (!(err instanceof ApiError) || err.status !== 401) {
        throw err;
      }

      // The email is verified and the link is spent; fall back to password login.
      setMerchant(null);
      setStatus("unauthenticated");
      return { signedIn: false, email: result.email };
    }
  }, []);

  const resendVerification = useCallback(async (email: string) => {
    await api("/auth/resend-verification", { method: "POST", body: { email } });
  }, []);

  const forgotPassword = useCallback(async (email: string) => {
    await api("/auth/forgot-password", {
      method: "POST",
      body: { email, turnstileToken: takeTurnstileToken() },
    });
  }, []);

  const resetPassword = useCallback(
    async (token: string, newPassword: string) => {
      await api("/auth/reset-password", {
        method: "POST",
        body: { token, newPassword },
      });
    },
    [],
  );

  const logout = useCallback(async () => {
    // Only reset local state once the server confirms: the backend is what revokes the token and
    // clears the cookie, so a failed request means the session may still be valid. Errors propagate.
    await api("/auth/logout", { method: "POST" });
    setSessionToken(null);
    setMerchant(null);
    setStatus("unauthenticated");
  }, []);

  const expireSession = useCallback(() => {
    setSessionToken(null);
    setMerchant(null);
    setStatus("unauthenticated");
  }, []);

  const listPasskeys = useCallback(async () => {
    try {
      return await api<MerchantPasskey[]>("/auth/passkeys");
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        expireSession();
      }
      throw err;
    }
  }, [expireSession]);

  const getTotpStatus = useCallback(async () => {
    try {
      return await api<TotpStatus>("/auth/2fa/totp/status");
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        expireSession();
      }
      throw err;
    }
  }, [expireSession]);

  const changePassword = useCallback(
    async (currentPassword: string, newPassword: string) => {
      await api("/auth/password/change", {
        method: "POST",
        body: { currentPassword, newPassword },
      });
    },
    [],
  );

  const getLoginAlertPreference = useCallback(async () => {
    try {
      return await api<LoginAlertPreference>("/auth/notifications/login-alerts");
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        expireSession();
      }
      throw err;
    }
  }, [expireSession]);

  const setLoginAlertPreference = useCallback(
    async (enabled: boolean) => {
      try {
        return await api<LoginAlertPreference>(
          "/auth/notifications/login-alerts",
          { method: "PUT", body: { enabled } },
        );
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) {
          expireSession();
        }
        throw err;
      }
    },
    [expireSession],
  );

  const beginTotpSetup = useCallback(
    (password: string) =>
      api<TotpSetup>("/auth/2fa/totp/setup", {
        method: "POST",
        body: { password },
      }),
    [],
  );

  const confirmTotpSetup = useCallback(async (code: string) => {
    const result = await api<{ recoveryCodes: string[] }>(
      "/auth/2fa/totp/verify-setup",
      { method: "POST", body: { code } },
    );
    return result.recoveryCodes;
  }, []);

  const disableTotp = useCallback(
    async (password: string, code: string) => {
      await api("/auth/2fa/totp/disable", {
        method: "POST",
        body: { password, code },
      });
    },
    [],
  );

  const regenerateRecoveryCodes = useCallback(
    async (password: string, code: string) => {
      const result = await api<{ recoveryCodes: string[] }>(
        "/auth/2fa/recovery-codes/regenerate",
        { method: "POST", body: { password, code } },
      );
      return result.recoveryCodes;
    },
    [],
  );

  const value = useMemo(
    () => ({
      status,
      merchant,
      login,
      verifyLogin,
      verifyTotpLogin,
      loginWithPasskey,
      listPasskeys,
      registerPasskey,
      removePasskey,
      getTotpStatus,
      changePassword,
      getLoginAlertPreference,
      setLoginAlertPreference,
      beginTotpSetup,
      confirmTotpSetup,
      disableTotp,
      regenerateRecoveryCodes,
      register,
      verifyEmail,
      resendVerification,
      forgotPassword,
      resetPassword,
      logout,
      expireSession,
      retry: () => void restore(),
    }),
    [
      status,
      merchant,
      login,
      verifyLogin,
      verifyTotpLogin,
      loginWithPasskey,
      listPasskeys,
      registerPasskey,
      removePasskey,
      getTotpStatus,
      changePassword,
      getLoginAlertPreference,
      setLoginAlertPreference,
      beginTotpSetup,
      confirmTotpSetup,
      disableTotp,
      regenerateRecoveryCodes,
      register,
      verifyEmail,
      resendVerification,
      forgotPassword,
      resetPassword,
      logout,
      expireSession,
      restore,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside <AuthProvider>");
  return ctx;
}
