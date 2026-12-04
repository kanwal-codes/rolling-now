"use client";

import { createStore } from "./store";
import { noPreferences, withDefaults, type Preferences } from "./preferences";

export type Settings = { region: string; services: number[]; onboarded?: boolean; name?: string; reduceMotion?: boolean; noAutoplay?: boolean; languages?: string[]; prefs?: Preferences };

const initial: Settings = { region: "CA", services: [] };
const KEY = "rolling-now.settings";
const store = createStore<Settings>(KEY, initial);

export const getSettings = store.get;
/** The explicit preferences, with every field present. */
export const usePreferences = (): Preferences => withDefaults(store.use().prefs);
export const useSettings = store.use;
export const settings = {
  setRegion: (region: string) => store.set({ ...store.get(), region, services: [] }), // services differ per region
  setServices: (services: number[]) => store.set({ ...store.get(), services }),
  toggleService: (id: number) => {
    const s = store.get();
    store.set({ ...s, services: s.services.includes(id) ? s.services.filter((x) => x !== id) : [...s.services, id] });
  },
  clear: () => store.set({ ...store.get(), services: [] }),
  reset: () => store.set({ ...initial, region: store.get().region }), // the country is where this browser is, not part of an account
  set: (patch: Partial<Settings>) => store.set({ ...store.get(), ...patch }),
  setPrefs: (patch: Partial<Preferences>) => store.set({ ...store.get(), prefs: { ...withDefaults(store.get().prefs), ...patch } }),
  clearPrefs: () => store.set({ ...store.get(), prefs: noPreferences }),
  finishOnboarding: () => store.set({ ...store.get(), onboarded: true }),
};

async function guessRegion() {
  try {
    if (localStorage.getItem(KEY)) return;
    const res = await fetch("/api/region", { signal: AbortSignal.timeout(3000) });
    const { region } = (await res.json()) as { region: string | null };
    if (region && !localStorage.getItem(KEY)) settings.setRegion(region);
  } catch {} // no guess: the default stands, and the next visit asks again
}

let guess: Promise<void> | undefined;
/** A browser that has never saved any settings starts in the country the visit comes from. Anything saved, such as a chosen country, is left alone. */
export const detectRegion = () => (guess ??= guessRegion());
