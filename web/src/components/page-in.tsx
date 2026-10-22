"use client";

import { useEffect, useState, type ReactNode } from "react";

/** Each page rises in as you navigate to it. The very first load is left alone so the page is never held back behind an animation. */
export function PageIn({ children }: { children: ReactNode }) {
  const [animate] = useState(() => typeof document !== "undefined" && document.documentElement.dataset.booted === "1");
  useEffect(() => {
    document.documentElement.dataset.booted = "1";
  }, []);
  return <div className={animate ? "page-in" : undefined}>{children}</div>;
}
