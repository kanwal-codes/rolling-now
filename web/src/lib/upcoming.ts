import { cacheLife } from "next/cache";
import { api } from "./api";
import { sampleNew } from "./sample";
import type { Film, NewFilms } from "./types";

type TM = { id: number; title: string; release_date?: string; overview: string; poster_path: string | null; backdrop_path: string | null };

const img = (p: string | null, size: string) => (p ? `https://image.tmdb.org/t/p/${size}${p}` : null);
const toFilm = (m: TM): Film => ({
  id: String(m.id),
  title: m.title,
  year: Number((m.release_date ?? "").slice(0, 4)) || 0,
  overview: m.overview,
  tagline: "",
  poster: img(m.poster_path, "w500"),
  backdrop: img(m.backdrop_path, "w1280"),
  thumb: img(m.backdrop_path, "w780"),
  logo: null,
  date: m.release_date || undefined,
});

async function tm(path: string, params: Record<string, string>): Promise<Film[]> {
  const url = new URL(`https://api.themoviedb.org/3${path}`);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  const res = await fetch(url, { headers: { Authorization: `Bearer ${process.env.TMDB_READ_TOKEN}`, accept: "application/json" } });
  if (!res.ok) throw new Error(`TMDB ${path} ${res.status}`);
  return ((await res.json()) as { results: TM[] }).results.filter((m) => m.poster_path).map(toFilm);
}

const day = (offset: number) => new Date(Date.now() + offset * 864e5).toISOString().slice(0, 10);

// New and upcoming films for a region. `providers` are the viewer's service ids (may be empty). `popular` orders coming and newly streaming films by popularity instead of date.
export async function getNew(region: string, providers: number[], popular = false): Promise<NewFilms> {
  "use cache";
  cacheLife("hours");
  const fromApi = await api<NewFilms>(`/api/new?region=${encodeURIComponent(region)}&providers=${encodeURIComponent(providers.join("|"))}${popular ? "&order=popular" : ""}`);
  if (fromApi && (fromApi.nowPlaying.length || fromApi.upcoming.length || fromApi.landed.length)) return fromApi;

  // The api did not answer (down, or no such record there): what follows is a stand-in, so it is kept for minutes, not hours, and the real thing takes over once the api is back.
  cacheLife("minutes");

  if (!process.env.TMDB_READ_TOKEN) return sampleNew(region, providers);
  try {
    const [nowPlaying, upcoming, landed] = await Promise.all([
      tm("/movie/now_playing", { region }),
      tm("/movie/upcoming", { region }),
      providers.length
        ? tm("/discover/movie", {
            watch_region: region,
            with_watch_providers: providers.join("|"),
            with_watch_monetization_types: "flatrate|free|ads",
            "primary_release_date.gte": day(-150),
            "primary_release_date.lte": day(0),
            sort_by: popular ? "popularity.desc" : "primary_release_date.desc",
            "vote_count.gte": "20",
          })
        : Promise.resolve([]),
    ]);
    const today = day(0);
    return {
      source: "tmdb",
      nowPlaying,
      upcoming: upcoming.filter((f) => (f.date ?? "") > today).sort((a, b) => (popular ? 0 : (a.date ?? "").localeCompare(b.date ?? ""))),
      landed,
    };
  } catch {
    return sampleNew(region, providers);
  }
}
