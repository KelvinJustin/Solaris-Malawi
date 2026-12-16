import type { InputHTMLAttributes, ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import logo from "@/assets/logo.png";
import visual from "@/assets/platform-analytics.jpg";
import { Building2, KeyRound, LockKeyhole, Mail, Phone, type LucideIcon } from "lucide-react";
import "./AuthLayout.css";

export function AuthLayout({ title, subtitle, children }: { title: string; subtitle: string; children: ReactNode }) {
  return (
    <main className="auth-layout">
      <div className="auth-layout__body">
        <div className="auth-layout__visual" aria-hidden="true">
          <img src={visual} alt="" />
          <div className="auth-layout__visual-shade" />
          <p className="auth-layout__visual-caption">
            Payments infrastructure for African merchants.
          </p>
        </div>
        <div className="auth-layout__main">
          <img src={logo} alt="Solaris" className="auth-layout__logo" />
          <div className="auth-layout__shell">
            <div className="auth-layout__card">
              <header className="auth-layout__header">
                <p className="auth-layout__eyebrow">Merchant account</p>
                <h1 className="auth-layout__title">{title}</h1>
                <p className="auth-layout__subtitle">{subtitle}</p>
              </header>
              <div className="mt-6">{children}</div>
            </div>
          </div>
        </div>
      </div>
      <footer className="auth-layout__footer">
        <span>© {new Date().getFullYear()} Solaris. All rights reserved.</span>
        <Link to="/" className="auth-layout__footer-link">
          Back to website
        </Link>
      </footer>
    </main>
  );
}

type FieldIcon = "business" | "email" | "key" | "password" | "phone";

const fieldIcons: Record<FieldIcon, LucideIcon> = {
  business: Building2,
  email: Mail,
  key: KeyRound,
  password: LockKeyhole,
  phone: Phone,
};

export function Field({
  label,
  icon,
  mode,
  ...props
}: { label: string; icon?: FieldIcon; mode?: "otp" } & InputHTMLAttributes<HTMLInputElement>) {
  const Icon = icon && mode !== "otp" ? fieldIcons[icon] : null;
  const controlClassName = [
    "auth-layout__field-control",
    Icon ? "auth-layout__field-control--icon" : "",
    mode === "otp" ? "auth-layout__field-control--otp" : "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <label className="auth-layout__field">
      <span className="auth-layout__field-label">{label}</span>
      <span className={controlClassName}>
        {Icon ? <Icon className="auth-layout__field-icon" aria-hidden="true" size={18} strokeWidth={1.8} /> : null}
        <input className="field" {...props} />
      </span>
    </label>
  );
}

/** Inline message under a form: role=alert for errors, role=status for success notes. */
export function FormMessage({ kind, children }: { kind: "error" | "success"; children: ReactNode }) {
  const styles =
    kind === "error"
      ? "bg-destructive/10 text-destructive"
      : "bg-muted text-foreground";
  return (
    <p role={kind === "error" ? "alert" : "status"} className={`rounded-[4px] px-4 py-3 text-sm font-medium ${styles}`}>
      {children}
    </p>
  );
}
