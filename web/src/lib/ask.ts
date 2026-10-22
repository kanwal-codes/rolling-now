import { MOODS, type Film, type MoodKey } from "./types";
import { sampleFilms } from "./sample";
// The offline engine: keyword rules over sample data or TMDB genres. Used only when the api (and Claude) is not available.
export type Criteria = {
  moods: MoodKey[];
  exclude: MoodKey[];
  maxRuntime?: number;
  yearMin?: number;
  yearMax?: number;
  language?: "silent" | "english" | "hindi";
};
type AskResult = { film: Film; reason: string; moods: MoodKey[] };
type AskResponse = { criteria: Criteria; reply: string; results: AskResult[] };
export const emptyLegacy: Criteria = { moods: [], exclude: [] };

const WORDS: Record<MoodKey, RegExp> = {
  cozy: /\b(cozy|cosy|relax\w*|comfort\w*|warm|gentle|calm|easy|wholesome|feel[- ]good|heartwarming)\b/,
  lively: /\b(funny|fun|laugh\w*|comedy|comedies|lively|upbeat|silly|light[- ]?hearted|entertaining)\b/,
  romantic: /\b(romantic|romance|date night|love story|love)\b/,
  thoughtful: /\b(thoughtful|deep|thought[- ]provoking|meaningful|sad|melancholy|moving|emotional)\b/,
  tense: /\b(tense|thriller|suspense\w*|edge of|gripping|intense|chase)\b/,
  eerie: /\b(scary|horror|eerie|creepy|spooky|haunting|dark)\b/,
};

const NUM: Record<string, number> = { one: 1, two: 2, three: 3, an: 1 };

export function parse(message: string, prev: Criteria): Criteria {
  const m = message.toLowerCase();
  const next: Criteria = { ...prev, moods: [...prev.moods], exclude: [...prev.exclude] };

  // "nothing sad", "not scary", "no horror": everything after a negation word, up to a comma or period.
  const negated = Array.from(m.matchAll(/\b(?:nothing|not|no|without|avoid|less)\s+([^,.;]+)/g)).map((x) => x[1]);
  const negText = negated.join(" ");
  const positive = negated.reduce((s, n) => s.replace(n, " "), m);

  const found = (MOODS.map((x) => x.key) as MoodKey[]).filter((k) => WORDS[k].test(positive));
  const excluded = (MOODS.map((x) => x.key) as MoodKey[]).filter((k) => WORDS[k].test(negText));
  if (/\bsurprise me\b/.test(m)) {
    const pool = MOODS.map((x) => x.key);
    next.moods = [pool[Math.floor(Math.random() * pool.length)]];
  } else if (found.length) {
    next.moods = found;
  }
  for (const k of excluded) {
    if (!next.exclude.includes(k)) next.exclude.push(k);
    next.moods = next.moods.filter((x) => x !== k);
  }

  // Runtime: "under 90 minutes", "less than two hours", "short", "quick".
  const mins = m.match(/(?:under|less than|shorter than|max|within|below)\s+(\d+)\s*(?:min|minutes|mins)/);
  const hours = m.match(/(?:under|less than|shorter than|max|within|below)\s+(\d+|one|two|three|an)\s*(?:hour|hours|hr|hrs)/);
  if (mins) next.maxRuntime = Number(mins[1]);
  else if (hours) next.maxRuntime = (NUM[hours[1]] ?? Number(hours[1])) * 60;
  else if (/\b(short|quick|brief)\b/.test(m) || /\bshorter\b/.test(m)) next.maxRuntime = Math.min(next.maxRuntime ?? 120, 90);

  if (/\b(newer|recent|modern)\b/.test(m)) next.yearMin = process.env.TMDB_READ_TOKEN ? 2010 : 1950;
  if (/\b(older|classic|vintage|old)\b/.test(m)) next.yearMax = 1960;
  if (/\bsilent\b/.test(m)) next.language = "silent";
  else if (/\bhindi\b/.test(m)) next.language = "hindi";
  else if (/\benglish\b/.test(m)) next.language = "english";
  if (/\bfunnier\b/.test(m) && !next.moods.includes("lively")) next.moods.push("lively");
  return next;
}

export function describe(c: Criteria): string[] {
  const out: string[] = [];
  for (const k of c.moods) out.push(MOODS.find((x) => x.key === k)!.label);
  for (const k of c.exclude) out.push(`Not ${MOODS.find((x) => x.key === k)!.label.toLowerCase()}`);
  if (c.maxRuntime) out.push(`Under ${c.maxRuntime >= 120 && c.maxRuntime % 60 === 0 ? `${c.maxRuntime / 60} hours` : `${c.maxRuntime} min`}`);
  if (c.language) out.push(c.language[0].toUpperCase() + c.language.slice(1));
  if (c.yearMax) out.push(`Before ${c.yearMax + 1}`);
  if (c.yearMin) out.push(`After ${c.yearMin - 1}`);
  return out;
}

