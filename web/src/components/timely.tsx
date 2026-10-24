"use client";

import { useEffect, useState, type ReactNode } from "react";
import { loadNew } from "@/app/actions";
import { shortDate } from "@/lib/dates";
import { REGIONS, type NewFilms } from "@/lib/types";
import { useSettings } from "@/lib/settings";
import { PosterCard } from "./poster-card";
import { ShowtimesLink } from "./showtimes-link";

function Band({ title, hint, action, children }: { title: string; hint: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section aria-label={title} className="mx-auto max-w-[1600px] px-10 pt-16 lg:px-16">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-x-8 gap-y-3">
        <div>
          <h2 className="text-3xl font-light tracking-tight">{title}</h2>
          <p className="mt-2 text-base font-light text-white/50">{hint}</p>
        </div>
        {action}
      </div>
      <div className="no-scrollbar -mx-2 flex gap-5 overflow-x-auto px-2 pb-4 pt-2">{children}</div>
    </section>
  );
}

/**
 * The two rows of Discover that depend on today's date and on where the person is: what has just landed on their streaming services, then what is in
 * cinemas in their country. Each is left out when empty, and the first only appears once they have chosen services.
 */
export function Timely() {
  const { region, services } = useSettings();
  const key = `${region}:${services.join(",")}`;
  const [data, setData] = useState<{ key: string; news: NewFilms } | null>(null);

  useEffect(() => {
    let live = true;
    loadNew(region, services).then((news) => live && setData({ key, news }));
    return () => {
      live = false;
    };
  }, [key, region, services]);

  const news = data?.key === key ? data.news : null;
  if (!news) return null;
  const country = REGIONS.find((r) => r.code === region)?.name ?? region;
  return (
    <>
      {services.length > 0 && news.landed.length > 0 && (
        <Band title="New on your services" hint="Released in the last few months on the services you chose.">
          {news.landed.map((f) => (
            <PosterCard key={f.id} film={f} note={f.date ? shortDate(f.date) : undefined} />
          ))}
        </Band>
      )}
      {news.nowPlaying.length > 0 && (
        <Band
          title="In theatres near you"
          hint={`In cinemas across ${country} now. Showtimes depend on your cinema, so the link searches near where you are.`}
          action={<ShowtimesLink>Find showtimes near me</ShowtimesLink>}
        >
          {news.nowPlaying.map((f) => (
            <PosterCard key={f.id} film={f} note={f.date ? `Opened ${shortDate(f.date)}` : undefined} />
          ))}
        </Band>
      )}
    </>
  );
}
