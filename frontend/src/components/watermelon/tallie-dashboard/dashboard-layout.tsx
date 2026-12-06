import type { CSSProperties, ReactNode } from "react";
import { DashboardSidebar } from "./components/tallie/sidebar";
import { DashboardTopbar } from "./components/tallie/topbar";
import { SidebarProvider } from "@/components/ui/sidebar";
import { Toaster } from "@/components/ui/sonner";
import { useTheme } from "./components/tallie/theme-provider";
import "./dashboard.css";

type DashboardLayoutProps = {
  children: ReactNode;
};

export default function DashboardLayout({ children }: DashboardLayoutProps) {
  const { resolvedTheme } = useTheme();

  return (
    <SidebarProvider
      defaultOpen
      className="tallie-dashboard h-svh overflow-hidden no-scrollbar"
      style={
        {
          "--sidebar-width": "18.125rem",
          "--sidebar-width-icon": "4.25rem",
        } as CSSProperties
      }
    >
      <a
        href="#tallie-main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-xl focus:bg-primary focus:px-4 focus:py-2 focus:text-primary-foreground"
      >
        Skip to content
      </a>
      <DashboardSidebar />

      <main className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <DashboardTopbar />
        <Toaster theme={resolvedTheme} position="bottom-right" richColors />
        <div
          id="tallie-main"
          tabIndex={-1}
          className="tallie-dashboard-content flex-1 overflow-y-auto outline-none"
        >
          {children}
        </div>
      </main>
    </SidebarProvider>
  );
}
