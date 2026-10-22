"use client";

import { useEffect, type RefObject } from "react";
import { animate } from "motion/react";

const TOLERANCE = 6; // px: "at a stop"
const DURATION = 0.95;
const EASE = [0.22, 1, 0.36, 1] as const;
const QUIET_MS = 110; // a wheel or trackpad gesture is over after this long without events

/**
 * The film page's pinned hero has three resting places: the first screen, the second screen, and the rest of the page. One scroll gesture moves to the next
 * place with an eased animation and holds there. Scrolling anywhere else is left alone, so the page below scrolls normally, and a scrollbar drag, a trackpad
 * flick or a keyboard jump that lands between places settles on the nearest one.
 */
export function useStageSnap({ stage, scroller, enabled, reduce }: { stage: RefObject<HTMLElement | null>; scroller: RefObject<HTMLElement | null>; enabled: boolean; reduce: boolean | null }) {
  useEffect(() => {
    const root = scroller.current;
    const el = stage.current;
    if (!enabled || !root || !el) return;
    const page = root === document.documentElement;
    const target: Window | HTMLElement = page ? window : root;
    let busy = false;
    let tail = false; // the previous gesture's inertia is still arriving
    let lastWheel = 0;
    let settle: ReturnType<typeof setTimeout> | undefined;
    let controls: { stop: () => void } | null = null;

    const read = () => (page ? window.scrollY : root.scrollTop);
    const write = (v: number) => (page ? window.scrollTo(0, v) : void (root.scrollTop = v));
    const height = () => (page ? window.innerHeight : root.clientHeight);
    const stops = () => {
      const top = el.getBoundingClientRect().top - (page ? 0 : root.getBoundingClientRect().top) + read();
      const total = el.offsetHeight;
      const max = (page ? document.documentElement.scrollHeight : root.scrollHeight) - height();
      return [top, top + total - height(), Math.min(top + total, max)] as const; // first screen, second screen, the page below
    };

    const go = (to: number) => {
      controls?.stop();
      const from = read();
      if (reduce || Math.abs(to - from) < 2) {
        write(to);
        return;
      }
      busy = true;
      controls = animate(from, to, {
        duration: DURATION,
        ease: EASE,
        onUpdate: write,
        onComplete: () => {
          busy = false;
          tail = true;
        },
      });
    };

    /** Moves one place in a direction when we are resting on a place. Returns whether it did. */
    const step = (dir: 1 | -1) => {
      const [s0, s1, s2] = stops();
      const y = read();
      const at = (s: number) => Math.abs(y - s) < TOLERANCE;
      if (dir > 0 && at(s0)) go(s1);
      else if (dir > 0 && at(s1)) go(s2);
      else if (dir < 0 && at(s1)) go(s0);
      else if (dir < 0 && at(s2)) go(s1);
      else return false;
      return true;
    };

    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || Math.abs(e.deltaY) < 2) return;
      const now = performance.now();
      const gap = now - lastWheel;
      lastWheel = now;
      if (busy || (tail && gap < QUIET_MS)) {
        e.preventDefault(); // still animating, or the tail of the last flick
        return;
      }
      tail = false;
      if (step(e.deltaY > 0 ? 1 : -1)) e.preventDefault();
    };

    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.isContentEditable || ["INPUT", "TEXTAREA", "SELECT", "BUTTON", "A"].includes(t.tagName))) return;
      const down = e.key === "ArrowDown" || e.key === "PageDown" || (e.key === " " && !e.shiftKey);
      const up = e.key === "ArrowUp" || e.key === "PageUp" || (e.key === " " && e.shiftKey);
      if (!down && !up) return;
      if (busy) return e.preventDefault();
      if (step(down ? 1 : -1)) e.preventDefault();
    };

    let touchY = 0;
    const onTouchStart = (e: TouchEvent) => {
      touchY = e.touches[0].clientY;
    };
    const onTouchMove = (e: TouchEvent) => {
      const [s0, s1, s2] = stops();
      const y = read();
      if ([s0, s1, s2].some((s) => Math.abs(y - s) < TOLERANCE) && Math.abs(e.touches[0].clientY - touchY) > 4) e.preventDefault();
    };
    const onTouchEnd = (e: TouchEvent) => {
      const d = touchY - e.changedTouches[0].clientY;
      if (!busy && Math.abs(d) > 36) step(d > 0 ? 1 : -1);
    };

    // Anything that leaves the page resting between places (scrollbar drag, momentum, a jump) settles on the nearest one.
    const onScroll = () => {
      clearTimeout(settle);
      settle = setTimeout(() => {
        if (busy) return;
        const [s0, s1, s2] = stops();
        const y = read();
        if (y > s0 + TOLERANCE && y < s2 - TOLERANCE) go([s0, s1, s2].reduce((a, b) => (Math.abs(b - y) < Math.abs(a - y) ? b : a)));
      }, 170);
    };

    target.addEventListener("wheel", onWheel as EventListener, { passive: false });
    target.addEventListener("scroll", onScroll, { passive: true });
    target.addEventListener("touchstart", onTouchStart as EventListener, { passive: true });
    target.addEventListener("touchmove", onTouchMove as EventListener, { passive: false });
    target.addEventListener("touchend", onTouchEnd as EventListener, { passive: true });
    window.addEventListener("keydown", onKey);
    return () => {
      controls?.stop();
      clearTimeout(settle);
      target.removeEventListener("wheel", onWheel as EventListener);
      target.removeEventListener("scroll", onScroll);
      target.removeEventListener("touchstart", onTouchStart as EventListener);
      target.removeEventListener("touchmove", onTouchMove as EventListener);
      target.removeEventListener("touchend", onTouchEnd as EventListener);
      window.removeEventListener("keydown", onKey);
    };
  }, [stage, scroller, enabled, reduce]);
}
