"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { usePathname, useRouter } from "next/navigation";
import { MagnifyingGlass, X } from "@phosphor-icons/react";
import { MOODS, type Film } from "@/lib/types";
import type { SearchParams } from "@/lib/search";
import { useSettings } from "@/lib/settings";
import Image from "next/image";
import Link from "next/link";
import type { PersonHit } from "@/app/actions";
import { PosterCard } from "./poster-card";

const decades = ["1920", "1930", "1940", "1950", "1960", "2020", "2010", "2000", "1990", "1980", "1970"].sort((a, b) => Number(b) - Number(a));
const select =
  "appearance-none rounded-full bg-white/[0.08] py-2.5 pl-5 pr-10 text-[15px] text-white ring-1 ring-white/15 outline-none transition-colors hover:bg-white/[0.14] focus-visible:ring-2 focus-visible:ring-white/70 [&>option]:bg-surface";

function Select({ label, value, onChange, children }: { label: string; value: string; onChange: (v: string) => void; children: React.ReactNode }) {
  return (
    <label className="relative">
      <span className="sr-only">{label}</span>
      <select value={value} onChange={(e) => onChange(e.target.value)} className={`${select} ${value ? "!bg-white !text-black" : ""}`}>
        {children}
      </select>
      <span aria-hidden="true" className={`pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-xs ${value ? "text-black" : "text-white/60"}`}>▾</span>
    </label>
  );
}

export function SearchView({ params, films, people }: { params: SearchParams; films: Film[]; people: PersonHit[] }) {
  const router = useRouter();
  const path = usePathname();
  const mine = useSettings();
  const onMine = !!params.providers;
  const [pending, start] = useTransition();
  const [q, setQ] = useState(params.q ?? "");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const go = (next: SearchParams) => {
    const sp = new URLSearchParams();
    for (const [k, v] of Object.entries(next)) if (v) sp.set(k, v);
    start(() => router.replace(sp.size ? `${path}?${sp}` : path, { scroll: false }));
  };
  const set = (patch: Partial<SearchParams>) => go({ ...params, ...patch });

  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);

  const active = !!(params.q || params.mood || params.runtime || params.decade || params.providers);

  return (
    <main className="mx-auto min-h-[100dvh] max-w-[1600px] px-4 md:px-10 pb-32 pt-40 lg:px-16">
      <h1 className="text-6xl font-extralight tracking-tight">Search</h1>

      <form
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          set({ q });
        }}
        className="mt-10 flex max-w-[760px] items-center gap-3 rounded-full bg-white/[0.08] py-2 pl-6 pr-2 ring-1 ring-white/15 transition-shadow focus-within:ring-2 focus-within:ring-white/70"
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

      <div className="mt-8 flex flex-wrap items-center gap-3">
        <Select label="Mood" value={params.mood ?? ""} onChange={(v) => set({ mood: (v || undefined) as SearchParams["mood"] })}>
          <option value="">Any mood</option>
          {MOODS.map((m) => (
            <option key={m.key} value={m.key}>{m.label}</option>
          ))}
        </Select>
        <Select label="Runtime" value={params.runtime ?? ""} onChange={(v) => set({ runtime: (v || undefined) as SearchParams["runtime"] })}>
          <option value="">Any length</option>
          <option value="90">Under 90 min</option>
          <option value="120">Under 2 hours</option>
        </Select>
        <Select label="Decade" value={params.decade ?? ""} onChange={(v) => set({ decade: v || undefined })}>
          <option value="">Any decade</option>
          {decades.map((d) => (
            <option key={d} value={d}>{d}s</option>
          ))}
        </Select>
        <Select label="Sort by" value={params.sort ?? ""} onChange={(v) => set({ sort: (v || undefined) as SearchParams["sort"] })}>
          <option value="">Most popular</option>
          <option value="newest">Newest</option>
          <option value="rating">Highest rated</option>
        </Select>
        {mine.services.length > 0 && (
          <button
            type="button"
            aria-pressed={onMine}
            onClick={() => set(onMine ? { providers: undefined, region: undefined } : { providers: mine.services.join("|"), region: mine.region })}
            className={`rounded-full py-2.5 px-5 text-[15px] ring-1 transition-colors ${onMine ? "bg-white text-black ring-white" : "bg-white/[0.08] text-white ring-white/15 hover:bg-white/[0.14]"}`}
          >
            On my services
          </button>
        )}
        {active && (
          <button type="button" onClick={() => { setQ(""); go({}); }} className="px-3 py-2.5 text-[15px] text-white/60 underline decoration-white/25 underline-offset-4 hover:text-white">
            Reset
          </button>
        )}
      </div>

      {people.length > 0 && (
        <section aria-label="People" className="mt-10">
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

      <p className="mt-10 text-sm font-light text-white/50" aria-live="polite">
        {films.length} {films.length === 1 ? "film" : "films"}
        {onMine && params.q ? ". Text search ignores your services." : ""}
      </p>

      {films.length === 0 ? (
        <p className="mt-8 max-w-[34ch] text-4xl font-extralight leading-tight tracking-tight text-white/70">Nothing found. Try a different word or loosen a filter.</p>
      ) : (
        <div className={`mt-8 grid grid-cols-[repeat(auto-fill,minmax(176px,1fr))] gap-x-5 gap-y-10 transition-opacity duration-300 ${pending ? "opacity-40" : ""}`}>
          {films.map((f) => (
            <PosterCard key={f.id} film={f} width={176} />
          ))}
        </div>
      )}
    </main>
  );
}
