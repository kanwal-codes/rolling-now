import { dayFromNow } from "../dates.ts";
import type { Catalog } from "../catalog/catalog.ts";
import { TAG_MOODS } from "../catalog/moods.ts";
import type { Film } from "../catalog/views.ts";
import type { Sql } from "../db.ts";
import { cosine, minMax } from "../math.ts";
import { popular, poolIds, type Pool } from "./pool.ts";
import { hasLikes, NONE, preferencesOf, type Preferences } from "./preferences.ts";
import type { TasteService, TasteStore } from "./store.ts";
import { featureScore, top, unlocked, type Taste } from "./taste.ts";

export interface Section {
  id: string;
  title: string;
  reason: string;
  films: Film[];
}

export interface Feed {
  personalised: boolean;
  sections: Section[];
}

interface Candidate {
  id: string;
  title: string;
  reason: string;
  ids: number[];
}

const MAX_SECTIONS = 8;
const PER_SECTION = 20;
const MIN_FILMS = 4;
const PRIOR_VOTES = 500;

const langName = (l: string) => (l === "hi" ? "Hindi" : "English");

/**
 * The homepage feed (SPEC 7). Personalised sections come first once a person has given at least five positive signals; editorial sections follow, and
 * are all a signed-out visitor gets. A film appears in at most one section, and watched or passed films never appear.
 */
export class FeedService {
  private readonly sql: Sql;
  private readonly store: TasteStore;
  private readonly taste: TasteService;
  private readonly catalog: Catalog;

  constructor(sql: Sql, store: TasteStore, taste: TasteService, catalog: Catalog) {
    this.sql = sql;
    this.store = store;
    this.taste = taste;
    this.catalog = catalog;
  }

  /** user is null for a visitor who is not signed in; languages is only used then. */
  async feed(user: string | null, languages: string[] | null): Promise<Feed> {
    let langs = languages ?? [];
    let t: Taste | null = null;
    let seen: number[] = [];
    let prefs = NONE;
    if (user) {
      const [u] = await this.sql`select preferences, languages from app_user where id = ${user}`;
      prefs = preferencesOf(u?.preferences);
      if (u?.languages?.length) langs = u.languages;
      t = await this.taste.compute(user);
      seen = await this.store.seen(user);
    }
    return this.assemble(user, t, prefs, langs, seen);
  }

  /** A visitor who is not signed in but has told us what they like (kept in their browser): the same rows as for an account, without anything learned. */
  forVisitor(prefs: Preferences | null, languages: string[], seen: number[]): Promise<Feed> {
    return this.assemble(null, null, prefs ?? NONE, languages, seen);
  }

  private async assemble(user: string | null, t: Taste | null, prefs: Preferences, languages: string[], seen: number[]): Promise<Feed> {
    const langs = languages.length ? languages : ["en", "hi"];
    const learned = t != null && unlocked(t);
    const personalised = learned || hasLikes(prefs); // what they said outright counts from the first minute, before anything is learned

    let sections: Candidate[] = [];
    const told: Candidate[] = [];
    if (hasLikes(prefs)) await this.preferenceSections(prefs, learned ? t : null, langs, seen, told);
    if (learned) {
      const mine = await this.personalSections(user!, t!, langs, seen, prefs);
      sections = [mine[0], ...told, ...mine.slice(1)]; // "Picked for you" first, then rows built from what they told us, then the rest
    } else {
      sections = [...told];
    }
    await this.editorialSections(langs, seen, sections, prefs);

    const used = new Set<number>();
    const out: Section[] = [];
    for (const c of sections) {
      if (out.length === MAX_SECTIONS) break;
      const ids: number[] = [];
      for (const id of c.ids) {
        if (ids.length >= PER_SECTION) break;
        if (!used.has(id)) {
          used.add(id);
          ids.push(id);
        }
      }
      if (ids.length < MIN_FILMS) {
        ids.forEach((id) => used.delete(id)); // a section that is dropped should not use up its films
        continue;
      }
      out.push({ id: c.id, title: c.title, reason: c.reason, films: await this.catalog.films(ids) });
    }
    return { personalised, sections: out };
  }

  private ids(prefs: Preferences, p: Pool) {
    return poolIds(this.sql, p, prefs, null, null);
  }

