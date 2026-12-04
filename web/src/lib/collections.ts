"use client";

import type { Visibility } from "./sync-types";
import type { Film } from "./types";
import { createStore } from "./store";
import { gate } from "./gate";

export type Collection = { id: string; name: string; films: Film[]; at: number; /** The token in the list's public link while sharing is on. */ shareToken?: string | null; visibility?: Visibility };

const store = createStore<Record<string, Collection>>("rolling-now.collections", {});

export const collections = {
  reset: () => store.set({}),
  replaceAll: (next: Record<string, Collection>) => store.set(next),
  snapshot: () => store.get(),
  /** The new list's id, or null when the person has to sign in first. */
  create: (name: string, film?: Film, visibility: Visibility = "private"): string | null => {
    if (!gate.pass()) return null;
    const id = crypto.randomUUID().slice(0, 8);
    store.set({ ...store.get(), [id]: { id, name: name.trim() || "Untitled", films: film ? [film] : [], at: Date.now(), visibility } });
    return id;
  },
  setShared: (id: string, shareToken: string | null) => {
    const c = store.get()[id];
    if (c) store.set({ ...store.get(), [id]: { ...c, shareToken } });
  },
  /** Only what this browser shows: the account is told directly, so a refusal can be said out loud (lists-view). */
  setVisibility: (id: string, visibility: Visibility) => {
    const c = store.get()[id];
    if (c) store.set({ ...store.get(), [id]: { ...c, visibility } });
  },
  rename: (id: string, name: string) => {
    if (!gate.pass()) return;
    const c = store.get()[id];
    if (c && name.trim()) store.set({ ...store.get(), [id]: { ...c, name: name.trim() } });
  },
  remove: (id: string) => {
    if (!gate.pass()) return;
    const rest = { ...store.get() };
    delete rest[id];
    store.set(rest);
  },
  toggle: (id: string, film: Film) => {
    if (!gate.pass()) return;
    const c = store.get()[id];
    if (!c) return;
    const has = c.films.some((f) => f.id === film.id);
    store.set({ ...store.get(), [id]: { ...c, films: has ? c.films.filter((f) => f.id !== film.id) : [film, ...c.films] } });
  },
};

export const useCollections = store.use;
