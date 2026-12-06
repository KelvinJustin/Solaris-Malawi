import type { ReactNode } from "react";
import DashboardLayout from "./dashboard-layout";
import { AccountPage } from "./components/tallie/account-page";
import { DashboardPage } from "./components/tallie/dashboard-page";
import { IntegrationsPage } from "./components/tallie/integrations-page";
import { PaymentLinksPage } from "./components/tallie/payment-links-page";
import { PaymentMethodsPage } from "./components/tallie/payment-methods-page";
import { NotificationsPage } from "./components/tallie/notifications-page";
import { SettingsPage } from "./components/tallie/settings-page";
import { TransactionsPage } from "./components/tallie/transactions-page";
import { VerificationPage } from "./components/tallie/verification-page";
import {
  DashboardNavigationProvider,
  useDashboardNavigation,
} from "./components/tallie/navigation";
import { ThemeProvider } from "./components/tallie/theme-provider";

function DashboardRoute() {
  const { pathname } = useDashboardNavigation();

  const content: ReactNode =
    pathname === "/account" ? (
      <AccountPage />
    ) : pathname === "/settings" ? (
      <SettingsPage />
    ) : pathname === "/integrations" ? (
      <IntegrationsPage />
    ) : pathname === "/payment-links" ? (
      <PaymentLinksPage />
    ) : pathname === "/payment-methods" ? (
      <PaymentMethodsPage />
    ) : pathname === "/verification" ? (
      <VerificationPage />
    ) : pathname === "/notifications" ? (
      <NotificationsPage />
    ) : pathname === "/transactions" ||
      pathname.startsWith("/transactions/") ? (
      <TransactionsPage />
    ) : (
      <DashboardPage />
    );

  return <DashboardLayout>{content}</DashboardLayout>;
}

export default function TallieDashboardDemo() {
  return (
    <ThemeProvider>
      <DashboardNavigationProvider>
        <DashboardRoute />
      </DashboardNavigationProvider>
    </ThemeProvider>
  );
}
