"use client";

import type { Film, MoodKey } from "./types";
import { createStore } from "./store";
import { gate } from "./gate";
import { toast } from "./toast";
import type { Status } from "./sync-types";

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
  /** Kept to yourself: others see nothing about this film. */
  private?: boolean;
  at: number;
  /** When it was marked watched (ms). Missing on films watched before dates were kept. */
  watchedAt?: number;
  status?: Status;
  /** When the status began (ms). */
  statusAt?: number;
  /** Viewings in the diary, as the account last told us. */
  viewings?: number;
};

export type Level = "pass" | "like" | "love";

/** Nothing left worth keeping an entry for. The api has the same rule (isEmpty in api/src/user/title-rules.ts). */
export const isEmpty = (e: Entry) => !e.saved && !e.watched && !e.rating && !e.remind && !e.private && !e.status;

// "Watching now" lasts the film's length and three hours more, as the api works it out (api/src/user/service.ts).
export const watchingUntil = (e: Entry) => (e.statusAt ?? 0) + ((e.film.runtime || 150) + 180) * 60_000;
export const isWatching = (e: Entry | undefined, now: number) => e?.status === "watching" && now < watchingUntil(e);
/** It ran out and the person has not yet said what happened. */
export const unanswered = (e: Entry | undefined, now: number) => e?.status === "watching" && now >= watchingUntil(e);

/** The rating an entry stands for, whether it came from a love or pass on its own or from the verdict. */
export const levelOf = (e?: Pick<Entry, "rating" | "verdict">): Level | null =>
  e?.rating === "pass" ? "pass" : e?.rating === "love" ? "love" : e?.verdict === 0 ? "pass" : e?.verdict === 3 ? "love" : e?.verdict !== undefined ? "like" : null;

export const LEVELS: Record<Level, string> = { pass: "Not for me", like: "Liked it", love: "Loved it" };
/** What to call an entry's rating, or null when it has none. */
export const ratingLabel = (e?: Pick<Entry, "rating" | "verdict">) => {
  const l = levelOf(e);
  return l ? LEVELS[l] : null;
};
/** The same words for someone else's reaction, as the api sends it. */
export const theirLabel = (x: { verdict: number | null; rating: "love" | "pass" | null }) =>
  ratingLabel({ verdict: (x.verdict ?? undefined) as Verdict | undefined, rating: x.rating ?? undefined });

/** undated: this says a film was seen at some time in the past (the welcome tour, "I've seen that"), so no viewing date is claimed. */
export type Meta = { moods?: MoodKey[]; directors?: string[]; undated?: boolean };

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
  else if (meta.undated && !cur?.watched) delete merged.watchedAt;
  else if (patch.watchedAt === undefined && (!cur?.watched || !cur.watchedAt)) merged.watchedAt = cur?.watched ? cur.at : Date.now();
  // Marking a film watched ends "watching", unless the same change says where it stands. The api has the same rule.
  if (!merged.status || (merged.watched && !cur?.watched && !("status" in patch))) {
    delete merged.status;
    delete merged.statusAt;
  } else if (merged.status !== cur?.status && patch.statusAt === undefined) merged.statusAt = Date.now();
  if (!merged.watched) delete merged.viewings;
  const next = { ...state };
  const gone = isEmpty(merged);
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
  /** "Watching now": on starts the clock; pressing again while it runs takes it back. */
  toggleWatching: (film: Film, meta: Meta = {}) => {
    const e = cur(film);
    const on = !isWatching(e, Date.now());
    const kept = { ...(e?.film ?? film), runtime: film.runtime ?? e?.film.runtime };
    return update(film, meta, on ? { status: "watching", statusAt: Date.now(), film: kept } : { status: undefined }, () => (on ? "Marked as watching" : "No longer watching"));
  },
  /** "Yes, I finished it": watched, dated to when watching began. On a film seen before, one more viewing. */
  finish: (film: Film) => {
    const e = cur(film);
    if (!e?.statusAt) return;
    update(film, {}, { status: undefined, watched: true, watchedAt: e.statusAt, viewings: (e.viewings ?? (e.watched ? 1 : 0)) + 1 });
  },
  togglePrivate: (film: Film, meta: Meta = {}) =>
    update(film, meta, { private: !cur(film)?.private }, (e) => (e?.private ? "Kept private" : "No longer private")),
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
  reset: () => store.set({}),
  replaceAll: (next: Record<string, Entry>) => store.set(next),
  snapshot: () => store.get(),
};

export const useLibrary = store.use;
