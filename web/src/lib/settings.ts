"use client";

import { createStore } from "./store";

export type Settings = { region: string; services: number[]; onboarded?: boolean; name?: string; reduceMotion?: boolean; noAutoplay?: boolean };

const initial: Settings = { region: "CA", services: [] };
const store = createStore<Settings>("rolling-now.settings", initial);

export const getSettings = store.get;
export const useSettings = store.use;
export const settings = {
  setRegion: (region: string) => store.set({ ...store.get(), region, services: [] }), // services differ per region
  setServices: (services: number[]) => store.set({ ...store.get(), services }),
  toggleService: (id: number) => {
    const s = store.get();
    store.set({ ...s, services: s.services.includes(id) ? s.services.filter((x) => x !== id) : [...s.services, id] });
  },
  clear: () => store.set({ ...store.get(), services: [] }),
  reset: () => store.set(initial),
  set: (patch: Partial<Settings>) => store.set({ ...store.get(), ...patch }),
  finishOnboarding: () => store.set({ ...store.get(), onboarded: true }),
};
