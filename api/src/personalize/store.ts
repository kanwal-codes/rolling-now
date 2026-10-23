import type { Sql } from "../db.ts";
import { parseVector, vectorLiteral } from "../db.ts";
import { feature, learn, type Feature, type MovieFeatures, type Signal, type Taste } from "./taste.ts";

/** Reads what the taste model needs from the database, and keeps the stored profile in step. */
export class TasteStore {
  private readonly sql: Sql;

  constructor(sql: Sql) {
    this.sql = sql;
  }

  /** Features for the given films. Films that no longer exist are simply absent. */
  async features(ids: number[]): Promise<Map<number, MovieFeatures>> {
    const out = new Map<number, MovieFeatures>();
    if (!ids.length) return out;
    const directors = new Map<number, string[]>();
    for (const r of await this.sql`select mp.movie_id, p.name from movie_person mp join person p on p.id = mp.person_id where mp.role = 'director' and mp.movie_id = any(${ids}::int[])`) {
      (directors.get(r.movie_id) ?? directors.set(r.movie_id, []).get(r.movie_id)!).push(r.name);
    }
    const rows = await this.sql`
      select m.id, m.original_language, m.genres, t.moods, coalesce(t.confidence, 0) as conf, extract(year from m.release_date)::int as year, m.runtime,
        coalesce(m.vote_average, 0) as va, coalesce(m.vote_count, 0) as vc, e.embedding::text as emb
      from movie m left join movie_tag t on t.movie_id = m.id left join movie_embedding e on e.movie_id = m.id
      where m.id = any(${ids}::int[])`;
    for (const r of rows) {
      out.set(r.id, {
        id: r.id,
        language: r.original_language,
        genres: r.genres ?? [],
        moods: r.moods ?? [],
        moodConfidence: r.conf,
        decade: r.year == null ? 0 : Math.floor(r.year / 10) * 10,
        runtime: r.runtime ?? null,
        directors: directors.get(r.id) ?? [],
        voteAverage: r.va,
        voteCount: r.vc,
        embedding: r.emb ? parseVector(r.emb) : null,
      });
    }
    return out;
  }

  /** Everything this person has reacted to, as weighted signals. Love +1, Worth it +0.6, saved +0.3, Not for me -0.8. Watched alone counts for nothing. */
  async signals(user: string): Promise<Signal[]> {
    const rows = await this.sql`
      select tmdb_id,
        ((case rating when 'love' then 1.0 when 'pass' then -0.8 else 0 end) + (case when verdict = 2 then 0.6 else 0 end) + (case when saved then 0.3 else 0 end))::float8 as w,
        (extract(epoch from (now() - updated_at)) / 86400.0)::float8 as age
      from user_title where user_id = ${user} and media_type = 'movie'`;
    const feats = await this.features(rows.map((r) => r.tmdb_id));
    const out: Signal[] = [];
    for (const r of rows) {
      const film = feats.get(r.tmdb_id);
      if (film && r.w !== 0) out.push({ film, weight: r.w, ageDays: r.age });
    }
    return out;
  }

  /** Films a feed must never show again: watched, passed, or given Not for me. */
  async seen(user: string): Promise<number[]> {
    return (await this.sql`select tmdb_id from user_title where user_id = ${user} and media_type = 'movie' and (watched or rating = 'pass')`).map((r) => r.tmdb_id);
  }

  async muted(user: string): Promise<string[]> {
    const [r] = await this.sql`select muted from user_taste where user_id = ${user}`;
    return r?.muted ?? [];
  }

  async setMuted(user: string, muted: string[]) {
    await this.sql`insert into user_taste (user_id, profile, muted) values (${user}, '{}'::jsonb, ${muted}::text[]) on conflict (user_id) do update set muted = excluded.muted, updated_at = now()`;
  }

  async save(user: string, taste: Taste) {
    const round = (x: number) => Math.round(x * 1000) / 1000;
    const features: Record<string, Feature> = {};
    for (const k of [...taste.features.keys()].sort()) {
      const f = feature(taste, k);
      features[k] = { affinity: round(f.affinity), confidence: round(f.confidence) };
    }
    const profile = JSON.stringify({ features, runtimeMedian: taste.runtimeMedian ?? 0 });
    const vector = taste.vector ? vectorLiteral(taste.vector) : null;
    await this.sql`
      insert into user_taste (user_id, profile, taste_vector, n_events) values (${user}, ${profile}::text::jsonb, ${vector}::vector, ${taste.observed})
      on conflict (user_id) do update set profile = excluded.profile, taste_vector = excluded.taste_vector, n_events = excluded.n_events, updated_at = now()`;
  }
}

/** Learns a person's taste from what they have done, honouring the preferences they muted. */
export class TasteService {
  private readonly store: TasteStore;

  constructor(store: TasteStore) {
    this.store = store;
  }

  /** Computed live from the person's titles (a few hundred rows at most), then kept in user_taste for inspection and export. */
  async compute(user: string): Promise<Taste> {
    const learned = learn(await this.store.signals(user));
    const muted = await this.store.muted(user);
    if (!muted.length) return learned;
    const features = new Map(learned.features);
    muted.forEach((k) => features.delete(k));
    return { ...learned, features };
  }

  /** Called whenever a person's reactions change. */
  async recompute(user: string): Promise<Taste> {
    const t = await this.compute(user);
    await this.store.save(user, t);
    return t;
  }

  async mute(user: string, key: string) {
    const muted = await this.store.muted(user);
    if (!muted.includes(key) && muted.length < 200) await this.store.setMuted(user, [...muted, key]);
  }

  async unmute(user: string, key: string) {
    const muted = await this.store.muted(user);
    if (muted.includes(key)) await this.store.setMuted(user, muted.filter((k) => k !== key));
  }

  muted(user: string) {
    return this.store.muted(user);
  }
}
