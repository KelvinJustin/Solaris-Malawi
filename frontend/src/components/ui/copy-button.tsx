/* From Uiverse.io by Galahhad - https://uiverse.io/Galahhad/kind-cheetah-52
 * MIT License, Copyright (c) Galahhad (Galahad)
 */
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import "./copy-button.css";

type CopyButtonProps = {
  value: string;
  label: string;
  className?: string;
};

export function CopyButton({ value, label, className }: CopyButtonProps) {
  const [copied, setCopied] = useState(false);
  const [copySequence, setCopySequence] = useState(0);
  const resetTimer = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (resetTimer.current !== null) {
        window.clearTimeout(resetTimer.current);
      }
    },
    [],
  );

  async function copyToClipboard() {
    if (!navigator.clipboard) {
      toast.error("Couldn't copy to clipboard", {
        description: `Clipboard access is unavailable. Select the ${label} and copy it instead.`,
      });
      return;
    }

    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setCopySequence((sequence) => sequence + 1);
      if (resetTimer.current !== null) {
        window.clearTimeout(resetTimer.current);
      }
      resetTimer.current = window.setTimeout(() => setCopied(false), 1800);
      toast.success("Copied to clipboard", {
        description: `${label} copied.`,
      });
    } catch {
      toast.error("Couldn't copy to clipboard", {
        description: `Select the ${label} and copy it instead.`,
      });
    }
  }

  return (
    <button
      type="button"
      className={cn("uiverse-copy-button", className)}
      aria-label={`Copy ${label}`}
      data-copied={copied}
      onClick={() => void copyToClipboard()}
    >
      <span
        className="uiverse-copy-tooltip"
        data-text-initial={copied ? "Copied!" : "Copy to clipboard"}
        data-text-end="Copied!"
        aria-hidden="true"
      />
      <span className="uiverse-copy-icons" aria-hidden="true">
        <svg
          viewBox="0 0 6.35 6.35"
          width="20"
          height="20"
          className="uiverse-copy-clipboard"
        >
          <path
            fill="currentColor"
            d="M2.43.265c-.3 0-.548.236-.573.53h-.328a.74.74 0 0 0-.735.734v3.822a.74.74 0 0 0 .735.734H4.82a.74.74 0 0 0 .735-.734V1.529a.74.74 0 0 0-.735-.735h-.328a.58.58 0 0 0-.573-.53zm0 .529h1.49c.032 0 .049.017.049.049v.431c0 .032-.017.049-.049.049H2.43c-.032 0-.05-.017-.05-.049V.843c0-.032.018-.05.05-.05zm-.901.53h.328c.026.292.274.528.573.528h1.49a.58.58 0 0 0 .573-.529h.328a.2.2 0 0 1 .206.206v3.822a.2.2 0 0 1-.206.205H1.53a.2.2 0 0 1-.206-.205V1.529a.2.2 0 0 1 .206-.206z"
          />
        </svg>
        {copied ? (
          <svg
            key={copySequence}
            viewBox="0 0 24 24"
            width="18"
            height="18"
            className="uiverse-copy-checkmark"
          >
            <path
              fill="currentColor"
              d="M9.707 19.121a.997.997 0 0 1-1.414 0l-5.646-5.647a1.5 1.5 0 0 1 0-2.121l.707-.707a1.5 1.5 0 0 1 2.121 0L9 14.171l9.525-9.525a1.5 1.5 0 0 1 2.121 0l.707.707a1.5 1.5 0 0 1 0 2.121z"
            />
          </svg>
        ) : null}
      </span>
    </button>
  );
}
