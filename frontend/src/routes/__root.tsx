import {
  HeadContent,
  Outlet,
  createRootRoute,
  useNavigate,
  useRouterState,
} from "@tanstack/react-router";
import { AuthProvider, useAuth } from "@/lib/auth";
import { FullScreenMessage } from "@/components/FullScreenMessage";
import { ServerOfflineIllustration } from "@/components/ServerOfflineIllustration";
import { NotFoundPage } from "@/components/ui/error-4";

export const Route = createRootRoute({
  component: Root,
  notFoundComponent: NotFound,
});

function Root() {
  return (
    <AuthProvider>
      <HeadContent />
      <SessionGate />
    </AuthProvider>
  );
}

// Authenticated routes wait for GET /auth/me; the public landing and checkout do not.
function SessionGate() {
  const { status, retry } = useAuth();
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const isPublicPage = pathname === "/" || pathname.startsWith("/checkout/");

  if (status === "loading" && !isPublicPage) {
    return <FullScreenMessage title="Loading…" loading />;
  }

  // A network/server failure is not proof the session expired, so don't show the login form as if it were.
  if (status === "error" && !isPublicPage) {
    return (
      <FullScreenMessage title="Can't reach our systems" illustration={<ServerOfflineIllustration />}>
        <p>Please try again in a moment.</p>
        <button type="button" onClick={retry} className="btn-secondary mt-6">
          Try again
        </button>
      </FullScreenMessage>
    );
  }

  return <Outlet />;
}

function NotFound() {
  const navigate = useNavigate();

  return (
    <NotFoundPage
      heading="Page not found"
      description="We couldn't find the page you're looking for. Head back to Solaris and continue from there."
      primaryActionLabel="Go to Solaris home"
      secondaryActionLabel="Go back"
      onPrimaryAction={() => {
        void navigate({ to: "/" });
      }}
      onSecondaryAction={() => window.history.back()}
    />
  );
}
