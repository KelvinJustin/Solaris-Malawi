import { Navigate, createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/signin")({
  component: () => <Navigate to="/login" replace />,
});
