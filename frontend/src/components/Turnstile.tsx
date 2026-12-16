import { useEffect, useRef, useState } from "react";

interface TurnstileApi {
  render: (container: HTMLElement, options: Record<string, unknown>) => string;
  remove: (id: string) => void;
}

declare global {
  interface Window { turnstile?: TurnstileApi }
}

let currentToken = "";
export function takeTurnstileToken(): string {
  const token = currentToken;
  currentToken = "";
  return token;
}

/** A fresh widget is mounted after each submission because tokens are single-use. */
export function Turnstile({ onReady }: { onReady: (ready: boolean) => void }) {
  const container = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);
  const callback = useRef(onReady);
  callback.current = onReady;

  useEffect(() => {
    currentToken = "";
    const key = import.meta.env.VITE_TURNSTILE_SITE_KEY;
    let widget: string | undefined;
    let disposed = false;
    if (!key) {
      callback.current(false);
      return;
    }
    const mount = () => {
      if (disposed || widget || !container.current || !window.turnstile) return;
      widget = window.turnstile.render(container.current, {
        sitekey: key,
        callback: (token: string) => { currentToken = token; setFailed(false); callback.current(true); },
        'expired-callback': () => { currentToken = ""; callback.current(false); },
        'error-callback': () => { currentToken = ""; setFailed(true); callback.current(false); },
      });
    };
    let script = document.querySelector<HTMLScriptElement>('script[data-solaris-turnstile]');
    if (!script) {
      script = document.createElement('script');
      script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
      script.async = true;
      script.dataset.solarisTurnstile = 'true';
      document.head.appendChild(script);
    }
    const onError = () => { if (!disposed) setFailed(true); };
    script.addEventListener('load', mount);
    script.addEventListener('error', onError);
    mount();
    return () => {
      disposed = true;
      script.removeEventListener('load', mount);
      script.removeEventListener('error', onError);
      if (widget) window.turnstile?.remove(widget);
      currentToken = "";
      callback.current(false);
    };
  }, []);

  if (!import.meta.env.VITE_TURNSTILE_SITE_KEY) {
    return <p role="alert">Security check is unavailable. Please contact support.</p>;
  }
  return <><div ref={container} aria-label="Security check" />{failed && <p role="alert">Security check failed to load. Please refresh and try again.</p>}</>;
}
