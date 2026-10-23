"use client";

import { useSyncExternalStore } from "react";

/**
 * Saving, rating and lists belong to an account: they are kept so they can follow the person and shape their picks. When accounts exist and nobody
 * is signed in, those actions do not go through; they ask the person to sign in instead.
 */
let open = true; // true when accounts do not exist here, or someone is signed in
let asking = false;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export const gate = {
  /** Called by the account provider whenever who is signed in changes. */
  set(allowed: boolean) {
    if (open === allowed) return;
    open = allowed;
    if (allowed) asking = false;
    emit();
  },
  /** True when the action may go ahead. Otherwise shows the sign-in prompt and returns false. */
  pass(): boolean {
    if (open) return true;
    asking = true;
    emit();
    return false;
  },
  close() {
    asking = false;
    emit();
  },
};

const subscribe = (cb: () => void) => {
  listeners.add(cb);
  return () => void listeners.delete(cb);
};
export const useAsking = () =>
  useSyncExternalStore(subscribe, () => asking, () => false);
