import type { TmdbMovie, TmdbOffers, TmdbProvider } from "./tmdb.ts";

/** One film as the catalogue stores it, already mapped from TMDB. */
export interface MovieRow {
  id: number;
  title: string;
  originalTitle: string | null;
  overview: string | null;
  tagline: string | null;
  releaseDate: string | null;
  runtime: number | null;
  originalLanguage: string;
  popularity: number | null;
  voteAverage: number | null;
  voteCount: number | null;
  posterPath: string | null;
  backdropPath: string | null;
  logoPath: string | null;
  genres: string[];
  keywords: string[];
  countries: string[];
  certifications: Record<string, string>;
}

export interface PersonRow {
  id: number;
  name: string;
  profilePath: string | null;
}

/** role is "cast" or "director"; billing is the cast order. */
export interface CreditRow {
  personId: number;
  role: "cast" | "director";
  character: string | null;
  billing: number | null;
}

/** kind is flatrate, free, ads, rent or buy. */
export interface OfferRow {
  region: string;
  provider: TmdbProvider;
  kind: string;
}

export interface ReleaseRow {
  region: string;
  type: number;
  date: string;
}

export interface MovieBundle {
  movie: MovieRow;
  people: PersonRow[];
  credits: CreditRow[];
  offers: OfferRow[];
  releases: ReleaseRow[];
}

const TOP_CAST = 10;
const CERT_REGIONS = ["IN", "US", "CA", "GB"];
const KINDS = ["flatrate", "free", "ads", "rent", "buy"] as const;

/** A TMDB date ("2026-11-02", or with a time) as YYYY-MM-DD, or null when it is missing or not a real date. */
function day(s: string | undefined | null): string | null {
  if (!s || s.length < 10) return null;
  const d = s.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return null;
  const [y, m, dd] = d.split("-").map(Number);
  const t = new Date(0);
  t.setUTCFullYear(y, m - 1, dd);
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === dd ? d : null; // 2026-02-30 is not a date
}

/** Pure mapping from TMDB's detail response to catalogue rows. No I/O. */
export function mapMovie(m: TmdbMovie, regions: string[]): MovieBundle {
  const people = new Map<number, PersonRow>();
  let credits: CreditRow[] = [];
  if (m.credits) {
    for (const c of m.credits.crew ?? []) {
      if (c.job !== "Director") continue;
      if (!people.has(c.id)) people.set(c.id, { id: c.id, name: c.name, profilePath: c.profile_path ?? null });
      credits.push({ personId: c.id, role: "director", character: null, billing: null });
    }
    const cast = m.credits.cast ?? [];
    for (let i = 0; i < Math.min(TOP_CAST, cast.length); i++) {
      const c = cast[i];
      if (!people.has(c.id)) people.set(c.id, { id: c.id, name: c.name, profilePath: c.profile_path ?? null });
      credits.push({ personId: c.id, role: "cast", character: c.character ?? null, billing: c.order ?? i });
    }
  }
  const credited = new Set<string>(); // a person who both directs and acts keeps one row per role
  credits = credits.filter((c) => {
    const key = `${c.personId}${c.role}`;
    return credited.has(key) ? false : (credited.add(key), true);
  });

  const certs: Record<string, string> = {};
  const releases: ReleaseRow[] = [];
  for (const r of m.release_dates?.results ?? []) {
    for (const d of r.release_dates ?? []) {
      if (CERT_REGIONS.includes(r.iso_3166_1) && d.certification && d.certification.trim() !== "" && !(r.iso_3166_1 in certs)) certs[r.iso_3166_1] = d.certification;
      const date = day(d.release_date);
      if (regions.includes(r.iso_3166_1) && date) releases.push({ region: r.iso_3166_1, type: d.type, date });
    }
  }

  const offers: OfferRow[] = [];
  for (const [region, o] of Object.entries(m["watch/providers"]?.results ?? {})) {
    if (!regions.includes(region)) continue;
    for (const kind of KINDS) for (const provider of (o as TmdbOffers)[kind] ?? []) offers.push({ region, provider, kind });
  }

  const logos = (m.images?.logos ?? []).filter((l) => l.iso_639_1 == null || l.iso_639_1 === "en");
  const logo = logos.reduce<(typeof logos)[number] | null>((best, l) => (best && (best.vote_average ?? 0) >= (l.vote_average ?? 0) ? best : l), null);

  const movie: MovieRow = {
    id: m.id,
    title: m.title,
    originalTitle: m.original_title ?? null,
    overview: m.overview ?? null,
    tagline: m.tagline ?? null,
    releaseDate: day(m.release_date),
    runtime: m.runtime != null && m.runtime > 0 ? m.runtime : null,
    originalLanguage: m.original_language ?? "xx",
    popularity: m.popularity ?? null,
    voteAverage: m.vote_average ?? null,
    voteCount: m.vote_count ?? null,
    posterPath: m.poster_path ?? null,
    backdropPath: m.backdrop_path ?? null,
    logoPath: logo?.file_path ?? null,
    genres: (m.genres ?? []).map((g) => g.name),
    keywords: (m.keywords?.keywords ?? []).map((k) => k.name),
    countries: (m.production_countries ?? []).map((c) => c.name).filter((n): n is string => n != null),
    certifications: certs,
  };
  return { movie, people: [...people.values()], credits, offers, releases };
}
