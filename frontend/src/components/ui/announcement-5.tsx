"use client";

import { useState } from "react";
import { X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { HiArrowRight } from "react-icons/hi2";

interface Announcement5Props {
  message?: string;
  actionLabel?: string;
  actionHref?: string;
}

export default function Announcement5({
  message = "Accept payments across multiple rails with Solaris.",
  actionLabel = "Integrate today",
  actionHref = "/register",
}: Announcement5Props) {
  const [visible, setVisible] = useState(true);

  if (!visible) return null;

  return (
    <div
      role="region"
      aria-label="Announcement"
      className="flex w-full items-center justify-center"
    >
      <div className="relative isolate flex w-full items-center justify-center overflow-hidden border-b px-10 py-2 backdrop-blur">
        <div className="absolute inset-0 -z-10 bg-gradient-to-r from-zinc-200 via-zinc-100 to-zinc-300 dark:from-zinc-800 dark:via-zinc-700 dark:to-zinc-900" />

        <div className="absolute inset-0 -z-10 bg-gradient-to-r from-white/40 via-white/10 to-transparent opacity-40" />

        <div className="absolute inset-0 -z-10 bg-gradient-to-r from-white/20 via-transparent to-black/10 opacity-30 blur-2xl" />

        <div className="flex w-full max-w-4xl min-w-0 flex-col items-center justify-center gap-2 text-center sm:flex-row">
          <p className="text-xs leading-snug font-medium text-zinc-900 sm:text-sm dark:text-zinc-100">
            {message}
          </p>

          <a
            href={actionHref}
            className="group inline-flex items-center text-sm font-bold text-[#e8560a] underline underline-offset-4 transition-colors hover:text-[#bd3f08]"
          >
            {actionLabel}
              <HiArrowRight
                aria-hidden="true"
                className="ml-1 h-4 w-4 transition-transform duration-200 group-hover:translate-x-1"
              />
          </a>
        </div>

        <Button
          variant="ghost"
          size="icon"
          type="button"
          aria-label="Dismiss announcement"
          onClick={() => setVisible(false)}
          className="absolute right-2 rounded-lg text-zinc-700 hover:bg-transparent hover:text-zinc-900 dark:text-zinc-300 dark:hover:bg-transparent dark:hover:text-white"
        >
          <X aria-hidden="true" className="h-4 w-4" />
        </Button>
      </div>
    </div>
  );
}
