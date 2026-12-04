"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { usePathname, useRouter } from "next/navigation";
import { MagnifyingGlass, SlidersHorizontal, X } from "@phosphor-icons/react";
import { MOODS, type Film } from "@/lib/types";
import type { SearchParams } from "@/lib/search";
import { useSettings } from "@/lib/settings";
import { useWide } from "@/lib/use-wide";
import { useDismiss } from "@/lib/use-dismiss";
import Image from "next/image";
import Link from "next/link";
import type { PersonHit } from "@/app/actions";
import { PosterCard } from "./poster-card";
import { Sheet } from "./cast-sheet";
import { surface } from "./film-panels";
import { chip, Segmented, Switch } from "./controls";

const decades = ["2020", "2010", "2000", "1990", "1980", "1970", "1960", "1950", "1940", "1930", "1920"];
const LENGTHS = [{ value: "", label: "Any" }, { value: "90", label: "Under 90 min" }, { value: "120", label: "Under 2 hours" }] as const;
const LANGUAGES = [{ value: "", label: "Any" }, { value: "en", label: "English" }, { value: "hi", label: "Hindi" }] as const;

type Patch = (patch: Partial<SearchParams>) => void;

/** The full set of filters, in a sheet on phones and a panel under the Filters button on desktop. Every choice applies at once. */
function Filters({ params, set, reset, done, count, foot = "" }: { params: SearchParams; set: Patch; reset: () => void; done: () => void; count: number; foot?: string }) {
  const mine = useSettings();
  const label = "mb-3 text-sm text-white/60";
  return (
    <div className="flex flex-col gap-6">
      <div>
        <p className={label}>Mood</p>
        <div className="flex flex-wrap gap-2">
          {MOODS.map((m) => (
            <button key={m.key} type="button" aria-pressed={params.mood === m.key} onClick={() => set({ mood: params.mood === m.key ? undefined : m.key })} className={chip(params.mood === m.key)}>
              {m.label}
            </button>
          ))}
        </div>
      </div>
      <div>
        <p className={label}>Length</p>
        <Segmented label="Length" value={params.runtime ?? ""} options={[...LENGTHS]} onChange={(v) => set({ runtime: v || undefined })} />
      </div>
      <div>
        <p className={label}>Language</p>
        <Segmented label="Language" value={params.language ?? ""} options={[...LANGUAGES]} onChange={(v) => set({ language: v || undefined })} />
      </div>
      <div>
        <p className={label}>Decade</p>
        <div className="no-scrollbar flex gap-2 overflow-x-auto">
          {decades.map((d) => (
            <button key={d} type="button" aria-pressed={params.decade === d} onClick={() => set({ decade: params.decade === d ? undefined : d })} className={chip(params.decade === d)}>
              {d}s
            </button>
          ))}
        </div>
      </div>
      {mine.services.length > 0 ? (
        <div className="flex items-center justify-between gap-4">
          <p>
            <span className="block text-[15px]">Only on my services</span>
            <span className="block text-sm font-light text-white/55">Hide what you would have to rent.</span>
          </p>
          <Switch label="Only on my services" on={!!params.providers} onChange={(on) => set(on ? { providers: mine.services.join("|"), region: mine.region } : { providers: undefined, region: undefined })} />
        </div>
      ) : (
        <Link href="/services" className="text-[15px] text-white/70 underline decoration-white/25 underline-offset-4 hover:text-white">
          Pick your services to filter by them
        </Link>
      )}
      <div className={`flex gap-3 ${foot}`}>
        <button type="button" onClick={reset} className="h-12 rounded-full px-6 text-[15px] text-white/80 ring-1 ring-white/20 hover:bg-white/10">
          Reset
        </button>
        <button type="button" onClick={done} className="h-12 flex-1 rounded-full bg-white px-6 text-[15px] font-medium text-black">
          Show {count} {count === 1 ? "film" : "films"}
        </button>
      </div>
    </div>
  );
}

