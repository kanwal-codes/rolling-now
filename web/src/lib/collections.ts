"use client";

import type { Film } from "./types";
import { createStore } from "./store";

export type Collection = { id: string; name: string; films: Film[]; at: number };

const store = createStore<Record<string, Collection>>("rolling-now.collections", {});

export const collections = {
  reset: () => store.set({}),
  replaceAll: (next: Record<string, Collection>) => store.set(next),
  snapshot: () => store.get(),
  create: (name: string, film?: Film) => {
    const id = crypto.randomUUID().slice(0, 8);
    store.set({ ...store.get(), [id]: { id, name: name.trim() || "Untitled", films: film ? [film] : [], at: Date.now() } });
    return id;
  },
  rename: (id: string, name: string) => {
    const c = store.get()[id];
    if (c && name.trim()) store.set({ ...store.get(), [id]: { ...c, name: name.trim() } });
  },
  remove: (id: string) => {
    const rest = { ...store.get() };
    delete rest[id];
    store.set(rest);
  },
  toggle: (id: string, film: Film) => {
    const c = store.get()[id];
    if (!c) return;
    const has = c.films.some((f) => f.id === film.id);
    store.set({ ...store.get(), [id]: { ...c, films: has ? c.films.filter((f) => f.id !== film.id) : [film, ...c.films] } });
  },
};

export const useCollections = store.use;
