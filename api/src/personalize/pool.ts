import { CERTIFICATIONS } from "../chat/criteria.ts";
import { Builder, nearest, vectorLiteral, type Sql } from "../db.ts";
import { NONE, type Preferences } from "./preferences.ts";

/** A candidate pool for the feed: film ids that pass simple filters, ordered by popularity, rating, release date or closeness to a vector. */
export interface Pool {
  languages: string[];
  minVotes: number | null;
  maxVotes: number | null;
  minAvg: number | null;
  maxRuntime: number | null;
  since: string | null;
  genresAny: string[];
  genresNot: string[];
  tagMoodsAny: string[];
  exclude: number[];
  order: "popularity" | "rating" | "newest" | "vector";
  vector: number[] | null;
  limit: number;
}

export const popular = (languages: string[], exclude: number[], limit: number): Pool => ({
  languages,
  minVotes: 300,
  maxVotes: null,
  minAvg: null,
  maxRuntime: null,
  since: null,
  genresAny: [],
  genresNot: [],
  tagMoodsAny: [],
  exclude,
  order: "popularity",
  vector: null,
  limit,
});

/**
 * @param prefs a person's standing preferences, applied on top of the pool: avoided genres, earliest year, rating and length caps
 * @param people when set, only films featuring one of these people
 * @param country when set, only films from this country
 */
export async function poolIds(sql: Sql, p: Pool, prefs: Preferences = NONE, people: number[] | null = null, country: string | null = null): Promise<number[]> {
  const vector = p.order === "vector" && p.vector != null;
  const b = new Builder().add("select m.id from movie m ");
  if (vector) b.add("join movie_embedding e on e.movie_id = m.id ");
  if (p.tagMoodsAny.length) b.add("join movie_tag t on t.movie_id = m.id ");
  b.add("where m.poster_path is not null and m.release_date <= current_date and m.runtime >= 40");
  if (p.languages.length) b.add(" and m.original_language = any(?::text[])", p.languages);
  if (p.minVotes != null) b.add(" and m.vote_count >= ?", p.minVotes);
  if (p.maxVotes != null) b.add(" and m.vote_count <= ?", p.maxVotes);
  if (p.minAvg != null) b.add(" and m.vote_average >= ?", p.minAvg);
  if (p.maxRuntime != null) b.add(" and m.runtime <= ?", p.maxRuntime);
  if (p.since != null) b.add(" and m.release_date >= ?::date", p.since);
  if (p.genresAny.length) b.add(" and m.genres && ?::text[]", p.genresAny);
  if (p.genresNot.length) b.add(" and not (m.genres && ?::text[])", p.genresNot);
  if (p.tagMoodsAny.length) b.add(" and t.moods && ?::text[]", p.tagMoodsAny);
  if (p.exclude.length) b.add(" and m.id <> all(?::int[])", p.exclude);
  if (prefs.avoidGenres.length) b.add(" and not (m.genres && ?::text[])", prefs.avoidGenres);
  if (prefs.yearMin != null) b.add(" and m.release_date >= make_date(?::int, 1, 1)", prefs.yearMin);
  if (prefs.runtimeMax != null) b.add(" and m.runtime <= ?", prefs.runtimeMax);
  if (prefs.certificationMax != null) {
    b.add(" and coalesce(array_position(?::text[], m.certifications ->> 'CA'), array_position(?::text[], m.certifications ->> 'US')) <= ?", CERTIFICATIONS, CERTIFICATIONS, CERTIFICATIONS.indexOf(prefs.certificationMax) + 1);
  }
  if (people?.length) b.add(" and exists (select 1 from movie_person mp where mp.movie_id = m.id and mp.person_id = any(?::int[]))", people);
  if (country != null) b.add(" and ? = any(m.countries)", country);
  if (p.order === "vector" && vector) b.add(" order by e.embedding <=> ?::vector", vectorLiteral(p.vector!));
  else if (p.order === "rating") b.add(" order by m.vote_average desc nulls last, m.vote_count desc");
  else if (p.order === "newest") b.add(" order by m.release_date desc");
  else b.add(" order by m.popularity desc nulls last");
  b.add(` limit ${p.limit}`);
  const rows = vector ? await nearest(sql, (q) => b.run(q)) : await b.run(sql);
  return rows.map((r) => r.id as number);
}
