import { Navigate, createFileRoute } from "@tanstack/react-router";
import TallieDashboardDemo from "@/components/watermelon/tallie-dashboard/demo";
import { useAuth } from "@/lib/auth";

export const Route = createFileRoute("/dashboard")({
  head: () => ({ meta: [{ title: "Dashboard — Solaris Malawi" }] }),
  component: Dashboard,
});

function Dashboard() {
  const { status } = useAuth();
  if (status !== "authenticated") return <Navigate to="/login" replace />;
  return <TallieDashboardDemo />;
}