export function SearchView({ params, films, total, people }: { params: SearchParams; films: Film[]; total: number; people: PersonHit[] }) {
  const router = useRouter();
  const path = usePathname();
  const mine = useSettings();
  const wide = useWide();
  const onMine = !!params.providers;
  const [pending, start] = useTransition();
  const [q, setQ] = useState(params.q ?? "");
  const [open, setOpen] = useState(false);
  const row = useRef<HTMLDivElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const go = (next: SearchParams) => {
    const sp = new URLSearchParams();
    for (const [k, v] of Object.entries(next)) if (v) sp.set(k, v);
    start(() => router.replace(sp.size ? `${path}?${sp}` : path, { scroll: false }));
  };
  const set: Patch = (patch) => go({ ...params, ...patch });
  const reset = () => go({ q: params.q, sort: params.sort });

  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);
  useDismiss(open && wide, row, () => setOpen(false));

  // The row shows what is chosen first (a tap removes it), then the kinds of filter still open (a tap shows them all).
  const kinds = [
    { name: "Mood", on: MOODS.find((m) => m.key === params.mood)?.label, off: { mood: undefined } },
    { name: "Length", on: LENGTHS.find((l) => l.value && l.value === params.runtime)?.label, off: { runtime: undefined } },
    { name: "Decade", on: params.decade && `${params.decade}s`, off: { decade: undefined } },
    { name: "Language", on: LANGUAGES.find((l) => l.value && l.value === params.language)?.label, off: { language: undefined } },
  ];
  const chosen = kinds.filter((k) => k.on).length + (onMine ? 1 : 0);
  const filters = { params, set, reset, done: () => setOpen(false), count: total };
  const services = (
    <button type="button" aria-pressed={onMine} onClick={() => set(onMine ? { providers: undefined, region: undefined } : { providers: mine.services.join("|"), region: mine.region })} className={chip(onMine)}>
      Only on my services
    </button>
  );

  return (
    <main className="mx-auto min-h-[100dvh] max-w-[1408px] px-4 pb-32 pt-28 md:px-10 md:pt-32 lg:px-16">
      <h1 className="text-[40px] font-extralight leading-[48px] tracking-tight lg:text-[56px] lg:leading-[64px]">Search</h1>

      <form
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          set({ q });
        }}
        className="mt-5 flex max-w-[760px] items-center gap-3 rounded-full bg-white/[0.08] py-2 pl-6 pr-2 ring-1 ring-white/15 transition-shadow focus-within:ring-2 focus-within:ring-white/70"
      >
        <MagnifyingGlass size={20} className="shrink-0 text-white/60" />
        <label htmlFor="search-input" className="sr-only">
          Search films, directors and cast
        </label>
        <input
          id="search-input"
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            if (timer.current) clearTimeout(timer.current);
            const v = e.target.value;
            timer.current = setTimeout(() => set({ q: v }), 350);
          }}
          placeholder="Films, directors, cast"
          autoComplete="off"
          className="min-w-0 flex-1 bg-transparent py-2.5 text-lg text-white outline-none placeholder:text-white/45"
        />
        {q && (
          <button type="button" aria-label="Clear search" onClick={() => { setQ(""); set({ q: "" }); }} className="grid size-10 place-items-center rounded-full text-white/70 hover:bg-white/10">
            <X size={18} />
          </button>
        )}
      </form>

      {people.length > 0 && (
        <section aria-label="People" className="mt-6">
          <h2 className="text-sm font-normal text-white/50">People</h2>
          <ul className="no-scrollbar mt-4 flex gap-4 overflow-x-auto pb-2">
            {people.map((p) => (
              <li key={p.id} className="shrink-0">
                <Link href={`/person/${p.id}`} className="flex w-[300px] items-center gap-4 rounded-[18px] bg-white/[0.06] p-3 pr-5 ring-1 ring-white/10 transition-colors hover:bg-white/[0.1]">
                  <span className="relative size-16 shrink-0 overflow-hidden rounded-full bg-surface">
                    {p.photo ? <Image src={p.photo} alt="" fill sizes="64px" className="object-cover" /> : <span className="absolute inset-0 grid place-items-center text-lg text-white/40">{p.name.split(" ").map((w) => w[0]).slice(0, 2).join("")}</span>}
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-lg font-light">{p.name}</span>
                    {p.known && <span className="block truncate text-sm font-light text-white/50">{p.known}</span>}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div ref={row} className="sticky top-[68px] z-30 -mx-4 bg-ground px-4 py-3 md:top-[72px] md:-mx-10 md:px-10 lg:-mx-16 lg:px-16">
        <div className="relative">
          <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 md:-mx-10 md:px-10 lg:-mx-16 lg:px-16">
            <button type="button" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen((o) => !o)} className={chip(false)}>
              <SlidersHorizontal size={18} />
              Filters{chosen > 0 && <span className="tabular-nums">{chosen}</span>}
            </button>
            {onMine && mine.services.length > 0 && services}
            {kinds.filter((k) => k.on).map((k) => (
              <button key={k.name} type="button" aria-label={`Remove filter: ${k.on}`} onClick={() => set(k.off)} className={chip(true)}>
                {k.on}
                <X size={14} weight="bold" />
              </button>
            ))}
            {kinds.filter((k) => !k.on).map((k) => (
              <button key={k.name} type="button" aria-haspopup="dialog" onClick={() => setOpen(true)} className={chip(false)}>
                {k.name}
              </button>
            ))}
            {!onMine && mine.services.length > 0 && services}
          </div>
          {open && wide && (
            <div role="dialog" aria-label="Filters" className={`${surface} absolute left-0 top-full mt-3 max-h-[max(360px,calc(100dvh-368px))] w-[440px] overflow-y-auto !bg-[#0e0e11] !p-6 !pb-0`}>
              {/* the panel scrolls on a short screen; its two buttons stay at the bottom edge */}
              <Filters {...filters} foot="sticky bottom-0 bg-[#0e0e11] pb-6 pt-2" />
            </div>
          )}
        </div>
      </div>
      <Sheet open={open && !wide} title="Filters" label="Filters" onClose={() => setOpen(false)}>
        <Filters {...filters} />
      </Sheet>

      <div className="mt-3 flex items-center justify-between gap-4">
        <p className="text-sm font-light text-white/55" aria-live="polite">
          {total > films.length ? `${films.length} of ${total} films` : `${total} ${total === 1 ? "film" : "films"}`}
          {onMine && params.q ? ". Text search ignores your services." : ""}
        </p>
        <label className="relative shrink-0">
          <span className="sr-only">Sort by</span>
          <select value={params.sort ?? ""} onChange={(e) => set({ sort: (e.target.value || undefined) as SearchParams["sort"] })} className="h-11 appearance-none rounded-full bg-transparent pl-4 pr-8 text-[15px] text-white/85 outline-none hover:bg-white/10 focus-visible:ring-2 focus-visible:ring-white/70 [&>option]:bg-surface">
            <option value="">Most popular</option>
            <option value="newest">Newest</option>
            <option value="rating">Highest rated</option>
          </select>
          <span aria-hidden="true" className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-white/60">▾</span>
        </label>
      </div>

      {films.length === 0 ? (
        <p className="mt-8 max-w-[34ch] text-[28px] font-extralight leading-[34px] tracking-tight text-white/70">Nothing found. Try a different word or loosen a filter.</p>
      ) : (
        <div className={`mt-3 grid grid-cols-3 gap-x-3 gap-y-6 transition-opacity duration-300 sm:grid-cols-4 lg:grid-cols-6 lg:gap-x-5 lg:gap-y-8 ${pending ? "opacity-40" : ""}`}>
          {films.map((f) => (
            <PosterCard key={f.id} film={f} width="100%" note={f.year ? String(f.year) : ""} />
          ))}
        </div>
      )}
    </main>
  );
}
