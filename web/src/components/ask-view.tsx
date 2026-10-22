"use client";

import Image from "next/image";
import { useEffect, useRef, useState, useTransition } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { ArrowUp, BookmarkSimple, Check, Clock, Heart, X } from "@phosphor-icons/react";
import { askCriteria, askMessage } from "@/app/actions";
import { emptyCriteria, uiMoods, type AskError, type AskResponse, type AskResult, type Criteria } from "@/lib/ask-types";
import { library, useLibrary } from "@/lib/library";
import { flyFrom, preloadFilm } from "@/lib/fly";
import { useFilmOpener } from "./film-provider";
import { PopIcon } from "./pop-icon";

const ease = [0.16, 1, 0.3, 1] as const;
const suggestions = ["Something cozy and short", "A romance, nothing sad", "Funny, under 90 minutes", "Surprise me"];

type Turn = { from: "me" | "app"; text: string };

function Chip({ label, onRemove }: { label: string; onRemove: () => void }) {
  return (
    <button
      type="button"
      onClick={onRemove}
      aria-label={`Remove ${label}`}
      className="flex items-center gap-2 rounded-full py-2 pl-4 pr-3 text-sm text-white/90 ring-1 ring-white/20 transition-colors hover:bg-white/10"
    >
      {label}
      <X size={14} />
    </button>
  );
}

function Row({ r, onHide, index }: { r: AskResult; onHide: () => void; index: number }) {
  const { open } = useFilmOpener();
  const poster = useRef<HTMLButtonElement>(null);
  const entry = useLibrary()[r.film.id];
  const reduce = useReducedMotion();
  const icon = "grid size-11 place-items-center rounded-full ring-1 ring-white/20 transition-colors hover:bg-white/10";
  const on = "!bg-white !text-black ring-0";
  const meta = [r.film.year || null, r.film.runtime ? `${r.film.runtime} min` : null].filter(Boolean).join(" · ");
  return (
    <motion.li
      layout={!reduce}
      initial={reduce ? false : { opacity: 0, y: 18 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, height: 0, marginBottom: 0 }}
      transition={{ duration: 0.55, ease, delay: index * 0.06 }}
      className="flex gap-7 border-b border-white/10 py-8 first:pt-0"
    >
      <button ref={poster} type="button" onClick={() => open(r.film, flyFrom(poster.current))} onPointerEnter={() => preloadFilm(r.film)} aria-label={`Open ${r.film.title}`} className="group shrink-0">
        <div data-fly className="relative aspect-[2/3] w-[112px] overflow-hidden rounded-[10px] bg-surface ring-1 ring-white/10 group-hover:ring-2 group-hover:ring-white">
          {r.film.poster && <Image src={r.film.poster} alt="" fill sizes="112px" className="object-cover object-top" />}
        </div>
      </button>
      <div className="min-w-0 flex-1">
        <button type="button" onClick={() => open(r.film, flyFrom(poster.current))} onPointerEnter={() => preloadFilm(r.film)} className="text-left">
          <h3 className="text-3xl font-light tracking-tight hover:underline hover:decoration-white/30 hover:underline-offset-4">{r.film.title}</h3>
        </button>
        <p className="mt-1 text-sm font-light tabular-nums text-white/55">{meta}</p>
        <p className="mt-4 max-w-[52ch] text-base font-light leading-relaxed text-white/85">{r.explanation}</p>
        <div className="mt-6 flex items-center gap-2">
          <button type="button" aria-label="Loved it" title="Loved it" aria-pressed={entry?.rating === "love"} onClick={() => library.setRating(r.film, "love", { moods: uiMoods(r.moods) })} className={`${icon} ${entry?.rating === "love" ? on : ""}`}>
            <PopIcon on={entry?.rating === "love"}><Heart size={20} weight={entry?.rating === "love" ? "fill" : "regular"} /></PopIcon>
          </button>
          <button type="button" aria-label="Not for me" title="Not for me" aria-pressed={entry?.rating === "pass"} onClick={() => { library.setRating(r.film, "pass", { moods: uiMoods(r.moods) }); onHide(); }} className={`${icon} ${entry?.rating === "pass" ? on : ""}`}>
            <X size={20} />
          </button>
          <button type="button" aria-label="Not right now" title="Not right now: hide for this session only" onClick={onHide} className={icon}>
            <Clock size={20} />
          </button>
          <button type="button" aria-label="Watchlist" title="Watchlist" aria-pressed={!!entry?.saved} onClick={() => library.toggleSaved(r.film, { moods: uiMoods(r.moods) })} className={`${icon} ml-2 ${entry?.saved ? on : ""}`}>
            <PopIcon on={!!entry?.saved}>{entry?.saved ? <Check size={20} weight="bold" /> : <BookmarkSimple size={20} />}</PopIcon>
          </button>
        </div>
      </div>
    </motion.li>
  );
}

