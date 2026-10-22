"use client";

import { useEffect, type ReactNode } from "react";
import { MotionConfig } from "motion/react";
import { useSettings } from "@/lib/settings";

export function Providers({ children }: { children: ReactNode }) {
  const { reduceMotion } = useSettings();
  useEffect(() => {
    document.documentElement.dataset.reduceMotion = String(!!reduceMotion);
  }, [reduceMotion]);
  return <MotionConfig reducedMotion={reduceMotion ? "always" : "user"}>{children}</MotionConfig>;
}
