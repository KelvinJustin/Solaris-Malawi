import { motion, useReducedMotion, type Variants } from "motion/react";
import { HugeiconsIcon } from "@hugeicons/react";
import { ArrowLeft01Icon } from "@hugeicons/core-free-icons";
import { LockKeyhole } from "lucide-react";
import { Link } from "@tanstack/react-router";
import type { InputHTMLAttributes, ReactNode } from "react";
import logo from "@/assets/logo.png";
import visual from "@/assets/platform-analytics.jpg";

type Auth9Props = {
  title: string;
  subtitle: string;
  children: ReactNode;
  footer: ReactNode;
  passkeyAction?: () => void;
  passkeyPending?: boolean;
};

const itemVariants: Variants = {
  hidden: { opacity: 0, y: 15 },
  visible: {
    opacity: 1,
    y: 0,
    transition: { type: "spring", stiffness: 300, damping: 24 },
  },
};

export function Auth9Field({
  label,
  id,
  className,
  ...props
}: { label: string } & InputHTMLAttributes<HTMLInputElement>) {
  const fieldId = id ?? props.name ?? label.toLowerCase().replace(/\s+/g, "-");

  return (
    <motion.div variants={itemVariants} className="flex flex-col gap-1.5">
      <label htmlFor={fieldId} className="text-sm font-medium text-neutral-900">
        {label}
      </label>
      <input
        id={fieldId}
        className={`w-full rounded-[4px] border border-neutral-200 bg-white px-4 py-3 text-sm text-neutral-900 placeholder:text-neutral-400 focus:border-[#e8560a] focus:outline-none focus:ring-1 focus:ring-[#e8560a] ${className ?? ""}`}
        {...props}
      />
    </motion.div>
  );
}

export default function Auth9({
  title,
  subtitle,
  children,
  footer,
  passkeyAction,
  passkeyPending = false,
}: Auth9Props) {
  const reduceMotion = useReducedMotion();
  const containerVariants: Variants = {
    hidden: { opacity: 0 },
    visible: {
      opacity: 1,
      transition: { staggerChildren: 0.1, delayChildren: 0.2 },
    },
  };

  return (
    <div className="flex min-h-screen w-full flex-col bg-white font-sans text-neutral-950 antialiased selection:bg-[#e8560a]/30 selection:text-neutral-900 lg:flex-row">
      <div className="relative flex min-h-[40vh] w-full flex-col justify-between overflow-hidden p-8 md:p-12 lg:min-h-screen lg:w-1/2">
        <img
          src={visual}
          alt=""
          className="absolute inset-0 h-full w-full object-cover"
        />
        <div aria-hidden="true" className="absolute inset-0 bg-black/45" />
        <div className="relative z-10 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <img
              src={logo}
              alt=""
              aria-hidden="true"
              className="h-7 w-7 rounded-md object-contain"
            />
            <span className="font-semibold tracking-tight text-white md:text-lg lg:text-xl">
              Solaris
            </span>
          </div>
          <Link
            to="/"
            className="flex items-center gap-2 text-xs font-medium text-white/90 transition-colors hover:text-white md:text-sm lg:text-base"
          >
            <HugeiconsIcon icon={ArrowLeft01Icon} className="size-4" />
            Back to Website
          </Link>
        </div>
        <div className="relative z-10 mt-12 lg:mt-0">
          <h1 className="mb-4 max-w-xl text-4xl font-medium leading-[1.1] tracking-tight text-white sm:text-5xl lg:text-6xl">
            Payments that move Malawi forward.
          </h1>
          <p className="max-w-md text-base leading-relaxed text-white/90 sm:text-lg">
            Payments infrastructure for African merchants.
          </p>
        </div>
      </div>

      <div className="flex w-full flex-col items-center justify-center p-6 sm:p-12 lg:w-1/2">
        <motion.div
          variants={containerVariants}
          initial={reduceMotion ? false : "hidden"}
          animate="visible"
          className="w-full max-w-md md:max-w-lg xl:max-w-xl"
        >
          <motion.div variants={itemVariants} className="mb-6">
            <h2 className="mb-2 text-3xl font-medium tracking-tight text-neutral-900">
              {title}
            </h2>
            <p className="text-[15px] text-neutral-500">{subtitle}</p>
          </motion.div>

          {passkeyAction ? (
            <motion.div variants={itemVariants} className="mb-6">
              <button
                type="button"
                onClick={passkeyAction}
                disabled={passkeyPending}
                aria-busy={passkeyPending}
                className="flex w-full items-center justify-center gap-3 rounded-[4px] border border-neutral-200 bg-white py-3 text-sm font-medium text-neutral-700 transition-colors hover:bg-neutral-50 active:bg-neutral-100 disabled:cursor-wait"
              >
                <LockKeyhole aria-hidden="true" size={18} />
                {passkeyPending ? "Checking passkey…" : "Use a passkey"}
              </button>
            </motion.div>
          ) : null}

          {passkeyAction ? (
            <motion.div
              variants={itemVariants}
              className="relative mb-6 flex items-center"
            >
              <div className="grow border-t border-neutral-200" />
              <span className="px-4 text-[13px] text-neutral-400">or</span>
              <div className="grow border-t border-neutral-200" />
            </motion.div>
          ) : null}

          <motion.div variants={itemVariants}>{children}</motion.div>

          <motion.div
            variants={itemVariants}
            className="mt-6 text-[13px] text-neutral-600"
          >
            {footer}
          </motion.div>
        </motion.div>
      </div>
    </div>
  );
}
