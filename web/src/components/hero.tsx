"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import type { Film } from "@/lib/types";
import { useSettings } from "@/lib/settings";
import { useFilmOpener } from "./film-provider";

const ease = [0.16, 1, 0.3, 1] as const;
// Plain Search links, so tapping one costs no AI call.
const finds = [
  ["Something cozy", "/search?mood=cozy"],
  ["Edge of your seat", "/search?mood=tense"],
  ["Under 90 minutes", "/search?runtime=90"],
  ["From the 90s", "/search?decade=1990"],
];
const chip = "flex min-h-11 shrink-0 items-center rounded-full bg-white/[0.06] px-5 text-[15px] text-white/85 ring-1 ring-white/10 backdrop-blur-md transition-colors hover:bg-white/[0.14] hover:text-white";

/** The first screen: say what you feel like, over pictures of the films people are talking about. */
export function Hero({ picks, surprise }: { picks: Film[]; surprise: Film[] }) {
  const [index, setIndex] = useState(0);
  const [held, setHeld] = useState(false); // the pictures stop changing once someone picks one or starts typing
  const [text, setText] = useState("");
  const reduce = useReducedMotion();
  const router = useRouter();
  const { open, isOpen } = useFilmOpener();
  const { noAutoplay, reduceMotion } = useSettings();
  const film = picks[index] ?? picks[0];

  useEffect(() => {
    if (held || isOpen || reduce || reduceMotion || noAutoplay || picks.length < 2) return;
    const t = setInterval(() => {
      if (window.scrollY < window.innerHeight / 2) setIndex((i) => (i + 1) % picks.length);
    }, 9000);
    return () => clearInterval(t);
  }, [held, isOpen, reduce, reduceMotion, noAutoplay, picks.length]);

  return (
    <section id="top" className="relative flex min-h-[max(540px,80svh)] flex-col items-center justify-center overflow-hidden px-4 pb-28 pt-20 text-center md:min-h-[max(580px,84svh)] md:px-10 md:pb-24 md:pt-28">
      <AnimatePresence initial={false}>
        {film?.backdrop && (
          <motion.div key={film.id} className="absolute inset-0" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: reduce ? 0.2 : 1, ease }}>
            <Image src={film.backdrop} alt="" fill loading="eager" fetchPriority="high" sizes="100vw" className="object-cover object-top" />
          </motion.div>
        )}
      </AnimatePresence>
      <div className="absolute inset-0 bg-gradient-to-b from-ground/65 via-ground/55 via-45% to-ground" />

      <h1 className="relative max-w-[14ch] text-balance text-[clamp(38px,5.4vw,76px)] font-extralight leading-[1.04] tracking-tight">What do you feel like watching?</h1>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const q = text.trim();
          setText("");
          router.push(q ? `/ask?q=${encodeURIComponent(q)}` : "/ask");
        }}
        className="relative mt-8 flex w-full max-w-[680px] items-center gap-2 rounded-full bg-black/40 p-2 ring-1 ring-white/15 backdrop-blur-xl transition-shadow focus-within:ring-2 focus-within:ring-white/80"
      >
        <label htmlFor="hero-ask" className="sr-only">
          Describe what you want to watch
        </label>
        <input
          id="hero-ask"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onFocus={() => setHeld(true)}
          placeholder="A warm film after a long day"
          autoComplete="off"
          maxLength={400}
          className="min-w-0 flex-1 bg-transparent px-3 text-base text-white outline-none placeholder:text-white/65 md:px-5 md:text-[17px]"
        />
        <button type="submit" className="min-h-12 shrink-0 rounded-full bg-white px-6 text-[15px] font-medium text-black transition-transform active:scale-[0.98] md:px-8">
          Ask
        </button>
      </form>
      <div className="no-scrollbar relative mt-3 flex w-full max-w-[840px] gap-2.5 overflow-x-auto p-1 md:flex-wrap md:justify-center">
        {finds.map(([label, href]) => (
          <Link key={href} href={href} className={chip}>
            {label}
          </Link>
        ))}
        {surprise.length > 0 && (
          <button type="button" onClick={() => open(surprise[Math.floor(Math.random() * surprise.length)])} className={chip}>
            Surprise me
          </button>
        )}
      </div>

      {film && (
        <div className="absolute inset-x-4 bottom-5 flex items-center justify-between gap-4 text-left md:inset-x-10 md:bottom-7 lg:inset-x-16">
          <button type="button" onClick={() => open(film)} className="group min-h-11 min-w-0 text-left">
            <span className="block truncate text-[15px] text-white/90 group-hover:underline group-hover:underline-offset-4">{film.title}</span>
            <span className="block text-[13px] font-light tabular-nums text-white/60">{["Featured", film.year || null, film.runtime ? `${film.runtime} min` : null, "Details"].filter(Boolean).join(" · ")}</span>
          </button>
          {picks.length > 1 && (
            <div role="group" aria-label="Featured films" className="hidden gap-0.5 md:flex">
              {picks.map((p, i) => (
                <button
                  key={p.id}
                  type="button"
                  aria-pressed={i === index}
                  aria-label={p.title}
                  onClick={() => {
                    setHeld(true);
                    setIndex(i);
                  }}
                  className="group grid h-11 w-6 place-items-center"
                >
                  <span className={`h-1.5 rounded-full transition-all duration-300 ${i === index ? "w-[22px] bg-white" : "w-1.5 bg-white/40 group-hover:bg-white/70"}`} />
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
