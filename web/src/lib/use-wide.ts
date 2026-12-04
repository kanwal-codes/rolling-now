import { useSyncExternalStore } from "react";

const subscribe = (cb: () => void) => {
  const mq = window.matchMedia("(min-width: 1024px)");
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
};

/** Whether the screen is desktop wide (1024px up). False on the server. */
export const useWide = () => useSyncExternalStore(subscribe, () => window.matchMedia("(min-width: 1024px)").matches, () => false);
