import { dayFromNow } from "../dates.ts";
import type { Catalog } from "../catalog/catalog.ts";
import { TAG_MOODS } from "../catalog/moods.ts";
import type { Film } from "../catalog/views.ts";
import type { Sql } from "../db.ts";
import { minMax } from "../math.ts";
import { popular, poolIds, type Pool } from "./pool.ts";
import { hasLikes, NONE, preferencesOf, type Preferences } from "./preferences.ts";
import type { TasteService, TasteStore } from "./store.ts";
import { featureScore, top, unlocked, type Taste } from "./taste.ts";

export interface Section {
  id: string;
  title: string;
  reason: string;
  films: Film[];
  /** core: Made for you, steady between visits. explore: rows that reshuffle each visit and follow what was done last. editorial: what is popular (the web leaves these to the catalogue). */
  kind: "core" | "explore" | "editorial";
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
  kind: Section["kind"];
  /** When set, the row shows a random pick of its films (chosen after films already shown above are set aside), seeded by this key. */
  sampleKey?: string;
}

const MAX_SECTIONS = 12;
const PER_SECTION = 20;
const MIN_FILMS = 4;
const PRIOR_VOTES = 500;
/** How much what a person said outright (liked genres and people) counts beside what was learned when ranking. */
const STATED_WEIGHT = 0.15;

const langName = (l: string) => (l === "hi" ? "Hindi" : "English");

