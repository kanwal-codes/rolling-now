"use client";

import { useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import { CaretRight } from "@phosphor-icons/react";
import type { AwardFilm, AwardShelf, FilmAwards } from "@/lib/types";
import { EASE } from "@/lib/motion";
import { Sheet } from "./cast-sheet";
import { Art, FilmButton, Rail, Section } from "./home-cards";
import { Chips } from "./timely";

// Only Oscar numbers are totals. Every other award is named, never counted: the lists it comes from have gaps.
const SINGULAR: Record<string, string> = { BAFTA: "BAFTA", "Golden Globes": "Golden Globe", Filmfare: "Filmfare", "National Film Awards, India": "National Film Award", Cannes: "Cannes" };
const oscars = (n: number) => (n === 1 ? "Oscar" : "Oscars");
const alsoWon = (bodies: string[]) => (bodies.length ? `also ${bodies.map((b) => SINGULAR[b] ?? b).join(", ")} winner` : "");

/** One line for a film's awards, led by the weightiest. */
function summary(a: FilmAwards): { number: number | null; title: string; detail: string } {
  if (a.oscars) {
    const { count, nominations, bestPicture, categories } = a.oscars;
    const first = bestPicture ? "Including Best Picture" : categories.slice(0, 2).join(", ") || (nominations ? `From ${nominations} nominations` : "");
    return { number: count, title: count ? `Won ${count} ${oscars(count)}` : "Oscar winner", detail: [first, alsoWon(a.others.map((o) => o.body))].filter(Boolean).join(" · ") };
  }
  const [lead, ...rest] = [...a.others].sort((x, y) => y.categories.length - x.categories.length);
  if (lead) return { number: null, title: `${SINGULAR[lead.body] ?? lead.body} winner`, detail: [lead.categories.slice(0, 2).join(", "), alsoWon(rest.map((o) => o.body))].filter(Boolean).join(" · ") };
  return { number: null, title: "Oscar nominee", detail: a.nominated.slice(0, 2).join(", ") };
}

function Group({ title, line, names }: { title: string; line?: string; names: string[] }) {
  return (
    <section className="mt-10 first:mt-0">
      <h3 className="text-lg text-white/90">{title}</h3>
      {line && <p className="mt-1 text-sm font-light text-white/55">{line}</p>}
      <ul className="mt-3 grid gap-x-10 sm:grid-cols-2">
        {names.map((n) => (
          <li key={n} className="border-t border-white/10 py-2.5 text-[15px] font-light text-white/85">
            {n}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** On a film's first screen: the awards in a line, and the full list a tap away. It arrives with the film's details, so it opens its own space gently. */
export function AwardsLine({ film, awards }: { film: string; awards: FilmAwards }) {
  const [open, setOpen] = useState(false);
  const reduce = useReducedMotion();
  const s = summary(awards);
  const o = awards.oscars;
  const total = o?.count ? [`Won ${o.count} ${oscars(o.count)}`, o.nominations ? `from ${o.nominations} nominations` : ""].join(" ").trim() : undefined;
  const named = o?.categories.length ?? 0;
  const missing = !o?.count || named >= o.count ? "" : named === 0 ? ". The categories are not listed here" : `. ${named} of the ${o.count} categories ${named === 1 ? "is" : "are"} named here`;
  return (
    <motion.div initial={reduce ? false : { height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} transition={{ duration: 0.5, ease: EASE }}>
      <button type="button" aria-haspopup="dialog" onClick={() => setOpen(true)} className="group mt-6 flex min-h-14 max-w-full items-center gap-4 text-left">
        {s.number !== null && <span className="border-r border-white/25 pr-4 text-5xl font-extralight leading-none tabular-nums">{s.number}</span>}
        <span className="min-w-0">
          <span className="flex items-center gap-1.5 text-lg leading-snug text-white">
            {s.title}
            <CaretRight size={14} weight="bold" aria-hidden="true" className="text-white/60 transition-[translate] group-hover:translate-x-1" />
          </span>
          <span className="line-clamp-2 text-sm font-light text-white/75 group-hover:text-white">{s.detail}</span>
        </span>
      </button>
      <Sheet open={open} kicker={film} title="Awards" label={`Awards of ${film}`} onClose={() => setOpen(false)}>
        {o && <Group title="Oscars" line={total && total + missing} names={o.categories} />}
        {awards.others.map((b) => (
          <Group key={b.body} title={b.body} names={b.categories} />
        ))}
        {awards.nominated.length > 0 && <Group title="Oscar nominations" names={awards.nominated} />}
        <p className="mt-10 text-sm font-light text-white/45">Oscar totals are from Wikipedia. Category names and other awards are from Wikidata and can be incomplete.</p>
      </Sheet>
    </motion.div>
  );
}

function AwardCard({ film, indian }: { film: AwardFilm; indian: boolean }) {
  const a = film.awards;
  const home = a.others.find((o) => o.body === "Filmfare") ?? a.others.find((o) => o.body.startsWith("National"));
  const count = indian ? null : (a.oscars?.count ?? null);
  const word = indian ? `${SINGULAR[home?.body ?? ""] ?? "Award"} winner` : "Oscar winner";
  const tag = indian ? (home?.categories.includes("Best Film") ? "Best Film" : "") : a.oscars?.bestPicture ? "Best Picture" : "";
  const names = (indian ? (home?.categories ?? []) : (a.oscars?.categories ?? [])).filter((c) => c !== tag).slice(0, 2);
  return (
    <FilmButton film={film} label={`${film.title}, ${count ? `${count} ${oscars(count)}` : word}`} className="w-[264px] shrink-0 transition-[translate] duration-[250ms] hover:-translate-y-1 md:w-[340px]">
      <div className="relative">
        <Art src={film.thumb ?? film.backdrop ?? film.poster} sizes="340px" className="relative aspect-[16/10] rounded-[14px]" />
        <span className="pointer-events-none absolute inset-0 rounded-[14px] bg-gradient-to-tr from-black/85 via-black/25 via-55% to-transparent" />
        {tag && <span className="pointer-events-none absolute left-3 top-3 rounded-full bg-white px-2.5 py-0.5 text-xs font-medium text-black">{tag}</span>}
        <span className="pointer-events-none absolute bottom-3.5 left-4 right-4 flex items-end gap-2.5 [text-shadow:0_2px_18px_rgb(0_0_0/0.6)]">
          {count ? (
            <>
              <span className="text-[72px] font-extralight leading-[0.78] tracking-[-0.05em] tabular-nums md:text-[96px]">{count}</span>
              <span className="text-[15px] leading-none text-white/90">{oscars(count)}</span>
            </>
          ) : (
            <span className="text-[26px] font-extralight leading-tight tracking-tight md:text-[32px]">{word}</span>
          )}
        </span>
      </div>
      <p className="mt-2.5 truncate text-[15px] font-normal text-white/90">{film.title}</p>
      <p className="truncate text-[13px] font-light text-white/50">{[film.year || null, names.join(", ")].filter(Boolean).join(" · ")}</p>
    </FilmButton>
  );
}

/** Discover: award winners, in three lists. */
export function AwardWinners({ awards }: { awards: AwardShelf }) {
  const sets = [
    { key: "latest", label: `${awards.ceremony} Oscars`, hint: `The winners at the ${awards.ceremony} ceremony, the most awarded first.`, films: awards.latest },
    { key: "most", label: "Most Oscars", hint: "The films that took home the most Oscars.", films: awards.most },
    { key: "hindi", label: "Hindi", hint: "Hindi films with a Filmfare or National Film Award.", films: awards.hindi },
  ].filter((s) => s.films.length);
  const [chosen, setChosen] = useState(sets[0]?.key);
  const set = sets.find((s) => s.key === chosen) ?? sets[0];
  if (!set) return null;
  return (
    <Section title="Award winners" hint={set.hint} action={sets.length > 1 ? <Chips label="Award list" options={sets.map((s) => [s.key, s.label] as [string, string])} value={set.key} onPick={setChosen} /> : undefined}>
      <Rail key={set.key} className="page-in">
        {set.films.map((f) => (
          <AwardCard key={f.id} film={f} indian={set.key === "hindi"} />
        ))}
      </Rail>
    </Section>
  );
}
