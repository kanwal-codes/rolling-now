import type { Sql } from "../db.ts";
import type { MovieBundle } from "./mapper.ts";
import type { TmdbProvider } from "./tmdb.ts";

const BATCH = 100;
const chunks = <T>(items: T[]): T[][] => Array.from({ length: Math.ceil(items.length / BATCH) }, (_, i) => items.slice(i * BATCH, (i + 1) * BATCH));

export class CatalogueWriter {
  private readonly sql: Sql;

  constructor(sql: Sql) {
    this.sql = sql;
  }

  /** Idempotent: replaces everything stored for the film. */
  async upsert(b: MovieBundle) {
    const m = b.movie;
    await this.sql.begin(async (tx) => {
      await tx`
        insert into movie (id, title, original_title, overview, tagline, release_date, runtime, original_language, popularity, vote_average, vote_count,
          poster_path, backdrop_path, logo_path, genres, keywords, countries, certifications, synced_at)
        values (${m.id}, ${m.title}, ${m.originalTitle}, ${m.overview}, ${m.tagline}, ${m.releaseDate}::date, ${m.runtime}, ${m.originalLanguage}, ${m.popularity},
          ${m.voteAverage}, ${m.voteCount}, ${m.posterPath}, ${m.backdropPath}, ${m.logoPath}, ${m.genres}::text[], ${m.keywords}::text[], ${m.countries}::text[],
          ${JSON.stringify(m.certifications)}::text::jsonb, now())
        on conflict (id) do update set title = excluded.title, original_title = excluded.original_title, overview = excluded.overview, tagline = excluded.tagline,
          release_date = excluded.release_date, runtime = excluded.runtime, original_language = excluded.original_language, popularity = excluded.popularity,
          vote_average = excluded.vote_average, vote_count = excluded.vote_count, poster_path = excluded.poster_path, backdrop_path = excluded.backdrop_path,
          logo_path = excluded.logo_path, genres = excluded.genres, keywords = excluded.keywords, countries = excluded.countries,
          certifications = excluded.certifications, synced_at = now()`;

      for (const part of chunks(b.people)) {
        const rows = part.map((p) => ({ id: p.id, name: p.name, profile_path: p.profilePath }));
        await tx`insert into person ${tx(rows)} on conflict (id) do update set name = excluded.name, profile_path = coalesce(excluded.profile_path, person.profile_path)`;
      }
      await tx`delete from movie_person where movie_id = ${m.id}`;
      for (const part of chunks(b.credits)) {
        const rows = part.map((c) => ({ movie_id: m.id, person_id: c.personId, role: c.role, character: c.character, billing: c.billing }));
        await tx`insert into movie_person ${tx(rows)}`;
      }

      const providers = [...new Map(b.offers.map((o) => [o.provider.provider_id, o.provider])).values()];
      for (const part of chunks(providers)) await upsertProviders(tx as unknown as Sql, part);
      await tx`delete from movie_provider where movie_id = ${m.id}`;
      for (const part of chunks(b.offers)) {
        const rows = part.map((o) => ({ movie_id: m.id, region: o.region, provider_id: o.provider.provider_id, kind: o.kind }));
        await tx`insert into movie_provider ${tx(rows)} on conflict do nothing`;
      }

      await tx`delete from movie_release where movie_id = ${m.id}`;
      for (const part of chunks(b.releases)) {
        const rows = part.map((r) => ({ movie_id: m.id, region: r.region, type: r.type, release_date: r.date }));
        await tx`insert into movie_release ${tx(rows)} on conflict do nothing`;
      }
    });
  }

  /** The provider catalogue for one region, in TMDB's display order. */
  async upsertRegionProviders(region: string, providers: TmdbProvider[]) {
    await this.sql.begin(async (tx) => {
      for (const part of chunks(providers)) {
        await upsertProviders(tx as unknown as Sql, part);
        const rows = part.map((p) => ({ provider_id: p.provider_id, region, display_priority: p.display_priority ?? null }));
        await tx`insert into provider_region ${tx(rows)} on conflict (provider_id, region) do update set display_priority = excluded.display_priority`;
      }
    });
  }

  /** Ids from the list that were synced within the last `days` days. */
  async freshIds(ids: number[], days: number): Promise<Set<number>> {
    if (!ids.length) return new Set();
    const rows = await this.sql`select id from movie where id = any(${ids}::int[]) and synced_at > now() - make_interval(days => ${days})`;
    return new Set(rows.map((r) => r.id as number));
  }
}

const upsertProviders = (tx: Sql, part: TmdbProvider[]) => {
  const rows = part.map((p) => ({ id: p.provider_id, name: p.provider_name, logo_path: p.logo_path ?? null }));
  return tx`insert into provider ${tx(rows)} on conflict (id) do update set name = excluded.name, logo_path = coalesce(excluded.logo_path, provider.logo_path)`;
};
