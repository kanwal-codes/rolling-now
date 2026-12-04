import { cacheLife } from "next/cache";
import { MOODS, type Film, type FilmDetail, type MoodKey } from "./types";
import { apiGet } from "./api";
import { sampleFilms } from "./sample";

export type SearchParams = {
  q?: string;
  mood?: MoodKey;
  runtime?: "90" | "120";
  decade?: string;
  language?: "en" | "hi";
  sort?: "popular" | "newest" | "rating";
  region?: string;
  providers?: string; // pipe-separated TMDB provider ids; only applies when browsing, not text search
};

type TMResult = { id: number; original_language?: string; title: string; release_date?: string; overview: string; poster_path: string | null; backdrop_path: string | null; genre_ids: number[]; vote_average: number; popularity: number };

const toFilm = (r: TMResult): Film => ({
  id: String(r.id),
  title: r.title,
  year: Number((r.release_date ?? "").slice(0, 4)) || 0,
  overview: r.overview,
  tagline: "",
  poster: r.poster_path ? `https://image.tmdb.org/t/p/w500${r.poster_path}` : null,
  backdrop: r.backdrop_path ? `https://image.tmdb.org/t/p/w1280${r.backdrop_path}` : null,
  thumb: r.backdrop_path ? `https://image.tmdb.org/t/p/w780${r.backdrop_path}` : null,
  logo: null,
});

const streamsOn = (d: { availability: FilmDetail["availability"] }, p: SearchParams) => {
  const a = d.availability[p.region ?? "CA"];
  const ids = p.providers!.split("|").map(Number);
  return !!a && [...a.flatrate, ...a.free, ...a.ads].some((x) => ids.includes(x.id));
};

function sampleSearch(p: SearchParams): Film[] {
  const q = (p.q ?? "").trim().toLowerCase();
  const list = sampleFilms()
    .filter((d) => !q || d.title.toLowerCase().includes(q) || d.directors.some((x) => x.name.toLowerCase().includes(q)) || d.cast.some((c) => c.name.toLowerCase().includes(q)))
    .filter((d) => !p.mood || d.moods.includes(p.mood))
    .filter((d) => !p.runtime || (d.runtime ?? 999) <= Number(p.runtime))
    .filter((d) => !p.providers || streamsOn(d, p))
    .filter((d) => !p.decade || Math.floor(d.year / 10) * 10 === Number(p.decade))
    .filter((d) => !p.language || d.language === (p.language === "hi" ? "Hindi" : "English"));
  const by = p.sort === "newest" ? (a: typeof list[0], b: typeof list[0]) => b.year - a.year : p.sort === "rating" ? (a: typeof list[0], b: typeof list[0]) => (b.score ?? 0) - (a.score ?? 0) : (a: typeof list[0], b: typeof list[0]) => (b.votes ?? 0) - (a.votes ?? 0);
  return list.sort(by);
}

async function tmdbSearch(p: SearchParams): Promise<Film[]> {
  const headers = { Authorization: `Bearer ${process.env.TMDB_READ_TOKEN}`, accept: "application/json" };
  const url = new URL(p.q?.trim() ? "https://api.themoviedb.org/3/search/movie" : "https://api.themoviedb.org/3/discover/movie");
  if (p.q?.trim()) url.searchParams.set("query", p.q.trim());
  else {
    const sort = p.sort === "newest" ? "primary_release_date.desc" : p.sort === "rating" ? "vote_average.desc" : "popularity.desc";
    url.searchParams.set("sort_by", sort);
    url.searchParams.set("vote_count.gte", p.sort === "rating" ? "1000" : "200");
    if (p.runtime) url.searchParams.set("with_runtime.lte", p.runtime);
    if (p.providers) {
      url.searchParams.set("with_watch_providers", p.providers);
      url.searchParams.set("watch_region", p.region ?? "CA");
      url.searchParams.set("with_watch_monetization_types", "flatrate|free|ads");
    }
    if (p.mood) url.searchParams.set("with_genres", MOODS.find((m) => m.key === p.mood)!.genres);
    if (p.language) url.searchParams.set("with_original_language", p.language);
  }
  url.searchParams.set("include_adult", "false");
  const res = await fetch(url, { headers });
  if (!res.ok) throw new Error(`TMDB ${res.status}`);
  let results = ((await res.json()) as { results: TMResult[] }).results.filter((r) => r.poster_path);
  if (p.q?.trim() && p.mood) {
    const ids = MOODS.find((m) => m.key === p.mood)!.genres.split("|").map(Number);
    results = results.filter((r) => r.genre_ids.some((g) => ids.includes(g)));
  }
  if (p.decade) results = results.filter((r) => Math.floor((Number((r.release_date ?? "").slice(0, 4)) || 0) / 10) * 10 === Number(p.decade));
  if (p.q?.trim() && p.language) results = results.filter((r) => r.original_language === p.language);
  return results.map(toFilm);
}

/** A page of films and how many match in all. Without the api there is only the page, so the total is its length. */
export async function searchFilms(p: SearchParams): Promise<{ films: Film[]; total: number }> {
  "use cache";
  cacheLife("minutes");
  const qs = new URLSearchParams();
  if (p.q?.trim()) qs.set("q", p.q.trim());
  if (p.mood) qs.set("mood", p.mood);
  if (p.runtime) qs.set("runtimeMax", p.runtime);
  if (p.decade) qs.set("decade", p.decade);
  if (p.language) qs.set("language", p.language);
  if (p.sort) qs.set("sort", p.sort);
  if (p.providers) {
    qs.set("providers", p.providers);
    qs.set("region", p.region ?? "CA");
  }
  const fromApi = await apiGet<Film[]>(`/api/movies/search?${qs}`);
  if (fromApi) return { films: fromApi.data, total: Number(fromApi.headers.get("x-total-count")) || fromApi.data.length };

  const only = (films: Film[]) => ({ films, total: films.length });
  if (!process.env.TMDB_READ_TOKEN) return only(sampleSearch(p));
  try {
    return only(await tmdbSearch(p));
  } catch {
    return only(sampleSearch(p));
  }
}
