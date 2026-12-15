import type { ReactNode } from "react";
import "./FullScreenMessage.css";

/** Centered status screen used while checking the session or when the server is unreachable. */
export function FullScreenMessage({
  title,
  children,
  loading = false,
  illustration,
}: {
  title: string;
  children?: ReactNode;
  loading?: boolean;
  illustration?: ReactNode;
}) {
  return (
    <main className="flex min-h-screen items-center justify-center px-5">
      <div className="max-w-sm text-center">
        {!loading && illustration}
        {loading ? (
          <div className="full-screen-message__loading" role="status" aria-live="polite">
            <div className="loadingspinner" aria-hidden="true">
              <span className="loadingspinner__square" />
              <span className="loadingspinner__square" />
              <span className="loadingspinner__square" />
              <span className="loadingspinner__square" />
              <span className="loadingspinner__square" />
            </div>
            <p className="full-screen-message__loading-label">{title}</p>
          </div>
        ) : (
          <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
        )}
        {children ? <div className="mt-2 text-sm text-muted-foreground">{children}</div> : null}
      </div>
    </main>
  );
}
