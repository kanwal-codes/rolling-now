"use client";

import { useSyncExternalStore } from "react";
import { loadPeople } from "@/app/social-actions";

// How many follow requests are waiting: the badge on the avatar, and the row on the profile.
let waiting = 0;
const listeners = new Set<() => void>();
const subscribe = (cb: () => void) => {
  listeners.add(cb);
  return () => void listeners.delete(cb);
};

export const useRequestCount = () => useSyncExternalStore(subscribe, () => waiting, () => 0);

export function setRequestCount(n: number) {
  if (n === waiting) return;
  waiting = n;
  listeners.forEach((l) => l());
}

export async function refreshRequestCount() {
  const res = await loadPeople("follow-requests").catch(() => null);
  if (res?.ok) setRequestCount(res.data.length);
}
