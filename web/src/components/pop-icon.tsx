"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { animate, useReducedMotion } from "motion/react";
import { SPRING_POP } from "@/lib/motion";

/** Wraps an icon that has an on and an off look: whenever the state flips, it springs in. Does nothing on first show. */
export function PopIcon({ on, children }: { on: boolean; children: ReactNode }) {
  const reduce = useReducedMotion();
  const el = useRef<HTMLSpanElement>(null);
  const prev = useRef(on);
  useEffect(() => {
    if (prev.current === on) return;
    prev.current = on;
    if (!reduce && el.current) animate(el.current, { scale: [on ? 0.4 : 0.8, 1], rotate: [on ? -18 : 0, 0] }, SPRING_POP);
  }, [on, reduce]);
  return (
    <span ref={el} className="grid place-items-center">
      {children}
    </span>
  );
}