export function AskView() {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [criteria, setCriteria] = useState<Criteria>(emptyCriteria);
  const [results, setResults] = useState<AskResult[]>([]);
  const [hidden, setHidden] = useState<string[]>([]);
  const [text, setText] = useState("");
  const [pending, start] = useTransition();
  const input = useRef<HTMLInputElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();

  const apply = (res: AskResponse | AskError) => {
    if ("error" in res) {
      setTurns((t) => [...t, { from: "app", text: res.error }]);
      return;
    }
    setCriteria(res.criteria);
    setResults(res.results);
    setHidden([]);
    setTurns((t) => [...t, { from: "app", text: res.reply }, ...res.notes.map((n) => ({ from: "app" as const, text: n }))]);
  };

  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: "smooth" });
  }, [turns.length]);

  const send = (message: string) => {
    const m = message.trim();
    if (!m || pending) return;
    setTurns((t) => [...t, { from: "me", text: m }]);
    setText("");
    start(async () => apply(await askMessage(m, started ? criteria : null, hidden)));
  };

  const rerun = (next: Criteria) => start(async () => apply(await askCriteria(next, hidden)));

  const hours = (m: number) => (m >= 120 && m % 60 === 0 ? `${m / 60} hours` : `${m} min`);
  const cap = (x: string) => x.charAt(0).toUpperCase() + x.slice(1);
  const chips: { label: string; remove: () => void }[] = [
    ...criteria.languages.map((l) => ({ label: l === "hi" ? "Hindi" : "English", remove: () => rerun({ ...criteria, languages: criteria.languages.filter((x) => x !== l) }) })),
    ...criteria.genresInclude.map((g) => ({ label: g, remove: () => rerun({ ...criteria, genresInclude: criteria.genresInclude.filter((x) => x !== g) }) })),
    ...criteria.genresExclude.map((g) => ({ label: `Not ${g.toLowerCase()}`, remove: () => rerun({ ...criteria, genresExclude: criteria.genresExclude.filter((x) => x !== g) }) })),
    ...criteria.moods.map((m) => ({ label: cap(m), remove: () => rerun({ ...criteria, moods: criteria.moods.filter((x) => x !== m) }) })),
    ...criteria.people.map((p) => ({ label: p, remove: () => rerun({ ...criteria, people: criteria.people.filter((x) => x !== p) }) })),
    ...(criteria.similarToTitle ? [{ label: `Like ${criteria.similarToTitle}`, remove: () => rerun({ ...criteria, similarToTitle: null, intentType: "search" }) }] : []),
    ...(criteria.runtimeMax ? [{ label: `Under ${hours(criteria.runtimeMax)}`, remove: () => rerun({ ...criteria, runtimeMax: null }) }] : []),
    ...(criteria.runtimeMin ? [{ label: `Over ${hours(criteria.runtimeMin)}`, remove: () => rerun({ ...criteria, runtimeMin: null }) }] : []),
    ...(criteria.yearMin ? [{ label: `Since ${criteria.yearMin}`, remove: () => rerun({ ...criteria, yearMin: null }) }] : []),
    ...(criteria.yearMax ? [{ label: `Up to ${criteria.yearMax}`, remove: () => rerun({ ...criteria, yearMax: null }) }] : []),
    ...(criteria.certificationMax ? [{ label: `Rated ${criteria.certificationMax} or lower`, remove: () => rerun({ ...criteria, certificationMax: null }) }] : []),
    ...(criteria.avoidText ? [{ label: `Avoiding: ${criteria.avoidText}`, remove: () => rerun({ ...criteria, avoidText: null, emotionalIntensityMax: null, suspenseMax: null }) }] : []),
  ];

  const visible = results.filter((r) => !hidden.includes(r.film.id));
  const started = turns.length > 0;

  return (
    <main className="mx-auto grid h-[100dvh] max-w-[1600px] grid-cols-[minmax(0,460px)_minmax(0,1fr)] gap-16 px-10 pb-10 pt-32 lg:px-16">
      <section className="flex min-h-0 flex-col">
        <div ref={scroller} className="no-scrollbar min-h-0 flex-1 overflow-y-auto pb-6">
          {!started ? (
            <div className="pt-6">
              <h1 className="text-balance text-5xl font-extralight leading-[1.08] tracking-tight">What are you in the mood for?</h1>
              <p className="mt-5 max-w-[34ch] text-lg font-light text-white/60">Describe the night in your own words. Mood, length, language, anything.</p>
              <ul className="mt-10 flex flex-col gap-2">
                {suggestions.map((s) => (
                  <li key={s}>
                    <button type="button" onClick={() => send(s)} className="w-full rounded-2xl px-5 py-4 text-left text-base font-light text-white/80 ring-1 ring-white/10 transition-colors hover:bg-white/[0.06] hover:text-white">
                      {s}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <div className="flex flex-col gap-6 pt-2">
              {turns.map((t, i) =>
                t.from === "me" ? (
                  <motion.p key={i} initial={reduce ? false : { opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4, ease }} className="ml-auto max-w-[85%] rounded-3xl rounded-br-lg bg-white/10 px-5 py-3.5 text-base text-white">
                    {t.text}
                  </motion.p>
                ) : (
                  <motion.p key={i} initial={reduce ? false : { opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4, ease }} className="max-w-[90%] text-base font-light leading-relaxed text-white/85">
                    {t.text}
                  </motion.p>
                ),
              )}
              {pending && <p className="text-sm font-light text-white/45">Finding films...</p>}
              {chips.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {chips.map((c) => (
                    <Chip key={c.label} label={c.label} onRemove={c.remove} />
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            send(text);
          }}
          className="flex items-center gap-2 rounded-full bg-white/[0.08] p-2 pl-6 ring-1 ring-white/15 transition-shadow focus-within:ring-2 focus-within:ring-white/70"
        >
          <label htmlFor="ask-input" className="sr-only">
            Describe what you want to watch
          </label>
          <input
            id="ask-input"
            ref={input}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={started ? "Make it funnier, shorter, newer..." : "or describe the night"}
            className="min-w-0 flex-1 bg-transparent text-base text-white outline-none placeholder:text-white/45"
            autoComplete="off"
          />
          <button type="submit" aria-label="Send" disabled={!text.trim() || pending} className="grid size-11 place-items-center rounded-full bg-white text-black transition-opacity disabled:bg-white/15 disabled:text-white/50">
            <ArrowUp size={20} weight="bold" />
          </button>
        </form>
      </section>

      <section className="no-scrollbar min-h-0 overflow-y-auto pb-10 pr-2">
        {visible.length > 0 ? (
          <ul className="max-w-[760px]">
            <AnimatePresence initial={false}>
              {visible.map((r, i) => (
                <Row key={r.film.id} r={r} index={i} onHide={() => setHidden((h) => [...h, r.film.id])} />
              ))}
            </AnimatePresence>
          </ul>
        ) : (
          <div className="flex h-full items-center">
            <p className="max-w-[18ch] text-balance text-5xl font-extralight leading-[1.1] tracking-tight text-white/25">
              {started && !pending ? "Nothing here yet. Try loosening a filter." : "Your picks will show up here."}
            </p>
          </div>
        )}
      </section>
    </main>
  );
}
