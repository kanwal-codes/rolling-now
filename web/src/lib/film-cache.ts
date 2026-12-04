"use client";

import { loadFilm } from "@/app/actions";
import { createStore } from "./store";
import type { FilmDetail } from "./types";

/** The last film opened in this browser, for "Because you opened" on Discover. It never leaves the browser. */
export const lastOpened = createStore<{ id?: string; title?: string }>("rolling-now.last-opened", {});

const TTL = 10 * 60_000;
const kept = new Map<string, { at: number; promise: Promise<FilmDetail | null> }>();

/** A film's details, asked for once: the page that opens it and the hover that warmed it share the same request. A failed answer is not kept, so the next try asks again. */
export function fetchDetail(id: string): Promise<FilmDetail | null> {
  const hit = kept.get(id);
  if (hit && Date.now() - hit.at < TTL) return hit.promise;
  const promise = loadFilm(id).then(
    (d) => {
      if (!d) kept.delete(id);
      return d;
    },
    () => {
      kept.delete(id);
      return null;
    },
  );
  kept.set(id, { at: Date.now(), promise });
  if (kept.size > 60) kept.delete(kept.keys().next().value!);
  return promise;
}

let dwell: ReturnType<typeof setTimeout> | undefined;
/** Starts loading a film's details once the pointer has rested on its card for a moment. Sweeping across a row asks for nothing, because each new card cancels the one before. */
export function warmDetail(id: string) {
  clearTimeout(dwell);
  dwell = setTimeout(() => void fetchDetail(id), 160);
}