function reasonFor(f: Film & { runtime?: number }, moods: MoodKey[], c: Criteria, lang?: string): string {
  const parts: string[] = [];
  const hit = moods.filter((m) => c.moods.includes(m));
  if (hit.length) parts.push(hit.map((m) => MOODS.find((x) => x.key === m)!.label.toLowerCase()).join(" and "));
  if (f.runtime) parts.push(c.maxRuntime ? `${f.runtime} min, inside your ${c.maxRuntime >= 120 && c.maxRuntime % 60 === 0 ? `${c.maxRuntime / 60} hour` : `${c.maxRuntime} minute`} limit` : `${f.runtime} min`);
  if (lang && c.language) parts.push(lang.toLowerCase());
  if (!parts.length) return "A well-regarded pick that fits what you asked for.";
  const s = parts.join(", ");
  return s[0].toUpperCase() + s.slice(1) + ".";
}

function fromSample(c: Criteria): AskResult[] {
  return sampleFilms()
    .filter((d) => {
      if (c.exclude.some((e) => d.moods.includes(e))) return false;
      if (c.maxRuntime && d.runtime && d.runtime > c.maxRuntime) return false;
      if (c.yearMax && d.year > c.yearMax) return false;
      if (c.yearMin && d.year < c.yearMin) return false;
      if (c.language && (d.language ?? "").toLowerCase() !== c.language) return false;
      if (c.moods.length && !c.moods.some((m) => d.moods.includes(m))) return false;
      return true;
    })
    .map((d) => ({ d, score: d.moods.filter((m) => c.moods.includes(m)).length * 10 + (d.score ?? 0) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 6)
    .map(({ d }) => ({ film: d, moods: d.moods, reason: reasonFor(d, d.moods, c, d.language) }));
}

type TMResult = { id: number; title: string; release_date?: string; overview: string; poster_path: string | null; backdrop_path: string | null; genre_ids: number[] };

async function fromTmdb(c: Criteria): Promise<AskResult[]> {
  const genreIds = (keys: MoodKey[]) => MOODS.filter((m) => keys.includes(m.key)).flatMap((m) => m.genres.split("|"));
  const url = new URL("https://api.themoviedb.org/3/discover/movie");
  const want = c.moods.length ? c.moods : (MOODS.map((m) => m.key) as MoodKey[]);
  url.searchParams.set("with_genres", Array.from(new Set(genreIds(want))).join("|"));
  if (c.exclude.length) url.searchParams.set("without_genres", Array.from(new Set(genreIds(c.exclude))).join(","));
  if (c.maxRuntime) url.searchParams.set("with_runtime.lte", String(c.maxRuntime));
  if (c.yearMin) url.searchParams.set("primary_release_date.gte", `${c.yearMin}-01-01`);
  if (c.yearMax) url.searchParams.set("primary_release_date.lte", `${c.yearMax}-12-31`);
  if (c.language === "hindi") url.searchParams.set("with_original_language", "hi");
  if (c.language === "english") url.searchParams.set("with_original_language", "en");
  url.searchParams.set("sort_by", "popularity.desc");
  url.searchParams.set("vote_count.gte", "300");
  url.searchParams.set("include_adult", "false");
  const res = await fetch(url, { headers: { Authorization: `Bearer ${process.env.TMDB_READ_TOKEN}`, accept: "application/json" } });
  if (!res.ok) throw new Error(`TMDB ${res.status}`);
  const data = (await res.json()) as { results: TMResult[] };
  return data.results
    .filter((r) => r.poster_path)
    .slice(0, 6)
    .map((r) => {
      const moods = MOODS.filter((m) => m.genres.split("|").some((g) => r.genre_ids.includes(Number(g)))).map((m) => m.key);
      const film: Film = {
        id: String(r.id),
        title: r.title,
        year: Number((r.release_date ?? "").slice(0, 4)) || 0,
        overview: r.overview,
        tagline: "",
        poster: `https://image.tmdb.org/t/p/w500${r.poster_path}`,
        backdrop: r.backdrop_path ? `https://image.tmdb.org/t/p/w1280${r.backdrop_path}` : null,
        thumb: r.backdrop_path ? `https://image.tmdb.org/t/p/w780${r.backdrop_path}` : null,
        logo: null,
      };
      return { film, moods, reason: reasonFor(film, moods, c) };
    });
}

export async function run(criteria: Criteria): Promise<AskResponse> {
  let results: AskResult[];
  try {
    results = process.env.TMDB_READ_TOKEN ? await fromTmdb(criteria) : fromSample(criteria);
  } catch {
    results = fromSample(criteria);
  }
  const chips = describe(criteria);
  const reply = results.length
    ? `Here ${results.length === 1 ? "is one" : `are ${results.length}`} that fit${chips.length ? `: ${chips.join(", ").toLowerCase()}` : ""}.`
    : "Nothing matches all of that. Try removing one of the filters.";
  return { criteria, reply, results };
}
