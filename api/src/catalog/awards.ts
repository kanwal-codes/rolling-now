import bundled from "./awards.json" with { type: "json" };

/**
 * Film awards. TMDB has none, so they live in awards.json, which dev/build-awards.ts rebuilds after each ceremony:
 * how many Oscars a film won (and was nominated for) from Wikipedia's list of Academy Award-winning films, category names and other awards from Wikidata.
 * Only the Oscar numbers are totals. Wikidata's lists have gaps, so they name categories and are never counted.
 */
export interface AwardEntry {
  /** [Oscars won, nominations], with the year of the film. */
  o?: [number, number];
  y?: number;
  /** Won Best Picture. */
  best?: boolean;
  /** Categories won, by awarding body. */
  w?: Record<string, string[]>;
  /** Oscar categories it was nominated in, kept only for films that won none. */
  n?: string[];
}
export interface AwardData {
  built: string;
  films: Record<string, AwardEntry>;
}

export interface FilmAwards {
  /** null when the film has won no Oscar. count and nominations are null when only the category names are known. */
  oscars: { count: number | null; nominations: number | null; bestPicture: boolean; categories: string[] } | null;
  nominated: string[];
  others: { body: string; categories: string[] }[];
}

const BODIES: [string, RegExp][] = [
  ["Oscars", /^Academy Award for (Best .+)$/],
  ["BAFTA", /^BAFTA Award for (.+)$/],
  ["Golden Globes", /^Golden Globe Award for (.+)$/],
  ["Filmfare", /^Filmfare (?:(Critics) )?Award for (.+)$/],
  ["National Film Awards, India", /^National Film Award for (.+)$/],
  ["Cannes", /^(?:(Palme d'Or)|Cannes (?:Film Festival Award for )?(.+))$/],
];

/** "Academy Award for Best Picture" is { body: "Oscars", category: "Best Picture" }. Awards from other bodies are left out. */
export function category(label: string): { body: string; category: string } | null {
  for (const [body, pattern] of BODIES) {
    const m = pattern.exec(label);
    if (!m) continue;
    if (body === "Filmfare") return { body, category: m[1] ? `${m[2]} (Critics)` : m[2] };
    return { body, category: m[1] ?? m[2] };
  }
  return null;
}

const rank = (c: string) => (c === "Palme d'Or" || /^Best (Picture|Film$|Motion Picture|Feature Film)/.test(c) ? 0 : c.startsWith("Best Direct") ? 1 : 2);
/** The film itself first, then its director, then the rest by name. */
export const byWeight = (a: string, b: string) => rank(a) - rank(b) || a.localeCompare(b);

export interface OscarRow {
  /** The Wikipedia article, as in its address. Joining on this tells two films with the same title apart. */
  article: string;
  year: number;
  wins: number;
  nominations: number;
  bestPicture: boolean;
}

/** The rows of Wikipedia's "List of Academy Award-winning films" (the rendered page). Honorary awards, written "3(1)", are not counted. Rows that do not read cleanly are skipped and counted. */
export function parseOscarList(html: string): { rows: OscarRow[]; skipped: number } {
  const rows: OscarRow[] = [];
  let skipped = 0;
  for (const [, attributes, inner] of html.matchAll(/<tr\b([^>]*)>(.*?)<\/tr>/gs)) {
    const cells = [...inner.matchAll(/<td\b[^>]*>(.*?)<\/td>/gs)].map((m) => m[1]);
    if (cells.length === 0) continue; // the heading row
    const text = (s = "") => s.replace(/<sup.*?<\/sup>|<[^>]+>|\s/gs, "");
    const article = /href="\/wiki\/([^"#]+)"/.exec(cells[0] ?? "")?.[1];
    const year = /^(\d{4})/.exec(text(cells[1]))?.[1];
    const wins = /^(\d+)(?:\(\d+\))?$/.exec(text(cells[2]))?.[1];
    const nominations = /^(\d+)(?:\(\d+\))?$/.exec(text(cells[3]))?.[1];
    if (!article || !year || wins === undefined || nominations === undefined) {
      skipped++;
      continue;
    }
    if (Number(wins) > 0) rows.push({ article: decodeURIComponent(article).replace(/_/g, " "), year: Number(year), wins: Number(wins), nominations: Number(nominations), bestPicture: /EEDD82/i.test(attributes) });
  }
  return { rows, skipped };
}

/**
 * One film's finished entry, or null if there is nothing to say. Wikipedia's list of winners is complete and counted, so where Wikidata disagrees with it
 * (an Oscar for a film that is not on the list, or more categories than the film won) Wikidata's Oscar names are dropped.
 */
export function settle(entry: AwardEntry, nominated: string[]): AwardEntry | null {
  const e = { ...entry };
  const named = e.w?.["Oscars"];
  if (named && (!e.o || named.length > e.o[0])) {
    const { Oscars: _, ...rest } = e.w!;
    const kept = e.o && e.best ? { ...rest, Oscars: ["Best Picture"] } : rest;
    if (Object.keys(kept).length) e.w = kept;
    else delete e.w;
  }
  if (!e.o && nominated.length) e.n = [...nominated].sort(byWeight);
  return e.o || e.w || e.n ? e : null;
}

export class Awards {
  private readonly data: AwardData;

  constructor(data: AwardData = bundled as unknown as AwardData) {
    this.data = data;
  }

  of(id: number): FilmAwards | undefined {
    const e = this.data.films[id];
    if (!e) return undefined;
    const { Oscars: won = [], ...rest } = e.w ?? {};
    return {
      oscars: e.o || won.length ? { count: e.o?.[0] ?? null, nominations: e.o?.[1] ?? null, bestPicture: !!e.best || won.includes("Best Picture"), categories: won } : null,
      nominated: e.n ?? [],
      others: Object.entries(rest).map(([body, categories]) => ({ body, categories })),
    };
  }

  private ranked(keep: (e: AwardEntry) => boolean): number[] {
    return Object.entries(this.data.films)
      .filter(([, e]) => e.o && keep(e))
      .sort(([, a], [, b]) => b.o![0] - a.o![0] || Number(!!b.best) - Number(!!a.best) || b.o![1] - a.o![1])
      .map(([id]) => Number(id));
  }

  /** The winners at the newest ceremony on file, which is held the year after the films came out. */
  latest(): { ceremony: number; ids: number[] } {
    const year = Math.max(0, ...Object.values(this.data.films).map((e) => e.y ?? 0));
    return { ceremony: year + 1, ids: this.ranked((e) => e.y === year) };
  }

  /** Every Oscar winner, the most awarded first. */
  mostOscars(): number[] {
    return this.ranked(() => true);
  }

  /** Films with a Filmfare or a National Film Award. */
  honouredInIndia(): number[] {
    return Object.entries(this.data.films)
      .filter(([, e]) => e.w?.["Filmfare"] || e.w?.["National Film Awards, India"])
      .map(([id]) => Number(id));
  }
}
