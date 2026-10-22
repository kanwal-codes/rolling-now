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
type AskResult = { film: Film; reason: string; facts: string[]; moods: MoodKey[] };
type AskResponse = { criteria: Criteria; reply: string; results: AskResult[] };
export const emptyLegacy: Criteria = { moods: [], exclude: [] };

const WORDS: Record<MoodKey, RegExp> = {
  cozy: /\b(cozy|cosy|relax\w*|comfort\w*|warm|gentle|calm|easy|wholesome|feel[- ]good|heartwarming|family|kids?|animated|cartoons?)\b/,
  lively: /\b(funny|fun|laugh\w*|comed\w+|lively|upbeat|silly|hilarious|party|light[- ]?hearted|entertaining)\b/,
  romantic: /\b(romantic|romance|date night|love story|love)\b/,
  thoughtful: /\b(thoughtful|deep|thought[- ]provoking|mind[- ]?bending|smart|meaningful|sad|melancholy|moving|emotional|drama\w*)\b/,
  tense: /\b(tense|thrill\w*|suspense\w*|edge of|gripping|intense|chase|action|crime|mystery|heist)\b/,
  eerie: /\b(scary|horror|eerie|creepy|spooky|haunting|dark|ghosts?|zombies?|vampires?)\b/,
};

const NUM: Record<string, number> = { one: 1, two: 2, three: 3, an: 1 };

const GREETING = /^\s*(hi|hello|hey|hiya|yo|sup|hola|howdy|good (morning|afternoon|evening)|what'?s up|help)\b[\s!.?]*$/;
// Said on purpose: no filter, just show me something.
const OPEN = /\b(popular|trending|anything|whatever|you pick|your choice|no idea|not sure)\b/;

/** True when the message gave us nothing to go on, so asking a question beats guessing. */
export const isGreeting = (message: string) => GREETING.test(message.toLowerCase());
export const isBlank = (message: string, c: Criteria) =>
  !OPEN.test(message.toLowerCase()) && !c.moods.length && !c.exclude.length && !c.maxRuntime && !c.yearMin && !c.yearMax && !c.language;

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

/** The first sentence of the film's description, trimmed. Better than a canned line when nothing else matched. */
const gist = (overview: string) => {
  const s = (overview ?? "").split(/(?<=[.!?])\s/)[0] ?? "";
  return s.length > 130 ? `${s.slice(0, s.lastIndexOf(" ", 127))}...` : s;
};

/** A line about the film (its own description, trimmed) plus short facts for the tags, e.g. "Lively", "88 min". */
function reasonFor(f: Film & { runtime?: number }, moods: MoodKey[], c: Criteria, lang?: string): { reason: string; facts: string[] } {
  const facts = moods.filter((m) => c.moods.includes(m)).map((m) => MOODS.find((x) => x.key === m)!.label);
  if (f.runtime) facts.push(`${f.runtime} min`);
  if (lang && c.language) facts.push(lang[0].toUpperCase() + lang.slice(1));
  return { reason: gist(f.overview) || "A well-regarded pick that fits what you asked for.", facts };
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
    .map(({ d }) => ({ film: d, moods: d.moods, ...reasonFor(d, d.moods, c, d.language) }));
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
      return { film, moods, ...reasonFor(film, moods, c) };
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
    ? chips.length
      ? `Here ${results.length === 1 ? "is one" : `are ${results.length}`} that fit: ${chips.join(", ").toLowerCase()}.`
      : "Here is what is popular right now."
    : "Nothing matches all of that. Try removing one of the filters.";
  return { criteria, reply, results };
}