  /** Rows built from what the person said outright: people they like, genres they like, a country they like. Ranked by taste once there is any. */
  private async preferenceSections(prefs: Preferences, t: Taste | null, langs: string[], seen: number[], out: Candidate[]) {
    const base = popular(langs, [...seen], 300);
    for (const person of prefs.likePeople.slice(0, 2)) {
      out.push({
        id: `person-${person.id}`,
        title: `With ${person.name}`,
        reason: `You said you like ${person.name}`,
        ids: await poolIds(this.sql, { ...base, minVotes: 100, limit: 60 }, prefs, [person.id], null),
      });
    }
    for (const g of prefs.likeGenres.slice(0, 2)) {
      const ids = await this.ids(prefs, { ...base, minVotes: 500, genresAny: [g], order: "rating", limit: 200 });
      out.push({ id: `liked-${g}`, title: `More ${g.toLowerCase()} for you`, reason: `You said you like ${g.toLowerCase()}`, ids: t ? await this.rankByTaste(t, ids, 30) : ids.slice(0, 30) });
    }
    for (const country of prefs.likeCountries.slice(0, 1)) {
      const ids = await poolIds(this.sql, { ...base, minVotes: 300, order: "rating", limit: 200 }, prefs, null, country);
      out.push({ id: `country-${country}`, title: `From ${country}`, reason: `You said you like films from ${country}`, ids: t ? await this.rankByTaste(t, ids, 30) : ids.slice(0, 30) });
    }
  }

  private async personalSections(user: string, t: Taste, langs: string[], seen: number[], prefs: Preferences): Promise<Candidate[]> {
    const out: Candidate[] = [];
    const exclude = [...seen];
    const base = popular(langs, exclude, 300);

    out.push({
      id: "for-you",
      title: "Picked for you",
      reason: `Because you like ${describe(topKeys(t))}`,
      ids: await this.rankByTaste(t, await this.ids(prefs, { ...base, minVotes: 200, order: "vector", vector: t.vector, limit: 300 }), 30),
    });

    for (const loved of await this.lovedRecently(user, 2)) {
      const emb = (await this.store.features([loved])).get(loved);
      if (!emb?.embedding) continue;
      const title = (await this.catalog.films([loved]))[0]?.title ?? "a film you loved";
      out.push({
        id: `loved-${loved}`,
        title: `Because you loved ${title}`,
        reason: `These are close to ${title} in feel`,
        ids: await this.ids(prefs, { ...popular(langs, [...exclude, loved], 30), minVotes: 200, order: "vector", vector: emb.embedding }),
      });
    }

    const genres = top(t, "genres", 3).filter((g) => !prefs.avoidGenres.includes(g));
    if (genres.length) {
      out.push({
        id: `genre-${genres[0]}`,
        title: `More ${genres[0].toLowerCase()} for you`,
        reason: `You keep coming back to ${genres[0].toLowerCase()}`,
        ids: await this.rankByTaste(t, await this.ids(prefs, { ...base, minVotes: 500, genresAny: [genres[0]], order: "rating", limit: 200 }), 30),
      });
    }
    const since = dayFromNow(-90);
    out.push({
      id: "new",
      title: "New for you",
      reason: `Recent releases in ${langs.map(langName).join(" and ")} that match your taste`,
      ids: await this.rankByTaste(t, await this.ids(prefs, { ...base, minVotes: 20, since, limit: 200 }), 30),
    });
    if (t.observed >= 10) {
      out.push({
        id: "gems",
        title: "Hidden gems",
        reason: "Well rated and under the radar, in the style you like",
        ids: await this.rankByTaste(t, await this.ids(prefs, { ...base, minVotes: 300, maxVotes: 3000, minAvg: 7.2, limit: 300 }), 30),
      });
    }
    if (t.observed >= 15 && genres.length >= 3) {
      out.push({
        id: "different",
        title: "Something different",
        reason: "Outside your usual genres, but highly rated",
        ids: await this.ids(prefs, { ...base, minVotes: 2000, minAvg: 7.5, genresNot: genres, order: "rating", limit: 60 }),
      });
    }
    return out;
  }