/** A small seeded random number generator, so a feed asked for with the same seed comes out the same. */
function random(seed: string): () => number {
  let h = 2166136261;
  for (const ch of seed) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  let a = h >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** n of the first 2n, chosen at random but kept in rank order: the best films stay likely, and the row is not the same twice. */
function sample<T>(items: T[], n: number, rand: () => number): T[] {
  const head = items.slice(0, n * 2).map((item, i) => ({ item, i, k: rand() }));
  return head.sort((a, b) => a.k - b.k).slice(0, n).sort((a, b) => a.i - b.i).map((x) => x.item);
}

/** What they do not like, learned: genres they have turned away from more than once, added to what they said to skip. A genre they said they like is never dropped. */
function withLearnedAvoid(prefs: Preferences, t: Taste | null): Preferences {
  if (!t) return prefs;
  const bad = [...t.features]
    .filter(([k, f]) => k.startsWith("genres:") && f.affinity <= 0.38 && f.confidence >= 0.3)
    .map(([k]) => k.slice("genres:".length))
    .filter((g) => !prefs.likeGenres.includes(g) && !prefs.avoidGenres.includes(g));
  return bad.length ? { ...prefs, avoidGenres: [...prefs.avoidGenres, ...bad] } : prefs;
}

/**
 * The homepage feed (SPEC 7). Made for you blends what a person said outright with what was learned from loves, saves, verdicts and passes: genres, directors
 * and actors they keep coming back to, and a growing list of what to leave out. Its rows stay steady between visits. Explore rows follow what they did last
 * and reshuffle every visit. Watched or passed films never appear, and films on the watchlist only where a row says so.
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

  /** user is null for a visitor who is not signed in; languages is only used then. seed varies the explore rows. */
  async feed(user: string | null, languages: string[] | null, seed: string = String(Math.random())): Promise<Feed> {
    let langs = languages ?? [];
    let t: Taste | null = null;
    let seen: number[] = [];
    let saved: number[] = [];
    let prefs = NONE;
    if (user) {
      const [u] = await this.sql`select preferences, languages from app_user where id = ${user}`;
      prefs = preferencesOf(u?.preferences);
      if (u?.languages?.length) langs = u.languages;
      [t, seen, saved] = await Promise.all([this.taste.compute(user), this.store.seen(user), this.store.saved(user)]);
    }
    return this.assemble(user, t, prefs, langs, seen, saved, seed);
  }

  /** A visitor who is not signed in but has told us what they like (kept in their browser): the same rows as for an account, without anything learned. */
  forVisitor(prefs: Preferences | null, languages: string[], seen: number[]): Promise<Feed> {
    return this.assemble(null, null, prefs ?? NONE, languages, seen, [], "visitor");
  }

  private async assemble(user: string | null, t: Taste | null, stated: Preferences, languages: string[], seen: number[], saved: number[], seed: string): Promise<Feed> {
    const langs = languages.length ? languages : ["en", "hi"];
    const learned = t != null && unlocked(t);
    const personalised = learned || hasLikes(stated); // what they said outright counts from the first minute, before anything is learned
    const prefs = learned ? withLearnedAvoid(stated, t) : stated; // and once something is learned, so is what to leave out

    // Each row is its own handful of queries, so they all run at once rather than one after another.
    const [told, mine, editorial] = await Promise.all([
      hasLikes(prefs) ? this.preferenceSections(prefs, learned ? t : null, langs, seen) : Promise.resolve([]),
      learned ? this.personalSections(user!, t!, langs, seen, saved, prefs, seed) : Promise.resolve({ core: [], explore: [] }),
      this.editorialSections(langs, seen, prefs),
    ]);
    // "Picked for you" first, then rows built from what they said, then what was learned; then the rows that change; then what is popular
    const sections: Candidate[] = learned ? [mine.core[0], ...told, ...mine.core.slice(1), ...mine.explore, ...editorial] : [...told, ...editorial];

    const used = new Set<number>();
    const out: Section[] = [];
    for (const c of sections) {
      if (out.length === MAX_SECTIONS) break;
      // films already shown above are set aside first, so a row is not left short; a reshuffling row then picks at random from what is left
      // (each row has its own seeded generator, so the same seed gives the same feed however the queries raced)
      const left = c.ids.filter((id) => !used.has(id));
      const ids = c.sampleKey ? sample(left, PER_SECTION, random(`${seed}:${c.sampleKey}`)) : left.slice(0, PER_SECTION);
      if (ids.length < MIN_FILMS) continue;
      ids.forEach((id) => used.add(id));
      out.push({ id: c.id, title: c.title, reason: c.reason, films: await this.catalog.films(ids), kind: c.kind });
    }
    return { personalised, sections: out };
  }

  private ids(prefs: Preferences, p: Pool) {
    return poolIds(this.sql, p, prefs, null, null);
  }

  /** Rows built from what the person said outright: people they like, genres they like, a country they like. Ranked by taste once there is any. */
  private async preferenceSections(prefs: Preferences, t: Taste | null, langs: string[], seen: number[]): Promise<Candidate[]> {
    const base = popular(langs, [...seen], 300);
    const rows: Promise<Candidate>[] = [];
    for (const person of prefs.likePeople.slice(0, 2)) {
      rows.push(
        poolIds(this.sql, { ...base, minVotes: 100, limit: 60 }, prefs, [person.id], null).then((ids) => ({ id: `person-${person.id}`, title: `With ${person.name}`, reason: `You said you like ${person.name}`, ids, kind: "core" as const })),
      );
    }
    for (const g of prefs.likeGenres.slice(0, 2)) {
      rows.push(
        this.ids(prefs, { ...base, minVotes: 500, genresAny: [g], order: "rating", limit: 200 }).then(async (ids) => ({
          id: `liked-${g}`,
          title: `More ${g.toLowerCase()} for you`,
          reason: `You said you like ${g.toLowerCase()}`,
          ids: t ? await this.rankByTaste(t, ids, 30, prefs) : ids.slice(0, 30),
          kind: "core" as const,
        })),
      );
    }
    for (const country of prefs.likeCountries.slice(0, 1)) {
      rows.push(
        poolIds(this.sql, { ...base, minVotes: 300, order: "rating", limit: 200 }, prefs, null, country).then(async (ids) => ({
          id: `country-${country}`,
          title: `From ${country}`,
          reason: `You said you like films from ${country}`,
          ids: t ? await this.rankByTaste(t, ids, 30, prefs) : ids.slice(0, 30),
          kind: "core" as const,
        })),
      );
    }
    return Promise.all(rows);
  }

  private async personalSections(user: string, t: Taste, langs: string[], seen: number[], saved: number[], prefs: Preferences, seed: string): Promise<{ core: Candidate[]; explore: Candidate[] }> {
    const rand = random(`${seed}:choose`); // which recent likes, people and genres this visit follows
    const exclude = [...seen];
    const base = popular(langs, exclude, 300);
    const genres = top(t, "genres", 3).filter((g) => !prefs.avoidGenres.includes(g));
    const people = top(t, "people", 4);
    const since = dayFromNow(-90);
    const core = (c: Omit<Candidate, "kind">): Candidate => ({ ...c, kind: "core" });
    const explore = (c: Omit<Candidate, "kind">): Candidate => ({ ...c, kind: "explore" });
    const ranked = (ids: number[], keep = 100) => this.rankByTaste(t, ids, keep, prefs);

    // ---- Made for you: steady
    const forYou = this.ids(prefs, { ...base, minVotes: 200, order: "vector", vector: t.vector, limit: 300 }).then(async (ids) =>
      core({ id: "for-you", title: "Picked for you", reason: `Because you like ${describe(topKeys(t))}`, ids: await ranked(ids, 30) }),
    );
    const genreRow: Promise<Candidate | null> = genres.length
      ? this.ids(prefs, { ...base, minVotes: 500, genresAny: [genres[0]], order: "rating", limit: 200 }).then(async (ids) =>
          core({ id: `genre-${genres[0]}`, title: `More ${genres[0].toLowerCase()} for you`, reason: `You keep coming back to ${genres[0].toLowerCase()}`, ids: await ranked(ids, 30) }),
        )
      : Promise.resolve(null);
    const fresh = this.ids(prefs, { ...base, minVotes: 20, since, limit: 200 }).then(async (ids) =>
      core({ id: "new", title: "New for you", reason: `Recent releases in ${langs.map(langName).join(" and ")} that match your taste`, ids: await ranked(ids, 30) }),
    );

    // ---- Explore: follows the latest things they liked, and reshuffles
    const recent = await this.recentLikes(user, 8);
    const chosen = sample(recent, 2, rand);
    const because = Promise.all(
      chosen.map(async (r): Promise<Candidate | null> => {
        const emb = (await this.store.features([r.id])).get(r.id);
        if (!emb?.embedding) return null;
        const title = (await this.catalog.films([r.id]))[0]?.title ?? "a film you liked";
        const ids = await this.ids(prefs, { ...popular(langs, [...exclude, r.id], 60), minVotes: 200, order: "vector", vector: emb.embedding, limit: 60 });
        return explore({
          id: r.love ? `loved-${r.id}` : `similar-${r.id}`,
          title: `Because you ${r.love ? "loved" : "liked"} ${title}`,
          reason: `These are close to ${title} in feel`,
          ids,
          sampleKey: `because-${r.id}`,
        });
      }),
    );
    const person = sample(people, 1, rand)[0];
    const withPerson: Promise<Candidate | null> = person
      ? this.store.personId(person).then(async (pid) =>
          pid == null
            ? null
            : explore({
                id: `with-${pid}`,
                title: `More with ${person}`,
                reason: `You keep enjoying films with ${person}`,
                ids: await ranked(await poolIds(this.sql, { ...base, minVotes: 100, limit: 120 }, prefs, [pid], null)),
                sampleKey: `with-${pid}`,
              }),
        )
      : Promise.resolve(null);
    const otherGenre = sample(genres.slice(1), 1, rand)[0];
    const genreTwo: Promise<Candidate | null> = otherGenre
      ? this.ids(prefs, { ...base, minVotes: 500, genresAny: [otherGenre], order: "rating", limit: 200 }).then(async (ids) =>
          explore({ id: `more-${otherGenre}`, title: `More ${otherGenre.toLowerCase()}`, reason: `You also like ${otherGenre.toLowerCase()}`, ids: await ranked(ids), sampleKey: `more-${otherGenre}` }),
        )
      : Promise.resolve(null);
    // never watched and not on the watchlist: the one row that leaves saved films out too
    const unseen = this.ids(prefs, { ...popular(langs, [...exclude, ...saved], 300), minVotes: 300 }).then(async (ids) =>
      explore({ id: "unseen", title: "Something you haven't watched", reason: "Not on your watchlist, and you haven't seen it", ids: await ranked(ids), sampleKey: "unseen" }),
    );
    const crowd = this.store.crowdFavourites(60).then((ids) =>
      explore({ id: "crowd", title: "Loved by people here", reason: "What other people on Rolling Now loved", ids: ids.filter((id) => !exclude.includes(id) && !saved.includes(id)) }),
    );
    const gems: Promise<Candidate | null> =
      t.observed >= 10
        ? this.ids(prefs, { ...base, minVotes: 300, maxVotes: 3000, minAvg: 7.2, limit: 300 }).then(async (ids) =>
            explore({ id: "gems", title: "Hidden gems", reason: "Well rated and under the radar, in the style you like", ids: await ranked(ids), sampleKey: "gems" }),
          )
        : Promise.resolve(null);
    const different: Promise<Candidate | null> =
      t.observed >= 15 && genres.length >= 3
        ? this.ids(prefs, { ...base, minVotes: 2000, minAvg: 7.5, genresNot: genres, order: "rating", limit: 60 }).then((ids) =>
            explore({ id: "different", title: "Something different", reason: "Outside your usual genres, but highly rated", ids }),
          )
        : Promise.resolve(null);

    const [picked, genre, newer, bec, wp, g2, un, cr, gem, other] = await Promise.all([forYou, genreRow, fresh, because, withPerson, genreTwo, unseen, crowd, gems, different]);
    const keep = (rows: (Candidate | null)[]) => rows.filter((c): c is Candidate => c !== null);
    return { core: keep([picked, genre, newer]), explore: keep([un, ...bec, wp, g2, cr, gem, other]) };
  }

  /** Recent things they loved, rated Worth it or more, or saved, newest first. */
  private async recentLikes(user: string, n: number): Promise<{ id: number; love: boolean }[]> {
    const rows = await this.sql`select tmdb_id, rating from user_title where user_id = ${user} and media_type = 'movie' and (rating = 'love' or verdict >= 2 or saved) and not (rating = 'pass') order by updated_at desc limit ${n}`;
    return rows.map((r) => ({ id: r.tmdb_id as number, love: r.rating === "love" }));
  }

  private async editorialSections(langs: string[], seen: number[], prefs: Preferences): Promise<Candidate[]> {
    const base = popular(langs, seen, 40);
    const row = (id: string, title: string, reason: string, pool: Pool) => this.ids(prefs, pool).then((ids): Candidate => ({ id, title, reason, ids, kind: "editorial" }));
    return Promise.all([
      ...langs.map((lang) => {
        const name = lang === "hi" ? "Hindi" : "English";
        return row(`popular-${lang}`, `Popular in ${name}`, `What people are watching in ${name}`, { ...popular([lang], seen, 40), minVotes: 500 });
      }),
      row("top-rated", "Highly rated", "Loved by a lot of people", { ...base, minVotes: 5000, minAvg: 7.8, order: "rating" }),
      row("cozy", "Cozy tonight", "Warm, gentle films", { ...base, minVotes: 800, minAvg: 6.8, tagMoodsAny: TAG_MOODS.cozy }),
      row("quick", "Quick watches", "Under 95 minutes and well rated", { ...base, minVotes: 1500, minAvg: 7.2, maxRuntime: 95, order: "rating" }),
    ]);
  }

  /**
   * Orders candidates by how well they fit this person and how well rated they are, best first. What they said outright (liked genres, favourite people) adds to
   * the fit, so a new person with stated tastes is not ranked by a taste profile that is still thin.
   */
  async rankByTaste(t: Taste, candidateIds: number[], keep: number, prefs: Preferences = NONE): Promise<number[]> {
    const [feats, cosines] = await Promise.all([this.store.features(candidateIds, false), t.vector ? this.store.cosines(t.vector, candidateIds) : Promise.resolve(new Map<number, number>())]);
    if (!feats.size) return [];
    const all = [...feats.values()];
    const mean = all.reduce((s, f) => s + f.voteAverage, 0) / all.length;
    const scored: { id: number; feature: number; cosine: number; quality: number; stated: number }[] = [];
    for (const id of candidateIds) {
      const f = feats.get(id);
      if (!f) continue;
      const bayes = (f.voteCount / (f.voteCount + PRIOR_VOTES)) * f.voteAverage + (PRIOR_VOTES / (f.voteCount + PRIOR_VOTES)) * mean;
      const likedGenre = prefs.likeGenres.some((g) => f.genres.includes(g));
      const likedPerson = prefs.likePeople.some((p) => f.people.includes(p.name));
      scored.push({ id, feature: featureScore(t, f), cosine: cosines.get(id) ?? 0, quality: bayes, stated: Math.min(1, (likedGenre ? 0.6 : 0) + (likedPerson ? 0.6 : 0)) });
    }
    const cos = minMax(scored.map((s) => s.cosine));
    const qual = minMax(scored.map((s) => s.quality));
    const w = hasLikes(prefs) ? STATED_WEIGHT : 0;
    return scored
      .map((s, i) => ({ id: s.id, score: (1 - w) * (0.65 * (0.5 * cos[i] + 0.5 * s.feature) + 0.35 * qual[i]) + w * s.stated }))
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

