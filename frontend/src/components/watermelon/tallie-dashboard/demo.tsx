import type { ReactNode } from "react";
import DashboardLayout from "./dashboard-layout";
import { AccountPage } from "./components/tallie/account-page";
import { DashboardPage } from "./components/tallie/dashboard-page";
import { IntegrationsPage } from "./components/tallie/integrations-page";
import {
  DashboardNavigationProvider,
  useDashboardNavigation,
} from "./components/tallie/navigation";
import { ThemeProvider } from "./components/tallie/theme-provider";

const blankRoutes = new Set([
  "/activity",
  "/exception",
  "/transactions",
  "/controls",
  "/audit-runs",
  "/reports",
  "/team",
  "/settings",
]);

function DashboardRoute() {
  const { pathname } = useDashboardNavigation();

  const content: ReactNode =
    pathname === "/account" ? (
      <AccountPage />
    ) : pathname === "/integrations" ? (
      <IntegrationsPage />
    ) : blankRoutes.has(pathname) ? null : (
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