  private async editorialSections(langs: string[], seen: number[], out: Candidate[], prefs: Preferences) {
    const base = popular(langs, seen, 40);
    for (const lang of langs) {
      const name = lang === "hi" ? "Hindi" : "English";
      out.push({ id: `popular-${lang}`, title: `Popular in ${name}`, reason: `What people are watching in ${name}`, ids: await this.ids(prefs, { ...popular([lang], seen, 40), minVotes: 500 }) });
    }
    out.push({ id: "top-rated", title: "Highly rated", reason: "Loved by a lot of people", ids: await this.ids(prefs, { ...base, minVotes: 5000, minAvg: 7.8, order: "rating" }) });
    out.push({ id: "cozy", title: "Cozy tonight", reason: "Warm, gentle films", ids: await this.ids(prefs, { ...base, minVotes: 800, minAvg: 6.8, tagMoodsAny: TAG_MOODS.cozy }) });
    out.push({ id: "quick", title: "Quick watches", reason: "Under 95 minutes and well rated", ids: await this.ids(prefs, { ...base, minVotes: 1500, minAvg: 7.2, maxRuntime: 95, order: "rating" }) });
  }

  private async lovedRecently(user: string, n: number): Promise<number[]> {
    return (await this.sql`select tmdb_id from user_title where user_id = ${user} and media_type = 'movie' and rating = 'love' order by updated_at desc limit ${n}`).map((r) => r.tmdb_id);
  }

  /** Orders candidates by how well they fit this person (0.65) and how well rated they are (0.35), best first. */
  async rankByTaste(t: Taste, candidateIds: number[], keep: number): Promise<number[]> {
    const feats = await this.store.features(candidateIds);
    if (!feats.size) return [];
    const all = [...feats.values()];
    const mean = all.reduce((s, f) => s + f.voteAverage, 0) / all.length;
    const scored: { id: number; feature: number; cosine: number; quality: number }[] = [];
    for (const id of candidateIds) {
      const f = feats.get(id);
      if (!f) continue;
      const bayes = (f.voteCount / (f.voteCount + PRIOR_VOTES)) * f.voteAverage + (PRIOR_VOTES / (f.voteCount + PRIOR_VOTES)) * mean;
      scored.push({ id, feature: featureScore(t, f), cosine: t.vector ? cosine(t.vector, f.embedding) : 0, quality: bayes });
    }
    const cos = minMax(scored.map((s) => s.cosine));
    const qual = minMax(scored.map((s) => s.quality));
    return scored
      .map((s, i) => ({ id: s.id, score: 0.65 * (0.5 * cos[i] + 0.5 * s.feature) + 0.35 * qual[i] }))
      .sort((a, b) => b.score - a.score)
      .slice(0, keep)
      .map((s) => s.id);
  }

  /** What we think this person likes, for the taste screen: the strongest features per namespace, with how sure we are. */
  async summary(user: string): Promise<Record<string, unknown>> {
    const t = await this.taste.compute(user);
    const out: Record<string, unknown> = {
      unlocked: unlocked(t),
      positiveSignals: t.positive,
      signals: t.observed,
      runtimeMedian: t.runtimeMedian,
      muted: await this.taste.muted(user),
    };
    for (const ns of ["languages", "genres", "moods", "decades", "people"]) {
      out[ns] = [...t.features.entries()]
        .filter(([k, f]) => k.startsWith(ns + ":") && f.confidence >= 0.15)
        .sort((a, b) => (b[1].affinity - 0.5) * b[1].confidence - (a[1].affinity - 0.5) * a[1].confidence)
        .slice(0, 8)
        .map(([k, f]) => ({ key: k, name: k.slice(ns.length + 1), affinity: Math.round(f.affinity * 100) / 100, confidence: Math.round(f.confidence * 100) / 100 }));
    }
    return out;
  }
}

function topKeys(t: Taste): string[] {
  return [...top(t, "genres", 2).map((g) => `genres:${g}`), ...top(t, "languages", 1).map((l) => `languages:${l}`), ...top(t, "moods", 1).map((m) => `moods:${m}`), ...top(t, "decades", 1).map((d) => `decades:${d}`), ...top(t, "people", 1).map((p) => `people:${p}`)];
}

/** "genres:Comedy", "languages:hi" and so on, as a short phrase a person would say. */
export function describe(keys: string[]): string {
  if (!keys.length) return "what you have saved and loved";
  const parts = keys.map((k) => {
    const i = k.indexOf(":");
    const v = k.slice(i + 1);
    switch (k.slice(0, i)) {
      case "genres": return v.toLowerCase();
      case "languages": return v === "hi" ? "Hindi films" : "English films";
      case "moods": return `${v} films`;
      case "decades": return `films from the ${v}`;
      case "people": return `films by ${v}`;
      default: return v;
    }
  });
  return parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;
}

