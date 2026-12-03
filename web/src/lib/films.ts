import { cacheLife } from "next/cache";
import { api } from "./api";
import { sampleHome } from "./sample";
import type { Feed, FeedSection } from "./sync-types";

export { MOODS } from "./types";
export type { Film, Home, MoodKey } from "./types";
import { MOODS, type Film, type Home } from "./types";

type TM = {
  id: number;
  title: string;
  release_date?: string;
  overview: string;
  poster_path: string | null;
  backdrop_path: string | null;
  vote_count?: number;
};

const BASE = "https://api.themoviedb.org/3";

async function tm<T>(path: string, params: Record<string, string> = {}): Promise<T> {
  const url = new URL(BASE + path);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${process.env.TMDB_READ_TOKEN}`, accept: "application/json" },
  });
  if (!res.ok) throw new Error(`TMDB ${path} ${res.status}`);
  return res.json() as Promise<T>;
}

const img = (p: string | null, size: string) => (p ? `https://image.tmdb.org/t/p/${size}${p}` : null);

const toFilm = (m: TM, extra: { runtime?: number; tagline?: string; logo?: string | null } = {}): Film => ({
  id: String(m.id),
  title: m.title,
  year: Number((m.release_date ?? "").slice(0, 4)) || 0,
  runtime: extra.runtime,
  overview: m.overview,
  tagline: extra.tagline ?? "",
  poster: img(m.poster_path, "w500"),
  backdrop: img(m.backdrop_path, "w1280"),
  thumb: img(m.backdrop_path, "w780"),
  logo: extra.logo ?? null,
});

type Detail = TM & {
  runtime: number | null;
  tagline: string;
  images?: { logos: { file_path: string; iso_639_1: string | null; vote_average: number }[] };
};

async function pick(m: TM): Promise<Film | null> {
  if (!m.backdrop_path || !m.overview) return null;
  const d = await tm<Detail>(`/movie/${m.id}`, {
    append_to_response: "images",
    include_image_language: "en,null",
  });
  const logos = (d.images?.logos ?? []).filter((l) => l.iso_639_1 === "en" || l.iso_639_1 === null);
  logos.sort((a, b) => b.vote_average - a.vote_average);
  return toFilm(m, {
    runtime: d.runtime ?? undefined,
    tagline: d.tagline,
    logo: img(logos[0]?.file_path ?? null, "w500"),
  });
}

/** The editorial rows (popular in Hindi, top rated and so on). Empty without the api: the sections built from them are then left out. */
export async function getEditorial(): Promise<FeedSection[]> {
  "use cache";
  cacheLife("hours");
  const feed = await api<Feed>("/api/feed");
  if (feed?.sections.length) return feed.sections;
  cacheLife("minutes");
  return [];
}

export async function getHome(): Promise<Home> {
  "use cache";
  cacheLife("hours");

  const fromApi = await api<Home>("/api/home");
  if (fromApi?.picks.length) return fromApi;

  // The api did not answer (down, or no such record there): what follows is a stand-in, so it is kept for minutes, not hours, and the real thing takes over once the api is back.
  cacheLife("minutes");

  if (!process.env.TMDB_READ_TOKEN) return sampleHome;
  try {
    const week = await tm<{ results: TM[] }>("/trending/movie/week");
    const picks = (await Promise.all(week.results.slice(0, 10).map(pick))).filter((f): f is Film => !!f).slice(0, 6);
    const trending = week.results.filter((m) => m.poster_path).map((m) => toFilm(m));
    const entries = await Promise.all(
      MOODS.map(async (mood) => {
        const r = await tm<{ results: TM[] }>("/discover/movie", {
          with_genres: mood.genres,
          sort_by: "popularity.desc",
          "vote_count.gte": "400",
          "vote_average.gte": "6.5",
          include_adult: "false",
        });
        return [mood.key, r.results.filter((m) => m.poster_path).map((m) => toFilm(m))] as const;
      }),
    );
    const now = new Date().toISOString().slice(0, 10);
    const top = week.results.filter((m) => m.poster_path && m.release_date && m.release_date <= now && (m.vote_count ?? 0) >= 100).slice(0, 10).map((m) => toFilm(m));
    return { source: "tmdb", picks, trending, top, moods: Object.fromEntries(entries) as Home["moods"] };
  } catch {
    return sampleHome;
  }
}
