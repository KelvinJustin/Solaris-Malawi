import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type AnchorHTMLAttributes,
  type MouseEvent,
  type ReactNode,
} from "react";

type DashboardNavigation = {
  pathname: string;
  navigate: (pathname: string) => void;
  searchQuery: string;
  setSearchQuery: (query: string) => void;
};

const DashboardNavigationContext = createContext<DashboardNavigation | null>(
  null,
);

function getPathFromHash(): string {
  if (typeof window === "undefined") return "/";
  const hash = window.location.hash;
  return hash.startsWith("#/") ? hash.slice(1) : "/";
}

export function DashboardNavigationProvider({
  children,
}: {
  children: ReactNode;
}) {
  const [pathname, setPathname] = useState<string>(getPathFromHash);
  const [searchQuery, setSearchQuery] = useState("");

  // Keep the current dashboard page in the URL hash so refreshing (or using
  // back/forward) returns to the same page instead of always resetting to
  // the overview. The hash never changes the /dashboard route itself.
  const navigate = useCallback((path: string) => {
    const normalized = path.startsWith("/") ? path : `/${path}`;
    const nextHash = `#${normalized}`;
    if (window.location.hash !== nextHash) {
      window.location.hash = nextHash;
    } else {
      setPathname(normalized);
    }
  }, []);

  useEffect(() => {
    const onHashChange = () => setPathname(getPathFromHash());
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, []);

  const value = useMemo(
    () => ({
      pathname,
      navigate,
      searchQuery,
      setSearchQuery,
    }),
    [pathname, navigate, searchQuery],
  );

  return (
    <DashboardNavigationContext.Provider value={value}>
      {children}
    </DashboardNavigationContext.Provider>
  );
}

export function useDashboardNavigation() {
  const context = useContext(DashboardNavigationContext);

  if (!context) {
    throw new Error(
      "useDashboardNavigation must be used within DashboardNavigationProvider",
    );
  }

  return context;
}

export function DashboardLink({
  href,
  onClick,
  ...props
}: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) {
  const { navigate } = useDashboardNavigation();

  function handleClick(event: MouseEvent<HTMLAnchorElement>) {
    onClick?.(event);

    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    ) {
      return;
    }

    event.preventDefault();
    navigate(href);
  }

  const hashHref = href.startsWith("/") ? `#${href}` : href;

  return <a href={hashHref} onClick={handleClick} {...props} />;
}
