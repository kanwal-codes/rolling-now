"use client";

import { useSyncExternalStore } from "react";

// A localStorage-backed store with a React hook. Falls back to memory when storage is unavailable.
export function createStore<T extends object>(key: string, initial: T) {
  let state = initial;
  let loaded = false;
  const listeners = new Set<() => void>();

  const get = () => {
    if (!loaded && typeof window !== "undefined") {
      loaded = true;
      try {
        state = { ...initial, ...(JSON.parse(localStorage.getItem(key) ?? "{}") as Partial<T>) };
      } catch {
        state = initial;
      }
    }
    return state;
  };
  const set = (next: T) => {
    state = next;
    try {
      localStorage.setItem(key, JSON.stringify(next));
    } catch {
      /* private window: keep working in memory */
    }
    listeners.forEach((l) => l());
  };
  const subscribe = (cb: () => void) => {
    get();
    listeners.add(cb);
    return () => listeners.delete(cb);
  };
  const use = () => useSyncExternalStore(subscribe, get, () => initial);
  return { get, set, use };
}
