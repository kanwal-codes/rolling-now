"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { ArrowUp } from "@phosphor-icons/react";
import { useFilmOpener } from "./film-provider";
import { SPRING } from "@/lib/motion";

/** A round button that appears once you are well down a page and takes you back to the top. */
export function BackToTop() {
  const reduce = useReducedMotion();
  const { isOpen } = useFilmOpener();
  const [away, setAway] = useState(false);
  useEffect(() => {
    const on = () => setAway(window.scrollY > window.innerHeight * 1.2);
    on();
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, []);
  return (
    <AnimatePresence>
      {away && !isOpen && (
        <motion.button
          type="button"
          aria-label="Back to top"
          onClick={() => window.scrollTo({ top: 0, behavior: reduce ? "auto" : "smooth" })}
          initial={reduce ? { opacity: 0 } : { opacity: 0, y: 20, scale: 0.8 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={reduce ? { opacity: 0 } : { opacity: 0, y: 20, scale: 0.8 }}
          transition={SPRING}
          className="fixed bottom-[calc(5rem+env(safe-area-inset-bottom))] right-4 z-50 md:bottom-6 grid size-12 place-items-center rounded-full bg-black/40 text-white ring-1 ring-white/15 backdrop-blur-xl hover:bg-white hover:text-black md:right-10"
        >
          <ArrowUp size={20} weight="bold" />
        </motion.button>
      )}
    </AnimatePresence>
  );
}
