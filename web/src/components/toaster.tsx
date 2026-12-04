"use client";

import Image from "next/image";
import { useEffect, useRef } from "react";
import { AnimatePresence, animate, motion, useMotionValue, useReducedMotion } from "motion/react";
import { X } from "@phosphor-icons/react";
import { dismiss, useToasts, type Toast } from "@/lib/toast";
import { EASE } from "@/lib/motion";

const LIFE = 4; // seconds on screen

function Item({ t, reduce }: { t: Toast; reduce: boolean | null }) {
  const left = useMotionValue(1);
  const timer = useRef<ReturnType<typeof animate> | null>(null);

  // The thin line is the clock: it runs down while the toast waits and stops while it is hovered, focused or being dragged.
  useEffect(() => {
    timer.current = animate(left, 0, { duration: LIFE, ease: "linear", onComplete: () => dismiss(t.id) });
    return () => timer.current?.stop();
  }, [t.id, left]);
  const hold = () => timer.current?.pause();
  const resume = () => timer.current?.play();

  return (
    <motion.li
      layout={!reduce}
      role="status"
      initial={reduce ? { opacity: 0 } : { opacity: 0, y: 28, scale: 0.96, filter: "blur(8px)" }}
      animate={{ opacity: 1, y: 0, scale: 1, filter: "blur(0px)" }}
      exit={reduce ? { opacity: 0 } : { opacity: 0, y: 16, scale: 0.97, filter: "blur(6px)", transition: { duration: 0.28 } }}
      transition={{ duration: 0.45, ease: EASE }}
      drag={reduce ? false : "y"}
      dragConstraints={{ top: 0, bottom: 0 }}
      dragElastic={{ top: 0.05, bottom: 0.6 }}
      onDragStart={hold}
      onDragEnd={(_, i) => (i.offset.y > 36 || i.velocity.y > 400 ? dismiss(t.id) : resume())}
      onPointerEnter={hold}
      onPointerLeave={resume}
      onFocus={hold}
      onBlur={resume}
      className="pointer-events-auto relative flex min-w-[320px] max-w-[min(480px,calc(100vw-32px))] touch-none items-center gap-3 overflow-hidden rounded-full bg-black/55 py-2.5 pl-2.5 pr-2.5 text-white shadow-[0_18px_50px_rgba(0,0,0,0.55)] ring-1 ring-white/15 backdrop-blur-2xl"
    >
      {t.thumb ? (
        <span className="relative block size-11 shrink-0 overflow-hidden rounded-full bg-surface">
          <Image src={t.thumb} alt="" fill sizes="44px" className="object-cover" />
        </span>
      ) : null}
      <span className="min-w-0 flex-1 pl-1">
        <span className="block truncate text-[15px] font-normal">{t.text}</span>
        {t.sub && <span className="block truncate text-sm font-light text-white/55">{t.sub}</span>}
      </span>
      {t.undo && (
        <button
          type="button"
          onClick={() => {
            t.undo?.();
            dismiss(t.id);
          }}
          className="shrink-0 rounded-full px-4 py-2 text-[15px] font-medium text-white ring-1 ring-white/25 hover:bg-white/15"
        >
          Undo
        </button>
      )}
      <button type="button" aria-label="Dismiss" onClick={() => dismiss(t.id)} className="grid size-9 shrink-0 place-items-center rounded-full text-white/65 hover:bg-white/10 hover:text-white">
        <X size={16} weight="bold" />
      </button>
      <motion.span aria-hidden="true" style={{ scaleX: left }} className="absolute inset-x-0 bottom-0 h-px origin-left bg-white/60" />
    </motion.li>
  );
}

/** Notifications rise from the bottom centre, up to three at once. Mounted once in the root layout, so a film opened by its own link has them too. */
export function Toaster() {
  const list = useToasts();
  const reduce = useReducedMotion();
  return (
    <ul aria-label="Notifications" className="pointer-events-none fixed inset-x-0 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-[90] md:bottom-6 flex flex-col items-center gap-2 px-4">
      <AnimatePresence initial={false} mode="popLayout">
        {list.map((t) => (
          <Item key={t.id} t={t} reduce={reduce} />
        ))}
      </AnimatePresence>
    </ul>
  );
}
