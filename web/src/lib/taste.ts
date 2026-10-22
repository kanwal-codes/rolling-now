import { MOODS, type MoodKey } from "./types";
import type { Entry } from "./library";

export type Profile = {
  watched: number;
  loved: number;
  saved: number;
  moods: { key: MoodKey; n: number }[];
  decades: { decade: number; n: number }[];
  directors: { name: string; n: number }[];
  verdicts: number[]; // counts for the four verdicts, lowest to highest
  posters: string[];
};

const top = <T,>(counts: Map<T, number>, n: number) => [...counts].sort((a, b) => b[1] - a[1]).slice(0, n);
const tally = <T,>(items: T[]) => items.reduce((m, k) => m.set(k, (m.get(k) ?? 0) + 1), new Map<T, number>());

export function buildProfile(entries: Entry[]): Profile {
  const liked = entries.filter((e) => e.rating === "love" || e.saved || (e.verdict ?? 0) >= 2);
  const strong = entries.filter((e) => e.rating === "love" || e.verdict === 3);
  return {
    watched: entries.filter((e) => e.watched).length,
    loved: strong.length,
    saved: entries.filter((e) => e.saved).length,
    moods: top(tally(liked.flatMap((e) => e.moods)), 6).map(([key, n]) => ({ key, n })),
    decades: top(tally(liked.filter((e) => e.film.year).map((e) => Math.floor(e.film.year / 10) * 10)), 5).map(([decade, n]) => ({ decade, n })),
    directors: top(tally(liked.flatMap((e) => e.directors)), 5).map(([name, n]) => ({ name, n })),
    verdicts: [0, 1, 2, 3].map((v) => entries.filter((e) => e.verdict === v).length),
    posters: [...strong, ...liked.filter((e) => !strong.includes(e))]
      .map((e) => e.film.poster)
      .filter((p): p is string => !!p)
      .slice(0, 5),
  };
}

// Share links carry the whole profile in the URL, so nothing is stored on a server.
export const encodeProfile = (p: Profile) => encodeURIComponent(btoa(encodeURIComponent(JSON.stringify(p))));

const okPoster = (s: unknown): s is string => typeof s === "string" && (s.startsWith("https://image.tmdb.org/t/p/") || /^\/sample\/[\w-]+\.jpg$/.test(s));
const num = (n: unknown) => typeof n === "number" && Number.isFinite(n) && n >= 0 && n < 1e6;

// Shared links are untrusted input: keep only well-formed fields and allowed image hosts.
export function decodeProfile(s: string): Profile | null {
  try {
    const d = JSON.parse(decodeURIComponent(atob(decodeURIComponent(s)))) as Profile;
    const moods = MOODS.map((m) => m.key);
    return {
      watched: num(d.watched) ? d.watched : 0,
      loved: num(d.loved) ? d.loved : 0,
      saved: num(d.saved) ? d.saved : 0,
      moods: (d.moods ?? []).filter((m) => moods.includes(m.key) && num(m.n)).slice(0, 6),
      decades: (d.decades ?? []).filter((x) => num(x.decade) && num(x.n)).slice(0, 5),
      directors: (d.directors ?? []).filter((x) => typeof x.name === "string" && num(x.n)).map((x) => ({ name: x.name.slice(0, 60), n: x.n })).slice(0, 5),
      verdicts: [0, 1, 2, 3].map((i) => (num(d.verdicts?.[i]) ? d.verdicts[i] : 0)),
      posters: (d.posters ?? []).filter(okPoster).slice(0, 5),
    };
  } catch {
    return null;
  }
}

export function headline(p: Profile): string | null {
  const mood = MOODS.find((m) => m.key === p.moods[0]?.key)?.label.toLowerCase();
  if (!mood) return null;
  const decade = p.decades[0]?.decade;
  return decade ? `Mostly ${mood}, with a soft spot for the ${decade}s.` : `Mostly ${mood}.`;
}
