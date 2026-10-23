import { CERTIFICATIONS, GENRES } from "../chat/criteria.ts";

export interface Named {
  id: number;
  name: string;
}

/**
 * What a person says outright, as opposed to taste we learn (SPEC 6). Avoided genres, the earliest era and the rating and length caps filter; loved genres,
 * countries and people lift films in rankings. Languages live in their own profile field.
 */
export interface Preferences {
  avoidGenres: string[];
  likeGenres: string[];
  yearMin: number | null;
  likeCountries: string[];
  likePeople: Named[];
  certificationMax: string | null;
  runtimeMax: number | null;
  onlyMyServices: boolean;
}

export const NONE: Preferences = { avoidGenres: [], likeGenres: [], yearMin: null, likeCountries: [], likePeople: [], certificationMax: null, runtimeMax: null, onlyMyServices: false };

export const prefsEmpty = (p: Preferences) =>
  !p.avoidGenres.length && !p.likeGenres.length && p.yearMin == null && !p.likeCountries.length && !p.likePeople.length && p.certificationMax == null && p.runtimeMax == null && !p.onlyMyServices;

/** Anything that should shape what is recommended before a single film has been rated. */
export const hasLikes = (p: Preferences) => p.likeGenres.length > 0 || p.likeCountries.length > 0 || p.likePeople.length > 0;

/** Read from untrusted JSON, so every value is checked against what we know. */
export function preferencesOf(m: unknown): Preferences {
  if (!m || typeof m !== "object" || Array.isArray(m) || !Object.keys(m).length) return NONE;
  const o = m as Record<string, unknown>;
  const avoid = genres(o.avoidGenres);
  const like = genres(o.likeGenres).filter((g) => !avoid.includes(g)); // a genre cannot be both
  const people: Named[] = [];
  if (Array.isArray(o.likePeople)) {
    for (const p of o.likePeople) {
      const x = p as Record<string, unknown> | null;
      if (x && typeof x.id === "number" && typeof x.name === "string" && x.name.trim() !== "" && people.length < 12) {
        people.push({ id: Math.trunc(x.id), name: x.name.trim().slice(0, 60) });
      }
    }
  }
  const countries: string[] = [];
  if (Array.isArray(o.likeCountries)) {
    for (const s of o.likeCountries) {
      if (typeof s === "string" && s.trim() !== "" && s.length <= 40 && countries.length < 12 && !countries.includes(s.trim())) countries.push(s.trim());
    }
  }
  return {
    avoidGenres: avoid,
    likeGenres: like,
    yearMin: range(o.yearMin, 1900, new Date().getFullYear()),
    likeCountries: countries,
    likePeople: people,
    certificationMax: typeof o.certificationMax === "string" && CERTIFICATIONS.includes(o.certificationMax) ? o.certificationMax : null,
    runtimeMax: range(o.runtimeMax, 40, 400),
    onlyMyServices: o.onlyMyServices === true,
  };
}

function genres(v: unknown): string[] {
  const out: string[] = [];
  if (Array.isArray(v)) for (const x of v) if (typeof x === "string" && GENRES.includes(x) && !out.includes(x)) out.push(x);
  return out;
}

function range(v: unknown, min: number, max: number): number | null {
  if (typeof v !== "number" || !Number.isFinite(v)) return null;
  const n = Math.trunc(v);
  return n < min || n > max ? null : n;
}
