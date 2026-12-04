"use client";

import { useEffect, useState } from "react";
import { loadNew } from "@/app/actions";
import { shortDate, whenLabel } from "@/lib/dates";
import { REGIONS, type Film, type NewFilms } from "@/lib/types";
import { settings, useSettings } from "@/lib/settings";
import { useFilmOpener } from "./film-provider";
import { Art, FilmButton, PosterRow, Rail, Section, WideCard, gutter } from "./home-cards";
import { Reveal } from "./reveal";
import { ShowtimesLink } from "./showtimes-link";

// The sections of Discover that depend on today's date and on where the person is. They load in the browser, so a cached page never shows an old countdown.

/** New and coming films. The last answer stays on screen, marked stale, while the next one is on its way. */
function useNews(region: string, providers: number[], popular: boolean): { news: NewFilms | null; stale: boolean } {
  const key = `${region}:${providers.join(",")}:${popular}`;
  const [data, setData] = useState<{ key: string; news: NewFilms } | null>(null);
  useEffect(() => {
    let live = true;
    loadNew(region, providers, popular).then((news) => live && setData({ key, news }));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the key stands for the three arguments
  }, [key]);
  return { news: data?.news ?? null, stale: data?.key !== key };
}

const pill = (on: boolean) => `min-h-11 shrink-0 rounded-full px-5 text-[15px] ring-1 transition-colors ${on ? "bg-white font-medium text-black ring-white" : "bg-white/[0.06] text-white/80 ring-white/10 hover:bg-white/[0.12]"}`;

export function Chips<T extends string | number>({ label, options, value, onPick }: { label: string; options: [T, string][]; value: T; onPick: (v: T) => void }) {
  return (
    <div role="group" aria-label={label} className="no-scrollbar -mx-1 flex max-w-[calc(100%+0.5rem)] gap-2.5 overflow-x-auto p-1">
      {options.map(([v, name]) => (
        <button key={v} type="button" aria-pressed={v === value} onClick={() => onPick(v)} className={pill(v === value)}>
          {name}
        </button>
      ))}
    </div>
  );
}

/** For someone who has chosen streaming services: what has just landed on them, newest first. */
export function MyServices() {
  const { region, services } = useSettings();
  const { news } = useNews(region, services, false);
  if (!services.length || !news?.landed.length) return null;
  return (
    <Section title="New on your services" hint="Released in the last few months on the services you chose.">
      <PosterRow films={news.landed} note={(f) => (f.date ? shortDate(f.date) : undefined)} />
    </Section>
  );
}

function Tile({ film, tag, line, className }: { film: Film; tag: string; line: string; className: string }) {
  return (
    <FilmButton film={film} label={`${film.title}. ${tag}`} className={`relative overflow-hidden rounded-[20px] md:rounded-3xl ${className}`}>
      <Art src={film.backdrop ?? film.thumb ?? film.poster} sizes="(min-width: 768px) 50vw, 100vw" className="absolute inset-0 rounded-[20px] md:rounded-3xl" />
      <span className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/85 via-black/25 to-transparent" />
      <span className="relative flex h-full flex-col justify-end p-3.5 md:p-6">
        <span className="mb-2.5 self-start rounded-full bg-white px-2.5 py-0.5 text-xs font-medium text-black">{tag}</span>
        <span className="line-clamp-3 text-[19px] font-extralight leading-tight tracking-tight group-first:text-[34px] md:text-[34px] md:group-first:text-[52px]">{film.title}</span>
        <span className="mt-1 line-clamp-2 text-[13px] font-light text-white/85">{line}</span>
      </span>
    </FilmButton>
  );
}

/** The big releases: the two most talked-about films on the way, the biggest one in cinemas now, and a way out for someone who cannot decide. */
function Bento({ soon, now, surprise }: { soon: Film[]; now: Film[]; surprise: Film[] }) {
  const { open } = useFilmOpener();
  const [lead, second] = soon.filter((f) => f.backdrop && f.date);
  const out = now.find((f) => f.backdrop);
  if (!lead || !second || !out) return null;
  const opens = (f: Film) => `In theatres ${shortDate(f.date!)}`;
  return (
    <Section label="Big releases">
      <div className="grid grid-cols-2 grid-rows-[340px_190px_190px] gap-3 md:grid-cols-[2fr_1fr_1fr] md:grid-rows-[250px_250px] md:gap-4">
        <Tile film={lead} tag={whenLabel(lead.date!)} line={`${opens(lead)}.${lead.tagline ? ` ${lead.tagline}` : ""}`} className="col-span-2 md:col-span-1 md:row-span-2" />
        <Tile film={second} tag={whenLabel(second.date!)} line={opens(second)} className="col-span-2" />
        <Tile film={out} tag="Out now" line="In theatres" className="" />
        {surprise.length > 0 && (
          <button type="button" onClick={() => open(surprise[Math.floor(Math.random() * surprise.length)])} className="flex flex-col justify-between rounded-[20px] bg-surface p-3.5 text-left ring-1 ring-white/10 transition-colors hover:bg-white/[0.1] md:rounded-3xl md:p-6">
            <span className="text-[13px] font-light text-white/55">Can&apos;t decide?</span>
            <span>
              <span className="block text-[19px] font-extralight leading-tight tracking-tight md:text-[34px]">Surprise me</span>
              <span className="mt-1 block text-[13px] font-light text-white/55">One highly rated film, picked now</span>
            </span>
          </button>
        )}
      </div>
    </Section>
  );
}

