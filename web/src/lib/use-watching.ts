import { useEffect, useState, useSyncExternalStore } from "react";
import { useAccount } from "./account";
import type { WatchingNow } from "./social-types";

const clock = (tick: () => void) => {
  const timer = setInterval(tick, 30_000);
  document.addEventListener("visibilitychange", tick);
  return () => {
    clearInterval(timer);
    document.removeEventListener("visibilitychange", tick);
  };
};
/** The time to the minute, moving on while the page is open. 0 on the server. */
export const useNow = () => useSyncExternalStore(clock, () => Math.floor(Date.now() / 60_000) * 60_000, () => 0);

/** Friends watching something this minute: asked on arrival, on coming back to the page and about once a minute. A failed ask keeps what is shown. */
export function useFriendsWatching(): WatchingNow[] {
  const { signedIn, userId } = useAccount();
  const [got, setGot] = useState<{ for: string; list: WatchingNow[] } | null>(null);
  useEffect(() => {
    if (!signedIn || !userId) return;
    let live = true;
    let busy = false; // coming back to the page fires both events below, and one ask is enough
    const ask = async () => {
      if (busy || document.visibilityState !== "visible") return;
      busy = true;
      const list: unknown = await fetch("/api/friends/now")
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null);
      busy = false;
      if (live && Array.isArray(list)) setGot({ for: userId, list });
    };
    ask();
    const timer = setInterval(ask, 60_000);
    window.addEventListener("focus", ask);
    document.addEventListener("visibilitychange", ask);
    return () => {
      live = false;
      clearInterval(timer);
      window.removeEventListener("focus", ask);
      document.removeEventListener("visibilitychange", ask);
    };
  }, [signedIn, userId]);
  return signedIn && got && got.for === userId ? got.list : [];
}
