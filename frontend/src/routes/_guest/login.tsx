import { createFileRoute } from "@tanstack/react-router";
import Auth9 from "@/components/ui/auth-09";

export const Route = createFileRoute("/_guest/login")({
  validateSearch: (
    search: Record<string, unknown>,
  ): { verified?: true; email?: string } => ({
    ...(search.verified === true || search.verified === "true"
      ? { verified: true as const }
      : {}),
    ...(typeof search.email === "string" && search.email.trim()
      ? { email: search.email.trim() }
      : {}),
  }),
  head: () => ({ meta: [{ title: "Log in | Solaris" }] }),
  component: Login,
});

function Login() {
  const { verified, email } = Route.useSearch();
  return <Auth9 verified={verified} email={email} />;
}
