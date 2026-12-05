import { CONTEXTS, ENDING, HUMOR, MAX_MOODS, MOODS } from "../enrich/vocabulary.ts";
import type { Preferences } from "../personalize/preferences.ts";

export const GENRES = ["Action", "Adventure", "Animation", "Comedy", "Crime", "Documentary", "Drama", "Family", "Fantasy", "History", "Horror", "Music", "Mystery", "Romance", "Science Fiction", "TV Movie", "Thriller", "War", "Western"];
export const LANGUAGES = ["hi", "en"];
/** Ordered least to most restrictive audience, shared by Canada and the US. */
export const CERTIFICATIONS = ["G", "PG", "PG-13", "R", "NC-17"];
export const INTENTS = ["search", "surprise", "similar_to", "refine", "clarify"];
export const NOVELTY = ["low", "medium", "high"];

export const SEARCH = "search";
export const SURPRISE = "surprise";
export const SIMILAR_TO = "similar_to";
export const CLARIFY = "clarify";

/**
 * What the user is asking for, as structured data. Hard fields filter; soft fields score and never filter (SPEC 5.2).
 * The client sends the previous Criteria back with each message, so the server stays stateless.
 */
export interface Criteria {
  intentType: string;
  languages: string[];
  genresInclude: string[];
  genresExclude: string[];
  runtimeMin: number | null;
  runtimeMax: number | null;
  yearMin: number | null;
  yearMax: number | null;
  certificationMax: string | null;
  people: string[];
  peopleExclude: string[]; // actors and directors they said no to
  moods: string[];
  energyMax: number | null;
  emotionalIntensityMax: number | null;
  romanceLevelMin: number | null;
  humor: string[];
  suspenseMax: number | null;
  ending: string | null;
  context: string | null;
  vibeText: string | null;
  avoidText: string | null;
  similarToTitle: string | null;
  novelty: string;
  clarification: string | null;
}

export const emptyCriteria = (): Criteria => ({
  intentType: SEARCH,
  languages: [],
  genresInclude: [],
  genresExclude: [],
  runtimeMin: null,
  runtimeMax: null,
  yearMin: null,
  yearMax: null,
  certificationMax: null,
  people: [],
  peopleExclude: [],
  moods: [],
  energyMax: null,
  emotionalIntensityMax: null,
  romanceLevelMin: null,
  humor: [],
  suspenseMax: null,
  ending: null,
  context: null,
  vibeText: null,
  avoidText: null,
  similarToTitle: null,
  novelty: "low",
  clarification: null,
});

/**
 * Standing preferences as defaults: avoided genres are excluded unless this request names the genre, and the earliest year, rating cap and length cap apply
 * unless the request says something of its own about years, rating or length. What the person asks for right now always wins.
 */
export function withPreferences(c: Criteria, p: Preferences | null | undefined): Criteria {
  if (!p || isEmptyPreferences(p)) return c;
  const exclude = [...c.genresExclude];
  for (const g of p.avoidGenres) if (!c.genresInclude.includes(g) && !exclude.includes(g)) exclude.push(g);
  return {
    ...c,
    genresExclude: exclude,
    yearMin: c.yearMin != null || c.yearMax != null ? c.yearMin : p.yearMin,
    certificationMax: c.certificationMax ?? p.certificationMax,
    runtimeMax: c.runtimeMax != null || c.runtimeMin != null ? c.runtimeMax : p.runtimeMax,
  };
}

const isEmptyPreferences = (p: Preferences) =>
  !p.avoidGenres.length && !p.likeGenres.length && p.yearMin == null && !p.likeCountries.length && !p.likePeople.length && p.certificationMax == null && p.runtimeMax == null && !p.onlyMyServices;

export const hasHardFilter = (c: Criteria) =>
  c.languages.length > 0 || c.genresInclude.length > 0 || c.genresExclude.length > 0 || c.runtimeMin != null || c.runtimeMax != null || c.yearMin != null || c.yearMax != null || c.certificationMax != null || c.people.length > 0 || c.peopleExclude.length > 0;

export const hasSoftAttribute = (c: Criteria) =>
  c.moods.length > 0 || c.energyMax != null || c.emotionalIntensityMax != null || c.romanceLevelMin != null || c.humor.length > 0 || c.suspenseMax != null || c.ending != null || c.context != null || (c.vibeText != null && c.vibeText.trim() !== "");

