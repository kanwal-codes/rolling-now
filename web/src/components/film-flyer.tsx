"use client";

import { useEffect, useRef } from "react";
import { animate, motion, useMotionValue, useTransform } from "motion/react";
import type { Rect } from "@/lib/fly";

const OPEN = { duration: 0.95, ease: [0.32, 0.72, 0, 1] } as const;
const CLOSE = { duration: 0.8, ease: [0.32, 0.72, 0, 1] } as const;

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const ramp = (t: number, from: number, to: number) => Math.min(1, Math.max(0, (t - from) / (to - from)));

/**
 * The picture that travels between a card and the film page. One number (0 = the card, 1 = the whole screen) drives its box, corners and which
 * image shows, so growing and shrinking are the same motion played forwards and backwards. It starts as the card's poster and turns into the film's wide picture on the way.
 */
export function Flyer({
  from,
  poster,
  backdrop,
  dir,
  hold,
  onDone,
}: {
  from: Rect;
  poster: string | null;
  backdrop: string | null;
  dir: "open" | "close";
  hold: () => Promise<void>; // resolves once the film page's own picture is ready, so the hand-over never shows a gap
  onDone: (dir: "open" | "close") => void;
}) {
  const p = useMotionValue(dir === "open" ? 0 : 1);
  const fade = useMotionValue(1);
  const box = useRef(from);
  const done = useRef(onDone);
  useEffect(() => {
    box.current = from;
    done.current = onDone;
  });

  const left = useTransform(p, (t) => lerp(box.current.x, 0, t));
  const top = useTransform(p, (t) => lerp(box.current.y, 0, t));
  const width = useTransform(p, (t) => lerp(box.current.w, window.innerWidth, t));
  const height = useTransform(p, (t) => lerp(box.current.h, window.innerHeight, t));
  const radius = useTransform(p, (t) => lerp(14, 0, ramp(t, 0, 0.85)));
  const shadow = useTransform(p, (t) => `0 ${lerp(34, 0, t)}px ${lerp(90, 0, t)}px rgba(0,0,0,${0.6 * (1 - t)})`);
  const posterOpacity = useTransform(p, (t) => (backdrop ? 1 - ramp(t, 0.35, 0.85) : 1));
  const backdropOpacity = useTransform(p, (t) => ramp(t, 0.3, 0.8));
  const veil = useTransform(p, (t) => ramp(t, 0.5, 1));

  useEffect(() => {
    let live = true;
    (async () => {
      fade.set(1);
      await animate(p, dir === "open" ? 1 : 0, dir === "open" ? OPEN : CLOSE);
      if (!live) return;
      if (dir === "open") {
        await Promise.race([hold(), new Promise((r) => setTimeout(r, 1500))]);
        if (!live) return;
        await animate(fade, 0, { duration: 0.5, ease: "easeOut" });
      }
      if (live) done.current(dir);
    })();
    return () => {
      live = false;
    };
  }, [dir, p, fade, hold]);

  return (
    <motion.div
      aria-hidden="true"
      className="pointer-events-none fixed z-[80] overflow-hidden bg-surface"
      style={{ left, top, width, height, borderRadius: radius, boxShadow: shadow, opacity: fade }}
    >
      {poster && <motion.img src={poster} alt="" className="absolute inset-0 size-full object-cover object-top" style={{ opacity: posterOpacity }} />}
      {backdrop && <motion.img src={backdrop} alt="" className="absolute inset-0 size-full object-cover object-top" style={{ opacity: backdropOpacity }} />}
      <motion.div className="absolute inset-0 bg-gradient-to-r from-ground/85 via-ground/25 to-transparent" style={{ opacity: veil }} />
    </motion.div>
  );
}
