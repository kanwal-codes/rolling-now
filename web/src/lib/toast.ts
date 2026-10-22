"use client";

import { useSyncExternalStore } from "react";

export type Toast = { id: number; key: string; text: string; sub?: string; thumb?: string | null; undo?: () => void };

const MAX = 3;
let toasts: Toast[] = [];
let seq = 0;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

/** Shows a notification. A new one with the same key replaces the old one, so tapping a button repeatedly never stacks. Ignored when no Toaster is on screen. */
export function toast(t: Omit<Toast, "id">) {
  if (!listeners.size) return;
  toasts = [...toasts.filter((x) => x.key !== t.key), { ...t, id: ++seq }].slice(-MAX);
  emit();
}

export const dismiss = (id: number) => {
  toasts = toasts.filter((x) => x.id !== id);
  emit();
};

const subscribe = (cb: () => void) => {
  listeners.add(cb);
  return () => void listeners.delete(cb);
};
const none: Toast[] = [];
export const useToasts = () => useSyncExternalStore(subscribe, () => toasts, () => none);