/** True when there is nothing to search on, so the right move is to ask one question. */
export const isEmptyRequest = (c: Criteria) => !hasHardFilter(c) && !hasSoftAttribute(c) && c.similarToTitle == null && c.intentType !== SURPRISE;

// ---- validation: the model's answer (and criteria echoed back by a client) is normalised into the allowed vocabulary

type Json = any;

/** Normalises the model's answer (snake_case JSON) into Criteria inside the allowed vocabulary. Unknown values are dropped, numbers are range-checked. */
export function normalize(n: Json): Criteria {
  const without = free(n?.people_exclude, 8);
  const barred = new Set(without.map((x) => x.toLowerCase()));
  const intent = oneOf(n?.intent_type, INTENTS);
  const novelty = oneOf(n?.novelty, NOVELTY);
  return {
    intentType: intent ?? SEARCH,
    languages: list(n?.languages, LANGUAGES, 2),
    genresInclude: list(n?.genres_include, GENRES, 4),
    genresExclude: list(n?.genres_exclude, GENRES, 6),
    runtimeMin: range(n?.runtime_min, 20, 400),
    runtimeMax: range(n?.runtime_max, 20, 400),
    yearMin: range(n?.year_min, 1900, 2100),
    yearMax: range(n?.year_max, 1900, 2100),
    certificationMax: oneOf(n?.certification_max, CERTIFICATIONS),
    people: free(n?.people, 4).filter((x) => !barred.has(x.toLowerCase())), // a name they said no to is never searched for
    peopleExclude: without,
    moods: list(n?.moods, MOODS, MAX_MOODS),
    energyMax: range(n?.energy_max, 1, 3),
    emotionalIntensityMax: range(n?.emotional_intensity_max, 1, 5),
    romanceLevelMin: range(n?.romance_level_min, 0, 3),
    humor: list(n?.humor, HUMOR, 4),
    suspenseMax: range(n?.suspense_max, 0, 3),
    ending: oneOf(n?.ending, ENDING.slice(0, 4)),
    context: oneOf(n?.context, CONTEXTS),
    vibeText: text(n?.vibe_text, 240),
    avoidText: text(n?.avoid_text, 160),
    similarToTitle: text(n?.similar_to_title, 120),
    novelty: novelty ?? "low",
    clarification: text(n?.clarification, 240),
  };
}

/** Criteria echoed back by a client are untrusted too: run them through the same checks as the model's answer. */
export function sanitize(c: Partial<Criteria> | null | undefined): Criteria {
  return normalize({
    intent_type: c?.intentType,
    languages: c?.languages,
    genres_include: c?.genresInclude,
    genres_exclude: c?.genresExclude,
    runtime_min: c?.runtimeMin,
    runtime_max: c?.runtimeMax,
    year_min: c?.yearMin,
    year_max: c?.yearMax,
    certification_max: c?.certificationMax,
    people: c?.people,
    people_exclude: c?.peopleExclude,
    moods: c?.moods,
    energy_max: c?.energyMax,
    emotional_intensity_max: c?.emotionalIntensityMax,
    romance_level_min: c?.romanceLevelMin,
    humor: c?.humor,
    suspense_max: c?.suspenseMax,
    ending: c?.ending,
    context: c?.context,
    vibe_text: c?.vibeText,
    avoid_text: c?.avoidText,
    similar_to_title: c?.similarToTitle,
    novelty: c?.novelty,
    clarification: c?.clarification,
  });
}

function oneOf(v: Json, allowed: string[]): string | null {
  if (typeof v !== "string") return null;
  const t = v.trim().toLowerCase();
  return allowed.find((a) => a.toLowerCase() === t) ?? null;
}

function list(v: Json, allowed: string[], max: number): string[] {
  const out: string[] = [];
  if (Array.isArray(v)) {
    for (const item of v) {
      const x = oneOf(item, allowed);
      if (x && !out.includes(x) && out.length < max) out.push(x);
    }
  }
  return out;
}

function free(v: Json, max: number): string[] {
  const out: string[] = [];
  if (Array.isArray(v)) {
    for (const item of v) {
      const t = text(item, 80);
      if (t && !out.includes(t) && out.length < max) out.push(t);
    }
  }
  return out;
}

function range(v: Json, min: number, max: number): number | null {
  if (typeof v !== "number" || !Number.isFinite(v)) return null;
  const n = Math.round(v);
  return n < min || n > max ? null : n;
}

function text(v: Json, maxLen: number): string | null {
  if (typeof v !== "string") return null;
  const s = v.trim();
  return s === "" ? null : s.slice(0, maxLen);
}
