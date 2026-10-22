"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft } from "@phosphor-icons/react";

/** Returns to whatever page you came from (a film, a search, a list). Opened straight from a link with nothing behind it, it goes home. Escape does the same. */
export function BackButton() {
  const router = useRouter();
  const back = () => (window.history.length > 1 ? router.back() : router.push("/"));
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !e.defaultPrevented && window.history.length > 1 && router.back();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [router]);
  return (
    <button
      type="button"
      onClick={back}
      className="fixed left-10 top-6 z-30 flex items-center gap-2 rounded-full bg-black/40 py-3 pl-4 pr-5 text-[15px] text-white ring-1 ring-white/10 backdrop-blur-xl hover:bg-black/60"
    >
      <ArrowLeft size={18} />
      Back
    </button>
  );
}
