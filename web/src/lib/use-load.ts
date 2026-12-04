"use client";

import { useEffect, useEffectEvent, useState } from "react";
import type { UserResult } from "./user-api";

const unreachable = { ok: false, status: 503, message: "That did not load. Check your connection and try again" } as const;

/**
 * Loads something about the signed-in person through a server action. "result" is null until it first arrives for this key;
 * reload() fetches again and keeps showing what it has meanwhile.
 */
export function useLoad<T>(key: string, load: () => Promise<UserResult<T>>, ready = true) {
  const [got, setGot] = useState<{ key: string; result: UserResult<T> } | null>(null);
  const [turn, setTurn] = useState(0);
  const run = useEffectEvent(load);
  useEffect(() => {
    if (!ready) return;
    let live = true;
    run()
      .catch(() => unreachable)
      .then((result) => live && setGot({ key, result }));
    return () => {
      live = false;
    };
  }, [key, ready, turn]);
  return { result: got?.key === key ? got.result : null, reload: () => setTurn((t) => t + 1) };
}
