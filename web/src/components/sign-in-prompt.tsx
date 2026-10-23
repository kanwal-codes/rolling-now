"use client";

import Link from "next/link";
import { useEffect, useId, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { gate, useAsking } from "@/lib/gate";
import { EASE } from "@/lib/motion";

/** What a signed-out person sees when they try to save, rate or list a film: why it needs an account, and the way in. */
export function SignInPrompt() {
  const open = useAsking();
  const reduce = useReducedMotion();
  const id = useId();
  const client = useSyncExternalStore(() => () => {}, () => true, () => false); // portals need document, which the server does not have
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && gate.close();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);
  if (!client) return null;
  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          className="fixed inset-0 z-[95] grid place-items-center bg-black/55 px-6 backdrop-blur-md"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.3 }}
          onClick={gate.close}
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-labelledby={id}
            initial={reduce ? false : { opacity: 0, y: 24, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={reduce ? { opacity: 0 } : { opacity: 0, y: 12, scale: 0.98 }}
            transition={{ duration: 0.4, ease: EASE }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[460px] rounded-[28px] bg-surface/90 p-8 text-white shadow-[0_40px_120px_rgba(0,0,0,0.6)] ring-1 ring-white/15 backdrop-blur-2xl"
          >
            <h2 id={id} className="text-3xl font-light tracking-tight">
              Sign in to keep track
            </h2>
            <p className="mt-3 text-[15px] font-light leading-relaxed text-white/60">
              Your watchlist, lists, loves and ratings are saved to your account, so they follow you to any device and make your picks fit you better.
            </p>
            <div className="mt-8 flex flex-col gap-3">
              <Link href="/sign-up" onClick={gate.close} className="rounded-full bg-white px-6 py-3.5 text-center text-[15px] font-medium text-black transition-transform active:scale-[0.99]">
                Create an account
              </Link>
              <Link href="/sign-in" onClick={gate.close} className="rounded-full px-6 py-3.5 text-center text-[15px] text-white/85 ring-1 ring-white/20 hover:bg-white/10">
                I already have one
              </Link>
              <button type="button" autoFocus onClick={gate.close} className="rounded-full px-6 py-2.5 text-[15px] text-white/55 hover:text-white">
                Not now
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
