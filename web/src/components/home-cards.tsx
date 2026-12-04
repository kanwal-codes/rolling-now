"use client";

import Image from "next/image";
import type { ReactNode } from "react";
import type { Film } from "@/lib/types";
import { daysUntil } from "@/lib/dates";
import { flyFrom, preloadFilm } from "@/lib/fly";
import { useFilmOpener } from "./film-provider";
import { PosterCard } from "./poster-card";
import { Reveal } from "./reveal";

/**
 * The shapes Discover is built from. Neighbouring sections never share one, so the page does not read as the same row again and again:
 * posters, numbered posters, wide cards, a bento of big tiles, round moods and one full-width picture.
 */
export const gutter = "mx-auto w-full max-w-[1600px] px-4 md:px-10 lg:px-16";

export function Section({ title, hint, action, label, children }: { title?: string; hint?: string; action?: ReactNode; label?: string; children: ReactNode }) {
  return (
    <Reveal as="section" className={`${gutter} pt-14 md:pt-24`}>
      <div className="reveal-item" aria-label={label}>
        {title && (
          <div className="mb-5 flex flex-wrap items-end justify-between gap-x-8 gap-y-3 md:mb-6">
            <div>
              <h2 className="text-[28px] font-extralight leading-tight tracking-tight md:text-[40px]">{title}</h2>
              {hint && <p className="mt-1.5 text-[15px] font-light text-white/55 md:text-base">{hint}</p>}
            </div>
            {action}
          </div>
        )}
        {children}
      </div>
    </Reveal>
  );
}

export function Rail({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`no-scrollbar -mx-2 flex gap-3 overflow-x-auto px-2 pb-3 pt-1.5 transition-opacity md:gap-[18px] ${className}`}>{children}</div>;
}

export const narrowOnPhone = "max-md:!w-[136px]";

export function PosterRow({ films, note }: { films: Film[]; note?: (f: Film) => string | undefined }) {
  return (
    <Rail>
      {films.map((f) => (
        <PosterCard key={f.id} film={f} note={note?.(f)} className={narrowOnPhone} />
      ))}
    </Rail>
  );
}

/** A film's button: opens it, growing the picture marked data-fly inside, and warms its page while the pointer rests on it. */
export function FilmButton({ film, label, className, children }: { film: Film; label: string; className: string; children: ReactNode }) {
  const { open } = useFilmOpener();
  return (
    <button type="button" aria-label={label} onClick={(e) => open(film, flyFrom(e.currentTarget))} onPointerEnter={() => preloadFilm(film)} onFocus={() => preloadFilm(film)} className={`group text-left ${className}`}>
      {children}
    </button>
  );
}

export function Art({ src, sizes, className }: { src: string | null; sizes: string; className: string }) {
  return (
    <div data-fly className={`overflow-hidden bg-surface ring-1 ring-white/10 ${className}`}>
      {src && <Image src={src} alt="" fill sizes={sizes} className="object-cover object-top transition-[scale] duration-500 group-hover:scale-[1.04]" />}
    </div>
  );
}

export function TopTen({ films }: { films: Film[] }) {
  return (
    <Section title="Top 10 right now" hint="Released films, ranked by popularity on TMDB.">
      <Rail>
        {films.map((f, i) => (
          <FilmButton key={f.id} film={f} label={`Number ${i + 1}: ${f.title}`} className="mr-1.5 flex shrink-0 items-end pl-2">
            <span aria-hidden="true" className="-mr-1.5 select-none pr-[0.08em] text-[130px] font-semibold leading-[0.74] tracking-[-0.08em] text-ground [-webkit-text-stroke:2px_rgba(255,255,255,0.55)] md:-mr-2 md:text-[190px]">
              {i + 1}
            </span>
            <Art src={f.poster} sizes="170px" className="relative z-10 aspect-[2/3] w-[128px] rounded-[14px] md:w-[170px]" />
          </FilmButton>
        ))}
      </Rail>
    </Section>
  );
}

const countdown = (iso: string) => {
  const n = daysUntil(iso);
  return n <= 0 ? { big: "Now", small: "" } : { big: String(n), small: n === 1 ? "day" : "days" };
};

/** A 16:9 card. With `count`, a badge says how many days until its date. */
export function WideCard({ film, note, count }: { film: Film; note?: string; count?: boolean }) {
  const left = count && film.date ? countdown(film.date) : null;
  return (
    <FilmButton film={film} label={`${film.title}${left ? `, in ${left.big} ${left.small}` : ""}`} className="w-[264px] shrink-0 transition-[translate] duration-[250ms] hover:-translate-y-1 md:w-[340px]">
      <div className="relative">
        <Art src={film.thumb ?? film.backdrop ?? film.poster} sizes="340px" className="relative aspect-video rounded-[14px]" />
        {left && (
          <span className="absolute left-3 top-3 rounded-[14px] bg-black/55 px-3 py-1.5 text-center leading-tight ring-1 ring-white/10 backdrop-blur-md">
            <span className="block text-2xl font-medium tabular-nums">{left.big}</span>
            {left.small && <span className="block text-xs text-white/80">{left.small}</span>}
          </span>
        )}
      </div>
      <p className="mt-2.5 truncate text-[15px] font-normal text-white/90">{film.title}</p>
      {note && <p className="text-[13px] font-light text-white/50">{note}</p>}
    </FilmButton>
  );
}
