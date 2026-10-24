import { warmDetail } from "./film-cache";
import type { Film } from "./types";

// Where a film was opened from: the card's picture on screen. The film overlay grows this picture to fill the screen and shrinks it back on close.
export type Rect = { x: number; y: number; w: number; h: number };
export type Fly = { el: HTMLElement; rect: Rect; src: string | null; radius: number };

export const measure = (el: HTMLElement): Rect => {
  const r = el.getBoundingClientRect();
  return { x: r.left, y: r.top, w: r.width, h: r.height };
};

/** The picture inside `root` marked data-fly (or root itself), as it is on screen right now. Undefined when there is none to grow from. */
export function flyFrom(root: Element | null | undefined): Fly | undefined {
  const el = root?.matches("[data-fly]") ? (root as HTMLElement) : root?.querySelector<HTMLElement>("[data-fly]");
  if (!el) return undefined;
  const rect = measure(el);
  if (rect.w < 8 || rect.h < 8) return undefined;
  const img = el.querySelector("img");
  return {
    el,
    rect,
    src: img?.currentSrc || img?.src || null, // the picture already on screen, so there is no second download
    radius: parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0,
  };
}

/** True when enough of the card is on screen for the picture to fly back to it. */
export const onScreen = (r: Rect) => r.y + r.h * 0.4 > 0 && r.y + r.h * 0.6 < window.innerHeight && r.x + r.w > 0 && r.x < window.innerWidth;

const warm = new Set<string>();
/** Starts downloading the film's wide picture so it is ready when the poster grows into it. */
export function preloadFilm(film: Film) {
  warmDetail(film.id); // its details too, so they are ready by the time the page opens
  const url = film.backdrop ?? film.thumb;
  if (!url || warm.has(url) || typeof window === "undefined") return;
  warm.add(url);
  const img = new Image();
  img.src = url;
}
