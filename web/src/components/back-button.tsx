"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft } from "@phosphor-icons/react";

/**
 * Returns to whatever page you came from (a film, a search, a list). Opened straight from a link with nothing behind it (an email link, say), it goes to
 * {@code fallback}, home by default. Escape does the same unless {@code escape} is off, which forms want so a stray Escape does not throw their input away.
 */
export function BackButton({ fallback = "/", escape = true }: { fallback?: string; escape?: boolean }) {
  const router = useRouter();
  const back = () => (window.history.length > 1 ? router.back() : router.push(fallback));
  useEffect(() => {
    if (!escape) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !e.defaultPrevented && window.history.length > 1 && router.back();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [router, escape]);
  return (
    <button
      type="button"
      onClick={back}
      aria-label="Back"
      title="Back"
      className="fixed left-10 top-6 z-30 grid size-12 place-items-center rounded-full bg-black/40 text-white ring-1 ring-white/10 backdrop-blur-xl hover:bg-black/60"
    >
      <ArrowLeft size={20} />
    </button>
  );
}
