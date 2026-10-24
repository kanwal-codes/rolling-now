"use client";

import type { Film, MoodKey } from "./types";
import { createStore } from "./store";
import { gate } from "./gate";
import { toast } from "./toast";

export const VERDICTS = ["Not for me", "Fine", "Worth it", "Unforgettable"] as const;
export type Verdict = 0 | 1 | 2 | 3;

export type Entry = {
  film: Film;
  moods: MoodKey[];
  directors: string[];
  saved?: boolean;
  watched?: boolean;
  verdict?: Verdict;
  rating?: "love" | "pass";
  remind?: boolean;
  at: number;
  /** When it was marked watched (ms). Missing on films watched before dates were kept. */
  watchedAt?: number;
};

export type Level = "pass" | "like" | "love";

/** The rating an entry stands for, whether it came from a love or pass on its own or from the verdict. */
export const levelOf = (e?: Entry): Level | null =>
  e?.rating === "pass" ? "pass" : e?.rating === "love" ? "love" : e?.verdict === 0 ? "pass" : e?.verdict === 3 ? "love" : e?.verdict !== undefined ? "like" : null;

export type Meta = { moods?: MoodKey[]; directors?: string[] };

const store = createStore<Record<string, Entry>>("rolling-now.library", {});

function update(film: Film, meta: Meta, patch: Partial<Entry>, say?: (next: Entry | undefined) => string) {
  if (!gate.pass()) return; // a signed-out visitor is asked to sign in instead
  const state = store.get();
  const cur = state[film.id];
  const merged: Entry = {
    ...cur,
    film: cur?.film ?? film,
    moods: meta.moods?.length ? meta.moods : (cur?.moods ?? []),
    directors: meta.directors?.length ? meta.directors : (cur?.directors ?? []),
    at: Date.now(),
    ...patch,
  };
  // The watched date is the first time it was marked, kept through later changes, and gone when it is unmarked.
  if (!merged.watched) delete merged.watchedAt;
  else if (!cur?.watched || !cur.watchedAt) merged.watchedAt = cur?.watched ? cur.at : Date.now();
  const next = { ...state };
  const gone = !merged.saved && !merged.watched && !merged.rating && !merged.remind;
  if (gone) delete next[film.id];
  else next[film.id] = merged;
  store.set(next);
  if (!say) return;
  toast({
    key: film.id,
    text: say(gone ? undefined : merged),
    sub: film.title,
    thumb: film.thumb ?? film.poster,
    undo: () => {
      const back = { ...store.get() };
      if (cur) back[film.id] = cur;
      else delete back[film.id];
      store.set(back);
    },
  });
}

const cur = (film: Film) => store.get()[film.id];

export const library = {
  /** Sets fields as given, with no toggling: for something decided elsewhere, such as the chat taking in a person's feedback. */
  apply: (film: Film, patch: Partial<Entry>, meta: Meta = {}) => update(film, meta, patch),
  toggleSaved: (film: Film, meta: Meta = {}) =>
    update(film, meta, { saved: !cur(film)?.saved }, (e) => (e?.saved ? "Added to your watchlist" : "Removed from your watchlist")),
  toggleRemind: (film: Film) =>
    update(film, {}, { remind: !cur(film)?.remind }, (e) => (e?.remind ? "Added to reminders. It shows in New once it is out" : "Reminder removed")),
  // Unmarking drops what only makes sense for a film you watched (liked, loved), and keeps a "not for me".
  toggleWatched: (film: Film, meta: Meta = {}) => {
    const e = cur(film);
    return update(
      film,
      meta,
      e?.watched ? { watched: false, verdict: undefined, rating: e.verdict === 3 ? undefined : e.rating } : { watched: true },
      (next) => (next?.watched ? "Marked as watched" : "Removed from watched"),
    );
  },
  /**
   * How you rate a film: not for me, liked, or loved. Liking or loving one means you have seen it, so it is marked watched; "not for me" can be said of a film
   * you have not seen. Choosing the rating already given takes it back.
   */
  rate: (film: Film, level: Level, meta: Meta = {}) => {
    const e = cur(film);
    if (levelOf(e) === level) return update(film, meta, { verdict: undefined, rating: undefined }, () => "Rating removed");
    const patch: Partial<Entry> =
      level === "pass" ? { rating: "pass", verdict: e?.watched ? 0 : undefined } : level === "like" ? { watched: true, verdict: 2, rating: undefined } : { watched: true, verdict: 3, rating: "love" };
    return update(film, meta, patch, () => (level === "pass" ? "Noted. Fewer films like this" : level === "like" ? "Liked" : "Loved. Your picks will lean this way"));
  },
  setRating: (film: Film, rating: "love" | "pass", meta: Meta = {}) =>
    update(film, meta, { rating: cur(film)?.rating === rating ? undefined : rating }, (e) =>
      e?.rating === "love" ? "Loved. Your picks will lean this way" : e?.rating === "pass" ? "Noted. Fewer films like this" : "Rating removed",
    ),
  reset: () => store.set({}),
  replaceAll: (next: Record<string, Entry>) => store.set(next),
  snapshot: () => store.get(),
};

export const useLibrary = store.use;
