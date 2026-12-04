"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Bell, Check } from "@phosphor-icons/react";
import { REGIONS, type Film, type NewFilms } from "@/lib/types";
import { useSettings } from "@/lib/settings";
import { library, useLibrary } from "@/lib/library";
import { monthOf, shortDate, whenLabel } from "@/lib/dates";
import { loadNew } from "@/app/actions";
import { PosterCard } from "./poster-card";
import { ShowtimesLink } from "./showtimes-link";
import { flyFrom, preloadFilm } from "@/lib/fly";
import { useFilmOpener } from "./film-provider";

function Row({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <section className="mt-20">
      <h2 className="text-3xl font-light tracking-tight">{title}</h2>
      {hint && <p className="mt-2 text-base font-light text-white/50">{hint}</p>}
      <div className="mt-8">{children}</div>
    </section>
  );
}

function Strip({ films }: { films: Film[] }) {
  return (
    <div className="no-scrollbar -mx-2 flex gap-5 overflow-x-auto px-2 pb-4 pt-2">
      {films.map((f) => (
        <PosterCard key={f.id} film={f} note={f.date ? shortDate(f.date) : undefined} />
      ))}
    </div>
  );
}

function SoonCard({ film }: { film: Film }) {
  const { open } = useFilmOpener();
  const on = !!useLibrary()[film.id]?.remind;
  const src = film.thumb ?? film.backdrop ?? film.poster;
  return (
    <article className="group">
      <button type="button" data-fly onClick={(e) => open(film, flyFrom(e.currentTarget))} onPointerEnter={() => preloadFilm(film)} className="relative block aspect-video w-full overflow-hidden rounded-[14px] bg-surface text-left ring-1 ring-white/10 transition-shadow group-hover:ring-2 group-hover:ring-white" aria-label={`${film.title}, ${film.date ? shortDate(film.date) : ""}`}>
        {src && <Image src={src} alt="" fill sizes="420px" className="object-cover transition-transform duration-500 group-hover:scale-[1.04]" />}
        <span className="absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-black/70 to-transparent" />
        {film.date && (
          <span className="absolute bottom-3 left-4 text-sm font-normal tabular-nums text-white">
            {shortDate(film.date)} · {whenLabel(film.date)}
          </span>
        )}
      </button>
      <div className="mt-4 flex items-start justify-between gap-4">
        <div className="min-w-0">
          <h3 className="truncate text-lg text-white/90">{film.title}</h3>
          <p className="mt-1 line-clamp-2 text-[15px] font-light leading-relaxed text-white/55">{film.overview}</p>
        </div>
        <button
          type="button"
          aria-pressed={on}
          onClick={() => library.toggleRemind(film)}
          className={`flex shrink-0 items-center gap-2 rounded-full px-4 py-2.5 text-sm ring-1 transition-colors ${on ? "bg-white text-black ring-white" : "text-white/85 ring-white/25 hover:bg-white/10"}`}
        >
          {on ? <Check size={16} weight="bold" /> : <Bell size={16} />}
          {on ? "Reminder set" : "Remind me"}
        </button>
      </div>
    </article>
  );
}

export function NewView() {
  const { region, services } = useSettings();
  const lib = useLibrary();
  const [data, setData] = useState<{ key: string; films: NewFilms; today: string } | null>(null);
  const key = `${region}:${services.join(",")}`;

  useEffect(() => {
    let live = true;
    loadNew(region, services).then((films) => live && setData({ key, films, today: new Date().toISOString().slice(0, 10) }));
    return () => {
      live = false;
    };
  }, [key, region, services]);

  const films = data?.key === key ? data.films : null;
  const today = data?.today ?? ""; // taken when the data arrives: the date is not known at prerender
  const out = useMemo(
    () => (today ? Object.values(lib).filter((e) => e.remind && e.film.date && e.film.date <= today).map((e) => e.film) : []),
    [lib, today],
  );
  const months = useMemo(() => {
    const m = new Map<string, Film[]>();
    for (const f of films?.upcoming ?? []) if (f.date) m.set(monthOf(f.date), [...(m.get(monthOf(f.date)) ?? []), f]);
    return [...m];
  }, [films]);
  const regionName = REGIONS.find((r) => r.code === region)?.name ?? region;

  return (
    <main className="mx-auto min-h-[100dvh] max-w-[1600px] px-4 md:px-10 pb-32 pt-40 lg:px-16">
      <h1 className="text-6xl font-extralight tracking-tight">New</h1>
      <p className="mt-5 max-w-[56ch] text-xl font-light leading-relaxed text-white/70">What just came out and what is coming, for {regionName}.</p>

      {!films ? (
        <div className="mt-20 flex gap-5">
          {Array.from({ length: 7 }, (_, i) => (
            <div key={i} className="aspect-[2/3] w-[176px] shrink-0 animate-pulse rounded-[14px] bg-white/[0.05]" />
          ))}
        </div>
      ) : (
        <>
          {out.length > 0 && (
            <Row title="Out now, from your reminders">
              <Strip films={out} />
            </Row>
          )}

          <Row title="New on your services">
            {services.length === 0 ? (
              <p className="max-w-[48ch] text-lg font-light text-white/60">
                Pick your streaming services and recent releases on them will show up here.{" "}
                <Link href="/services" className="text-white underline decoration-white/30 underline-offset-4">Choose services</Link>
              </p>
            ) : films.landed.length === 0 ? (
              <p className="text-lg font-light text-white/60">Nothing new on your services lately.</p>
            ) : (
              <Strip films={films.landed} />
            )}
          </Row>

          <Row title="In theatres near you" hint="In cinemas across your country now. Showtimes depend on your cinema, so the link searches near where you are.">
            <Strip films={films.nowPlaying} />
            <ShowtimesLink className="mt-4">Find showtimes near me</ShowtimesLink>
          </Row>

          <section className="mt-20">
            <h2 className="text-3xl font-light tracking-tight">Coming soon</h2>
            {months.map(([month, list]) => (
              <div key={month} className="mt-10">
                <h3 className="mb-6 text-sm font-normal text-white/55">{month}</h3>
                <div className="grid gap-x-8 gap-y-12 md:grid-cols-2 xl:grid-cols-3">
                  {list.map((f) => (
                    <SoonCard key={f.id} film={f} />
                  ))}
                </div>
              </div>
            ))}
            {months.length === 0 && <p className="mt-8 text-lg font-light text-white/60">No upcoming releases listed.</p>}
          </section>

          <p className="mt-24 text-sm font-light text-white/40">
            {films.source === "sample" ? "Sample data: these release dates are illustrative." : "Release data from TMDB. Availability from JustWatch."} A film you set a reminder for is kept in your Library, and moves to “Out now, from your reminders” here once it is out.
          </p>
        </>
      )}
    </main>
  );
}