function Theatres() {
  const { region, services } = useSettings();
  const [looking, setLooking] = useState<string | null>(null);
  const shown = looking ?? region;
  const { news, stale } = useNews(shown, [], false);
  const country = REGIONS.find((r) => r.code === shown)?.name ?? shown;
  // Changing country throws away the chosen services (they differ by country), so someone who has chosen some only looks at the other country.
  const pick = (code: string) => (services.length ? setLooking(code) : (setLooking(null), settings.setRegion(code)));
  if (!news) return null;
  return (
    <Section title="In theatres now" hint={`In cinemas across ${country}. Showtimes depend on your cinema.`} action={<Chips label="Country" options={REGIONS.map((r) => [r.code, r.name] as [string, string])} value={shown} onPick={pick} />}>
      {news.nowPlaying.length ? (
        <div className={stale ? "opacity-40" : undefined}>
          <PosterRow films={news.nowPlaying} note={(f) => (f.date ? `Opened ${shortDate(f.date)}` : undefined)} />
        </div>
      ) : (
        <p className="py-8 text-[15px] font-light text-white/55">Nothing listed in cinemas there right now.</p>
      )}
      <ShowtimesLink className="mt-2">Find showtimes near me</ShowtimesLink>
    </Section>
  );
}

// The big services in each country, by TMDB id. The service list's own order is no use for this: free ad services come first in some countries.
const STREAMERS: Record<string, [number, string][]> = {
  CA: [[8, "Netflix"], [119, "Prime Video"], [337, "Disney+"]],
  IN: [[8, "Netflix"], [119, "Prime Video"], [2336, "JioHotstar"]],
  US: [[8, "Netflix"], [9, "Prime Video"], [337, "Disney+"]],
  GB: [[8, "Netflix"], [9, "Prime Video"], [337, "Disney+"]],
};

function Streaming() {
  const { region } = useSettings();
  const options = STREAMERS[region] ?? STREAMERS.CA;
  const [chosen, setChosen] = useState(8);
  const id = options.some(([v]) => v === chosen) ? chosen : options[0][0];
  const { news, stale } = useNews(region, [id], true);
  if (!news) return null;
  const films = news.landed.slice(0, 12);
  return (
    <Section title="New on streaming" hint="Released in the last few months. Availability from JustWatch." action={<Chips label="Streaming service" options={options} value={id} onPick={setChosen} />}>
      {films.length ? (
        <Rail className={stale ? "opacity-40" : ""}>
          {films.map((f) => (
            <WideCard key={f.id} film={f} note={f.date ? `Released ${shortDate(f.date)}` : undefined} />
          ))}
        </Rail>
      ) : (
        <p className="py-8 text-[15px] font-light text-white/55">Nothing new there in the last few months.</p>
      )}
    </Section>
  );
}

/** Big releases, cinemas, streaming and what is coming, in that order. `trending` puts the films people are talking about at the front of what is coming. */
export function Timely({ trending, surprise }: { trending: string[]; surprise: Film[] }) {
  const { region, services } = useSettings();
  const { news } = useNews(region, [], true);
  const rank = (f: Film) => {
    const i = trending.indexOf(f.id);
    return i < 0 ? trending.length : i;
  };
  const soon = news ? [...news.upcoming].sort((a, b) => rank(a) - rank(b)) : [];
  const wide = soon.filter((f) => f.thumb ?? f.backdrop).slice(0, 14);
  return (
    <>
      {news ? <Bento soon={soon} now={news.nowPlaying} surprise={surprise} /> : <Reveal className={`${gutter} pt-14 md:pt-24`}><div className="skeleton h-[360px] rounded-3xl md:h-[516px]" /></Reveal>}
      <Theatres />
      {/* Someone who has chosen services already has their own row near the top. */}
      {services.length === 0 && <Streaming />}
      {wide.length > 0 && (
        <Section title="Coming soon" hint="Counted down from today.">
          <Rail>
            {wide.map((f) => (
              <WideCard key={f.id} film={f} count note={f.date ? `In theatres ${shortDate(f.date)}` : undefined} />
            ))}
          </Rail>
        </Section>
      )}
    </>
  );
}
