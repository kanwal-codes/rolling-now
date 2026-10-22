"use client";

import { useRouter } from "next/navigation";
import { useMemo } from "react";
import type { FilmDetail } from "@/lib/types";
import { FilmOpenerContext } from "./film-provider";
import { FilmView } from "./film-view";

// Direct visits to /film/[id] render the same page without the overlay animation.
export function FilmRoute({ detail }: { detail: FilmDetail }) {
  const router = useRouter();
  const value = useMemo(() => ({ open: (f: { id: string }) => router.push(`/film/${f.id}`), go: (href: string) => router.push(href), isOpen: true }), [router]);
  return (
    <FilmOpenerContext.Provider value={value as never}>
      <div className="min-h-[100dvh] bg-ground">
        <FilmView film={detail} detail={detail} onBack={() => router.push("/")} isSample={!detail.poster?.startsWith("http")} />
      </div>
    </FilmOpenerContext.Provider>
  );
}
