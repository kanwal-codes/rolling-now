"use client";

import { useEffect, useRef, useState } from "react";
import { AnimatePresence, LayoutGroup, motion, useReducedMotion } from "motion/react";
import { MOODS, type Film, type Home, type MoodKey } from "@/lib/types";
import { PosterCard } from "./poster-card";
import { Reveal, stagger } from "./reveal";

type Tab = "all" | MoodKey;

function Row({ title, films, id }: { title: string; films: Film[]; id?: string }) {
  return (
    <Reveal as="section" id={id} className="scroll-mt-40">
      <h3 className="reveal-item mb-5 text-3xl font-light tracking-tight">{title}</h3>
      <div className="no-scrollbar -mx-2 flex gap-5 overflow-x-auto px-2 pb-4 pt-2">
        {films.map((f, i) => (
          <div key={f.id} className="reveal-item shrink-0" style={stagger(i + 1)}>
            <PosterCard film={f} />
          </div>
        ))}
      </div>
    </Reveal>
  );
}

/** What is popular this week: its own row above the mood browser, so it is always there whichever mood is open. */
export function Trending({ films }: { films: Film[] }) {
  if (!films.length) return null;
  return (
    <div className="mx-auto w-full max-w-[1600px] px-10 pt-16 lg:px-16">
      <Row id="trending" title="Trending this week" films={films} />
    </div>
  );
}

export function Catalogue({ home }: { home: Home }) {
  const [tab, setTab] = useState<Tab>("all");
  const reduce = useReducedMotion();
  const tabs: { key: Tab; label: string }[] = [{ key: "all", label: "All" }, ...MOODS.map((m) => ({ key: m.key, label: m.label }))];
  const active = MOODS.find((m) => m.key === tab);
  const sentinel = useRef<HTMLDivElement>(null);

  // While the mood tabs are pinned to the top, the floating nav hides (see pill-nav.tsx).
  useEffect(() => {
    const el = sentinel.current;
    if (!el) return;
    const root = document.documentElement;
    // The huge bottom margin makes "below the viewport" count as intersecting,
    // so the sentinel only reads as not intersecting once it has scrolled off the top.
    const io = new IntersectionObserver(
      (entries) => {
        const e = entries[entries.length - 1];
        root.dataset.tabsStuck = String(!e.isIntersecting);
      },
      { rootMargin: "0px 0px 100000px 0px" },
    );
    io.observe(el);
    return () => {
      io.disconnect();
      delete root.dataset.tabsStuck;
    };
  }, []);

  return (
    <div id="browse" className="relative mx-auto scroll-mt-4 w-full max-w-[1600px] px-10 pb-24 pt-20 lg:px-16">
      <h2 className="text-5xl font-extralight tracking-tight">Browse by mood</h2>

      <div ref={sentinel} aria-hidden="true" className="mt-8 h-px" />
      <div className="sticky top-0 z-40 -mx-10 bg-ground/90 px-10 py-4 backdrop-blur-xl lg:-mx-16 lg:px-16">
        <LayoutGroup id="mood-tabs">
          <div role="tablist" aria-label="Mood" className="no-scrollbar flex gap-2 overflow-x-auto">
            {tabs.map((t) => (
              <button
                key={t.key}
                type="button"
                role="tab"
                aria-selected={tab === t.key}
                onClick={() => setTab(t.key)}
                className={`relative shrink-0 rounded-full px-5 py-2.5 text-[15px] transition-colors ${
                  tab === t.key ? "text-black" : "text-white/70 hover:text-white"
                }`}
              >
                {tab === t.key && (
                  <motion.span
                    layoutId="mood-pill"
                    className="absolute inset-0 rounded-full bg-white"
                    transition={reduce ? { duration: 0 } : { type: "spring", stiffness: 380, damping: 34 }}
                  />
                )}
                <span className="relative">{t.label}</span>
              </button>
            ))}
          </div>
        </LayoutGroup>
      </div>

      <AnimatePresence mode="wait">
        <motion.div
          key={tab}
          initial={reduce ? false : { opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
          className="mt-10"
        >
          {active ? (
            <div className="grid grid-cols-[repeat(auto-fill,minmax(176px,1fr))] gap-x-5 gap-y-10">
              {home.moods[active.key].map((f) => (
                <PosterCard key={f.id} film={f} width={176} />
              ))}
            </div>
          ) : (
            <div className="flex flex-col gap-14">
              {MOODS.map((m) => (
                <Row key={m.key} title={`${m.label} picks`} films={home.moods[m.key]} />
              ))}
            </div>
          )}
        </motion.div>
      </AnimatePresence>

      {home.source === "sample" && (
        <p className="mt-20 max-w-xl text-sm font-light text-white/45">
          Showing public-domain sample films. Add TMDB_READ_TOKEN to web/.env.local to load current titles.
        </p>
      )}
    </div>
  );
}
