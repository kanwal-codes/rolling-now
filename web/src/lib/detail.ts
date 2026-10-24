import { cacheLife } from "next/cache";
import { MOODS, type Film, type FilmDetail, type MoodKey, type Provider, type RegionAvailability } from "./types";
import { api } from "./api";
import { sampleDetail } from "./sample";

type TMDetail = {
  id: number;
  title: string;
  release_date?: string;
  overview: string;
  tagline: string;
  runtime: number | null;
  vote_average: number;
  vote_count: number;
  original_language: string;
  poster_path: string | null;
  backdrop_path: string | null;
  genres: { id: number; name: string }[];
  production_countries: { name: string }[];
  spoken_languages: { english_name: string }[];
  credits?: {
    cast: { id: number; name: string; character: string; profile_path: string | null }[];
    crew: { id: number; name: string; job: string; profile_path?: string | null }[];
  };
  images?: { logos: { file_path: string; iso_639_1: string | null; vote_average: number }[] };
  similar?: { results: { id: number; title: string; release_date?: string; overview: string; poster_path: string | null; backdrop_path: string | null }[] };
  release_dates?: { results: { iso_3166_1: string; release_dates: { certification: string }[] }[] };
  "watch/providers"?: { results: Record<string, { link?: string; flatrate?: TMProvider[]; free?: TMProvider[]; ads?: TMProvider[]; rent?: TMProvider[]; buy?: TMProvider[] }> };
};

type TMProvider = { provider_id: number; provider_name: string; logo_path: string | null };

const img = (p: string | null, size: string) => (p ? `https://image.tmdb.org/t/p/${size}${p}` : null);

function moodsFor(genreIds: number[]): MoodKey[] {
  return MOODS.filter((m) => m.genres.split("|").some((g) => genreIds.includes(Number(g)))).map((m) => m.key);
}

const prov = (l?: TMProvider[]): Provider[] => (l ?? []).map((p) => ({ id: p.provider_id, name: p.provider_name, logo: img(p.logo_path, "w92") }));

function availabilityFrom(results: NonNullable<TMDetail["watch/providers"]>["results"]): Record<string, RegionAvailability> {
  return Object.fromEntries(
    Object.entries(results).map(([region, r]) => [
      region,
      { link: r.link, flatrate: prov(r.flatrate), free: prov(r.free), ads: prov(r.ads), rent: prov(r.rent), buy: prov(r.buy) },
    ]),
  );
}

// The behind-the-camera credits worth listing, in the order they are shown.
const KEY_JOBS = ["Director", "Screenplay", "Writer", "Producer", "Director of Photography", "Original Music Composer", "Editor"];
function keyCrew(crew: { id: number; name: string; job: string; profile_path?: string | null }[]) {
  const seen = new Set<string>();
  return crew
    .filter((c) => KEY_JOBS.includes(c.job) && !seen.has(`${c.id}:${c.job}`) && seen.add(`${c.id}:${c.job}`))
    .sort((a, b) => KEY_JOBS.indexOf(a.job) - KEY_JOBS.indexOf(b.job))
    .slice(0, 16)
    .map((c) => ({ id: String(c.id), name: c.name, role: c.job, photo: img(c.profile_path ?? null, "w185") }));
}

export async function getFilmDetail(id: string): Promise<FilmDetail | null> {
  "use cache";
  cacheLife("hours");

  const fromApi = await api<FilmDetail>(`/api/movies/${encodeURIComponent(id)}`);
  if (fromApi) return fromApi;

  // The api did not answer (down, or no such film there): this stand-in has no trailer, streaming or tags, so it is kept for minutes, not hours, and the real thing takes over once the api is back.
  cacheLife("minutes");
  if (!process.env.TMDB_READ_TOKEN) return sampleDetail(id);
  try {
    const url = new URL(`https://api.themoviedb.org/3/movie/${encodeURIComponent(id)}`);
    url.searchParams.set("append_to_response", "credits,images,similar,release_dates,watch/providers");
    url.searchParams.set("include_image_language", "en,null");
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${process.env.TMDB_READ_TOKEN}`, accept: "application/json" },
    });
    if (!res.ok) return sampleDetail(id);
    const d = (await res.json()) as TMDetail;
    const logos = (d.images?.logos ?? []).filter((l) => l.iso_639_1 === "en" || l.iso_639_1 === null);
    logos.sort((a, b) => b.vote_average - a.vote_average);
    const certs = d.release_dates?.results ?? [];
    const cert = (certs.find((r) => r.iso_3166_1 === "CA") ?? certs.find((r) => r.iso_3166_1 === "US"))?.release_dates.find(
      (r) => r.certification,
    )?.certification;
    const similar: Film[] = (d.similar?.results ?? [])
      .filter((s) => s.poster_path)
      .slice(0, 10)
      .map((s) => ({
        id: String(s.id),
        title: s.title,
        year: Number((s.release_date ?? "").slice(0, 4)) || 0,
        overview: s.overview,
        tagline: "",
        poster: img(s.poster_path, "w500"),
        backdrop: img(s.backdrop_path, "w1280"),
        thumb: img(s.backdrop_path, "w780"),
        logo: null,
      }));
    return {
      id: String(d.id),
      title: d.title,
      year: Number((d.release_date ?? "").slice(0, 4)) || 0,
      runtime: d.runtime ?? undefined,
      overview: d.overview,
      tagline: d.tagline,
      poster: img(d.poster_path, "w500"),
      backdrop: img(d.backdrop_path, "w1280"),
      thumb: img(d.backdrop_path, "w780"),
      logo: img(logos[0]?.file_path ?? null, "w500"),
      genres: d.genres.map((g) => g.name),
      directors: (d.credits?.crew ?? []).filter((c) => c.job === "Director").map((c) => ({ id: String(c.id), name: c.name })),
      cast: (d.credits?.cast ?? []).slice(0, 40).map((c) => ({ id: String(c.id), name: c.name, role: c.character, photo: img(c.profile_path, "w185") })),
      crew: keyCrew(d.credits?.crew ?? []),
      score: Math.round(d.vote_average * 10) / 10,
      votes: d.vote_count,
      certification: cert,
      releaseDate: d.release_date,
      language: d.spoken_languages[0]?.english_name,
      countries: d.production_countries.map((c) => c.name),
      moods: moodsFor(d.genres.map((g) => g.id)),
      similar,
      availability: availabilityFrom(d["watch/providers"]?.results ?? {}),
    };
  } catch {
    return sampleDetail(id);
  }
}
