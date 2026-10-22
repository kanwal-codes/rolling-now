"use client";

import { useLayoutEffect, useRef, type CSSProperties, type ReactNode } from "react";

/**
 * Lifts its children into place once, the first time it scrolls into view. Children marked className="reveal-item" arrive one after another;
 * the styles live in globals.css. Only sections that start below the fold are hidden, so nothing that is already visible ever waits on a script.
 */
export function Reveal({ children, className, as: Tag = "div", id }: { children: ReactNode; className?: string; as?: "div" | "section"; id?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || el.getBoundingClientRect().top < window.innerHeight) return;
    el.dataset.pending = "1";
    const io = new IntersectionObserver(
      ([e]) => {
        if (!e.isIntersecting) return;
        delete el.dataset.pending;
        io.disconnect();
      },
      { rootMargin: "0px 0px -8% 0px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <Tag ref={ref as never} id={id} className={`reveal ${className ?? ""}`}>
      {children}
    </Tag>
  );
}

/** Position of an item in a staggered row. Capped so a long row does not make the last items wait. */
export const stagger = (i: number): CSSProperties => ({ ["--i" as string]: Math.min(i, 9) });
