import type { Sql } from "../db.ts";
import { NONE, preferencesOf, type Preferences } from "../personalize/preferences.ts";
import type { TasteService, TasteStore } from "../personalize/store.ts";
import { learn, type Signal, type Taste } from "../personalize/taste.ts";

/** One film the person has done something with. verdict is 0 to 3 (Not for me .. Unforgettable); rating is "love" or "pass". at is epoch milliseconds. */
export interface Reaction {
  id: number;
  saved?: boolean | null;
  watched?: boolean | null;
  verdict?: number | null;
  rating?: string | null;
  at?: number | null;
}

/**
 * Who is asking, as the browser knows them: their country, languages, streaming services and what they have reacted to. Everything about them in the
 * chat comes from this, so it works the same for signed-in people (their library syncs to the browser) and for visitors. It only ever shapes that
 * person's own results.
 */
export interface Person {
  region?: string | null;
  languages?: string[] | null;
  services?: number[] | null;
  library?: Reaction[] | null;
  preferences?: Record<string, unknown> | null;
}

/** What the chat knows about the person, already digested: the learned taste, what to never show again, and a few names for the conversation. */
export interface PersonContext {
  region: string;
  languages: string[];
  services: number[];
  taste: Taste | null;
  seen: Set<number>;
  saved: Set<number>;
  loved: string[];
  passed: string[];
  reactions: number;
  prefs: Preferences;
}

export const NO_ONE: PersonContext = { region: "CA", languages: [], services: [], taste: null, seen: new Set(), saved: new Set(), loved: [], passed: [], reactions: 0, prefs: NONE };

/** Enough positive reactions that taste is worth ranking by. */
export const personalised = (me: PersonContext) => me.taste != null && me.taste.positive >= 2;

/** How many reactions taste is learned from, newest first. Everything seen is still left out, however far back. */
const MAX_SIGNALS = 600;
/** A ceiling on what a browser may send; no real library reaches it. */
const MAX_LIBRARY = 20_000;

/** Turns what the browser sent (or what the database holds) into a PersonContext. Uses the same signal weights as accounts (love +1, worth it +0.6, saved +0.3, not for me -0.8). */
export class PersonContexts {
  private readonly sql: Sql;
  private readonly store: TasteStore;
  private readonly tasteService: TasteService;

  constructor(sql: Sql, store: TasteStore, tasteService: TasteService) {
    this.sql = sql;
    this.store = store;
    this.tasteService = tasteService;
  }

  /**
   * A signed-in person, from what the database holds about them rather than what the browser says: everything they saved, watched and rated on any device,
   * their country and services, and their taste with the preferences they muted left out.
   */
  async forUser(user: string): Promise<PersonContext> {
    const library = (
      await this.sql`select tmdb_id, saved, watched, verdict, rating, (extract(epoch from updated_at) * 1000)::bigint as at from user_title where user_id = ${user} and media_type = 'movie'`
    ).map((r): Reaction => ({ id: r.tmdb_id, saved: r.saved, watched: r.watched, verdict: r.verdict, rating: r.rating, at: r.at }));
    const [u] = await this.sql`select region, languages, preferences from app_user where id = ${user}`;
    const services = (await this.sql`select provider_id from user_service where user_id = ${user}`).map((r) => r.provider_id as number);
    const base = await this.build({ region: u?.region ?? "CA", languages: u?.languages ?? [], services, library, preferences: u?.preferences ?? {} });
    const taste = base.taste ? await this.tasteService.compute(user) : null;
    return { ...base, taste };
  }

  async build(p: Person | null | undefined): Promise<PersonContext> {
    if (!p) return NO_ONE;
    const region = typeof p.region === "string" && /^[A-Za-z]{2}$/.test(p.region) ? p.region.toUpperCase() : "CA";
    const languages = [...new Set((p.languages ?? []).filter((l) => l === "en" || l === "hi"))];
    const services = (p.services ?? []).filter((s) => typeof s === "number").slice(0, 40);
    const library = (Array.isArray(p.library) ? p.library : []).filter((r) => r && typeof r.id === "number").slice(0, MAX_LIBRARY);
    const prefs = preferencesOf(p.preferences);
    if (!library.length) return { region, languages, services, taste: null, seen: new Set(), saved: new Set(), loved: [], passed: [], reactions: 0, prefs };

    const now = Date.now();
    const weighted: { r: Reaction; w: number }[] = [];
    const seen = new Set<number>();
    const saved = new Set<number>();
    const lovedIds: number[] = [];
    const passedIds: number[] = [];
    const byRecent = [...library].sort((a, b) => (b.at ?? 0) - (a.at ?? 0));
    for (const r of byRecent) {
      const love = r.rating === "love" || r.verdict === 3;
      const pass = r.rating === "pass" || r.verdict === 0;
      const w = (love ? 1 : 0) + (pass ? -0.8 : 0) + (r.verdict === 2 ? 0.6 : 0) + (r.saved === true ? 0.3 : 0);
      if (w !== 0 && weighted.length < MAX_SIGNALS) weighted.push({ r, w });
      // Loving or rating a film means they have seen it, so it is never offered again.
      if (r.watched === true || love || pass || r.verdict != null) seen.add(r.id);
      if (r.saved === true) saved.add(r.id);
      if (love && lovedIds.length < 8) lovedIds.push(r.id);
      if (pass && passedIds.length < 5) passedIds.push(r.id);
    }
    const features = await this.store.features(weighted.map((x) => x.r.id));
    const signals: Signal[] = [];
    for (const { r, w } of weighted) {
      const film = features.get(r.id);
      if (film) signals.push({ film, weight: w, ageDays: r.at == null ? 0 : Math.max(0, (now - r.at) / 86_400_000) });
    }
    const taste = signals.length ? learn(signals) : null;
    const names = await this.titles([...lovedIds, ...passedIds]);
    return {
      region,
      languages,
      services,
      taste,
      seen,
      saved,
      loved: lovedIds.map((i) => names.get(i)).filter((t): t is string => !!t),
      passed: passedIds.map((i) => names.get(i)).filter((t): t is string => !!t),
      reactions: library.length,
      prefs,
    };
  }

  private async titles(ids: number[]): Promise<Map<number, string>> {
    if (!ids.length) return new Map();
    return new Map((await this.sql`select id, title from movie where id = any(${ids}::int[])`).map((r) => [r.id as number, r.title as string]));
  }
}
