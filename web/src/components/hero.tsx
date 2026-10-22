"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Check, Plus } from "@phosphor-icons/react";
import type { Film } from "@/lib/types";
import { useFilmOpener } from "./film-provider";
import { library, useLibrary } from "@/lib/library";
import { useSettings } from "@/lib/settings";
import { PopIcon } from "./pop-icon";

const ease = [0.16, 1, 0.3, 1] as const;

export function Hero({ picks }: { picks: Film[] }) {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [swapped, setSwapped] = useState(false); // the title only animates in when the featured film changes, never on first load
  const reduce = useReducedMotion();
  const { open, isOpen } = useFilmOpener();
  const lib = useLibrary();
  const { noAutoplay } = useSettings();
  const hoverTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const film = picks[index];

  useEffect(() => {
    if (paused || isOpen || reduce || noAutoplay || picks.length < 2) return;
    const t = setInterval(() => {
      setSwapped(true);
      setIndex((i) => (i + 1) % picks.length);
    }, 9000);
    return () => clearInterval(t);
  }, [paused, isOpen, reduce, noAutoplay, picks.length]);

  const meta = [film.year || null, film.runtime ? `${film.runtime} min` : null].filter(Boolean).join(" · ");
  const line = film.tagline || film.overview;

  return (
    <section
      id="top"
      className="relative flex min-h-[100dvh] flex-col justify-end overflow-hidden"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
    >
      <AnimatePresence initial={false}>
        <motion.div
          key={film.id}
          className="absolute inset-0"
          initial={{ opacity: 0, scale: reduce ? 1 : 1.04 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: reduce ? 0.2 : 1.1, ease }}
        >
          {film.backdrop && (
            <Image src={film.backdrop} alt="" fill priority sizes="100vw" className="object-cover object-top" />
          )}
        </motion.div>
      </AnimatePresence>

      <div className="absolute inset-0 bg-gradient-to-r from-ground/90 via-ground/35 to-transparent" />
      <div className="absolute inset-x-0 bottom-0 h-[70%] bg-gradient-to-t from-ground via-ground/75 to-transparent" />

      <div className="relative z-10 mx-auto w-full max-w-[1600px] px-10 pb-10 pt-40 lg:px-16">
        <div className="flex items-end justify-between gap-10">
          <motion.div
            key={film.id}
            initial={reduce || !swapped ? false : { opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.7, ease, delay: 0.15 }}
            className="max-w-[640px]"
          >
            {film.logo ? (
              <Image
                src={film.logo}
                alt={film.title}
                width={500}
                height={200}
                priority
                className="h-auto max-h-32 w-auto max-w-[420px] object-contain object-left"
              />
            ) : (
              <h1 className="text-balance text-6xl font-extralight leading-[1.05] tracking-tight lg:text-7xl">
                {film.title}
              </h1>
            )}
            <p className="mt-5 line-clamp-2 max-w-[560px] text-lg font-light leading-relaxed text-white/80">{line}</p>
            <p className="mt-2 text-sm font-normal tabular-nums text-white/55">{meta}</p>
            <div className="mt-7 flex items-center gap-3">
              <button
                type="button"
                onClick={() => open(film)}
                className="rounded-full bg-white px-7 py-3 text-[15px] font-medium text-black transition-transform active:scale-[0.98]"
              >
                Details
              </button>
              <button
                type="button"
                aria-label={lib[film.id]?.saved ? `Remove ${film.title} from watchlist` : `Add ${film.title} to watchlist`}
                aria-pressed={!!lib[film.id]?.saved}
                onClick={() => library.toggleSaved(film)}
                className={`grid size-12 place-items-center rounded-full ring-1 ring-white/15 backdrop-blur-md transition-colors ${
                  lib[film.id]?.saved ? "bg-white text-black" : "bg-white/10 text-white hover:bg-white/20"
                }`}
              >
                <PopIcon on={!!lib[film.id]?.saved}>{lib[film.id]?.saved ? <Check size={20} weight="bold" /> : <Plus size={20} />}</PopIcon>
              </button>
            </div>
          </motion.div>

          <div className="mb-3 flex items-center gap-2" role="tablist" aria-label="Featured films">
            {picks.map((p, i) => (
              <button
                key={p.id}
                type="button"
                role="tab"
                aria-selected={i === index}
                aria-label={p.title}
                onClick={() => {
                  setSwapped(true);
                  setIndex(i);
                }}
                className={`h-1.5 rounded-full transition-all duration-500 ${
                  i === index ? "w-7 bg-white" : "w-1.5 bg-white/40 hover:bg-white/70"
                }`}
              />
            ))}
          </div>
        </div>

        <div className="mt-14">
          <h2 className="mb-4 text-sm font-normal text-white/60">Top picks for you</h2>
          <div className="no-scrollbar -mx-2 flex gap-4 overflow-x-auto px-2 pb-3 pt-1">
            {picks.map((p, i) => (
              <motion.button
                key={p.id}
                type="button"
                onClick={() => open(p, "thumb")}
                onMouseEnter={() => {
                  if (hoverTimer.current) clearTimeout(hoverTimer.current);
                  hoverTimer.current = setTimeout(() => {
                    setSwapped(true);
                    setIndex(i);
                  }, 160);
                }}
                onMouseLeave={() => hoverTimer.current && clearTimeout(hoverTimer.current)}
                onFocus={() => {
                  setSwapped(true);
                  setIndex(i);
                }}
                aria-label={`Open ${p.title}`}
                aria-current={i === index}
                className="group w-[300px] shrink-0 text-left"
              >
                <motion.div
                  layoutId={`thumb-${p.id}`}
                  style={{ borderRadius: 14 }}
                  className={`relative aspect-video overflow-hidden bg-surface transition-[opacity,box-shadow] duration-300 ${
                    i === index ? "ring-2 ring-white" : "opacity-75 ring-1 ring-white/10 group-hover:opacity-100"
                  }`}
                >
                  {(p.thumb ?? p.backdrop) && (
                    <Image
                      src={(p.thumb ?? p.backdrop)!}
                      alt=""
                      fill
                      sizes="300px"
                      className="object-cover transition-transform duration-500 group-hover:scale-105"
                    />
                  )}
                </motion.div>
                <p className="mt-2.5 truncate text-sm font-normal text-white/70">{p.title}</p>
              </motion.button>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
