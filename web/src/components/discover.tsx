"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useAccount } from "@/lib/account";
import { fetchDetail, lastOpened } from "@/lib/film-cache";
import { MOODS, type Film, type Home, type MoodKey } from "@/lib/types";
import { useFilmOpener } from "./film-provider";
import { Art, FilmButton, PosterRow, Section, gutter } from "./home-cards";
import { PosterCard } from "./poster-card";
import { Reveal } from "./reveal";

/** What is close to the last film opened here. */
export function Because() {
  const last = lastOpened.use();
  const { isOpen } = useFilmOpener();
  const [row, setRow] = useState<{ title: string; films: Film[] } | null>(null);
  const spot = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const { id, title } = last;
    // Nothing changes while a film is open: on the way Back the page must be as it was.
    if (isOpen || !id || !title) return;
    let live = true;
    void fetchDetail(id).then((d) => {
      if (!live || !d?.similar.length) return;
      // A row that is not there yet is added only in the lower half of the screen or below it, so nothing being looked at jumps.
      const low = (spot.current?.getBoundingClientRect().top ?? 0) > window.innerHeight / 2;
      // Someone browsing this very row keeps it, rather than having it swapped under them.
      setRow((cur) => (cur?.films.some((f) => f.id === id) || (!cur && !low) ? cur : { title, films: d.similar }));
    });
    return () => {
      live = false;
    };
  }, [last, isOpen]);
  return (
    <div ref={spot}>
      {last.id && row && (
        <Section title={`Because you opened ${row.title}`}>
          <PosterRow films={row.films} />
        </Section>
      )}
    </div>
  );
}

/** Round moods, then that mood's films as a mosaic with one large poster. */
export function Moods({ home }: { home: Home }) {
  const [mood, setMood] = useState<MoodKey>("cozy");
  const films = home.moods[mood] ?? [];
  const active = MOODS.find((m) => m.key === mood)!;
  const [first, ...rest] = films.slice(0, 9);
  return (
    <Section title="Pick a mood">
      <div role="group" aria-label="Mood" className="no-scrollbar -mx-2 mb-6 flex gap-4 overflow-x-auto p-2 md:gap-6">
        {MOODS.map((m) => {
          const face = home.moods[m.key]?.[0];
          const on = m.key === mood;
          return (
            <button key={m.key} type="button" aria-pressed={on} onClick={() => setMood(m.key)} className={`shrink-0 text-center text-[15px] ${on ? "text-white" : "text-white/60 hover:text-white"}`}>
              <span className={`relative mb-2 block size-[76px] overflow-hidden rounded-full bg-surface outline-2 outline-offset-[3px] transition-[outline-color] md:size-[108px] ${on ? "outline-white" : "outline-transparent"} outline-solid`}>
                {face && <Image src={(face.thumb ?? face.backdrop ?? face.poster)!} alt="" fill sizes="108px" className="object-cover" />}
              </span>
              {m.label}
            </button>
          );
        })}
      </div>
      {first && (
        <div key={mood} className="page-in grid grid-cols-2 gap-x-3 gap-y-6 md:grid-cols-4 md:gap-x-4 lg:grid-cols-6">
          <FilmButton film={first} label={`${first.title}, ${first.year}`} className="col-span-2 flex min-w-0 flex-col md:row-span-2">
            <Art src={first.poster} sizes="(min-width: 768px) 33vw, 100vw" className="relative aspect-[4/3] rounded-[14px] md:aspect-auto md:flex-1" />
            <p className="mt-3 truncate text-[15px] font-normal text-white/90">{first.title}</p>
          </FilmButton>
          {/* two columns on a phone make nine films very tall, so it stops after the big one and four */}
          {rest.map((f) => (
            <PosterCard key={f.id} film={f} width="100%" className="max-md:[&:nth-child(n+6)]:hidden" />
          ))}
        </div>
      )}
      <Link href={`/search?mood=${mood}`} className="mt-6 inline-block text-[15px] text-white/70 underline decoration-white/25 underline-offset-4 hover:text-white">
        More {active.label.toLowerCase()} films
      </Link>
      {home.source === "sample" && <p className="mt-10 max-w-xl text-sm font-light text-white/45">Showing public-domain sample films. Add TMDB_READ_TOKEN to web/.env.local to load current titles.</p>}
    </Section>
  );
}

/** One highly rated film across the whole width: the pause between the rows. */
export function Break({ film }: { film: Film }) {
  const { open } = useFilmOpener();
  return (
    <Reveal as="section" className="pt-14 md:pt-24">
      <div className="reveal-item relative flex min-h-[52svh] items-end px-4 py-10 md:min-h-[62svh] md:px-10 md:py-14 lg:px-16">
        <Image src={film.backdrop!} alt="" fill sizes="100vw" className="object-cover" />
        <span className="absolute inset-0 bg-gradient-to-t from-ground via-transparent to-ground" />
        <span className="absolute inset-0 bg-gradient-to-r from-black/75 to-transparent to-70%" />
        <div className="relative max-w-[560px]">
          <h2 className="text-balance text-[28px] font-extralight leading-tight tracking-tight md:text-[44px]">{film.tagline || film.title}</h2>
          <p className="mb-5 mt-3 text-[13px] font-light text-white/70">{[film.title, film.year || null, "Highly rated"].filter(Boolean).join(" · ")}</p>
          <button type="button" onClick={() => open(film)} className="min-h-11 rounded-full bg-white px-7 text-[15px] font-medium text-black">
            Details
          </button>
        </div>
      </div>
    </Reveal>
  );
}

/** For a visitor who has reached the end: what an account is for. */
export function JoinBand() {
  const account = useAccount();
  const guest = account.enabled && account.loaded && !account.signedIn;
  const box = useRef<HTMLElement>(null);
  // While the band is on screen it holds the filled button, so the header's own Sign up steps back to an outline (see profile-menu.tsx).
  useEffect(() => {
    const el = box.current;
    if (!guest || !el) return;
    const root = document.documentElement;
    const io = new IntersectionObserver(([e]) => (root.dataset.joinInView = String(e.isIntersecting)));
    io.observe(el);
    return () => {
      io.disconnect();
      delete root.dataset.joinInView;
    };
  }, [guest]);
  if (!guest) return null;
  return (
    <section ref={box} aria-labelledby="join" className={`${gutter} py-14 md:py-24`}>
      <div className="flex flex-wrap items-center justify-between gap-8 rounded-[32px] bg-surface p-7 md:p-14">
        <div>
          <h2 id="join" className="text-[28px] font-extralight tracking-tight md:text-[40px]">
            Keep what you find
          </h2>
          <p className="mt-2 max-w-[46ch] text-[15px] font-light text-white/60 md:text-base">An account saves your watchlist and makes every pick fit you better.</p>
        </div>
        <div className="flex flex-wrap gap-3">
          <Link href="/sign-up" className="grid min-h-12 place-items-center rounded-full bg-white px-7 text-[15px] font-medium text-black">
            Create an account
          </Link>
          <Link href="/sign-in" className="grid min-h-12 place-items-center rounded-full px-7 text-[15px] text-white/85 ring-1 ring-white/20 hover:bg-white/10">
            Sign in
          </Link>
        </div>
      </div>
    </section>
  );
}
