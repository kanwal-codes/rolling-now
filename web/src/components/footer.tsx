"use client";

import { usePathname } from "next/navigation";

/** The data credits at the foot of the pages that end. Ask fills the screen, and the pages with their own credit line do not need a second one. */
const NONE = ["/ask", "/settings", "/person", "/services"];

export function Footer() {
  const path = usePathname();
  if (NONE.some((p) => path.startsWith(p))) return null;
  return (
    <footer className="mx-auto w-full max-w-[1600px] px-4 pb-28 md:px-10 md:pb-12 lg:px-16">
      <p className="border-t border-white/10 pt-8 text-[13px] font-light leading-relaxed text-white/50">
        Film data from TMDB. Streaming availability from JustWatch. This product uses the TMDB API but is not endorsed or certified by TMDB.
      </p>
    </footer>
  );
}
