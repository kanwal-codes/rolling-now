import { Builder, nearest, parseVector, vectorLiteral, type Sql } from "../db.ts";
import { CERTIFICATIONS, type Criteria } from "./criteria.ts";
import type { Candidate } from "./ranker.ts";

export const CANDIDATES = 200;
const MIN_VOTES = 50;
const FEATURE_FLOOR = 40;
const TITLE_MATCH = 0.4;

/** Only films streaming (subscription, free or with ads) on one of these services in this region. */
export interface Availability {
  region: string;
  providers: number[];
}

export interface TitleRef {
  id: number;
  title: string;
  year: number;
}

export interface TitleMatch {
  /** Films whose title is the one typed, ignoring case, accents and punctuation. Only the preferred ones when any of them match. */
  exact: TitleRef[];
  /** The nearest title when nothing matches exactly: good enough to offer, never to act on. */
  close: TitleRef | null;
}

/** A title the way people type it. Only Latin accents are dropped: the marks in Hindi are part of the word. */
export const plainTitle = (s: string) => s.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/&/g, "and").replace(/[^\p{L}\p{M}\p{N}]+/gu, "");

/** Hard filters in SQL, then either nearest by embedding (when there is a feeling to match) or most popular. Soft preferences are the ranker's job. */
export class Retrieval {
  private readonly sql: Sql;
  private mean = 0;
  private meanAt = 0;

  constructor(sql: Sql) {
    this.sql = sql;
  }

  /** queryVector: when set, candidates are the nearest films to it; films without an embedding are skipped. */
  async candidates(c: Criteria, personIds: number[], queryVector: number[] | null, exclude: Set<number>, anyGenre: boolean, random: boolean, avail: Availability | null = null, withoutIds: number[] = []): Promise<Candidate[]> {
    const b = new Builder().add(
      "select m.id, m.title, extract(year from m.release_date)::int as year, m.runtime, m.original_language, m.genres, t.moods, t.energy, t.emotional_intensity, t.romance_level, t.humor, t.suspense, t.ending, t.contexts, coalesce(t.confidence, 0) as confidence, t.summary, coalesce(m.vote_average, 0) as vote_average, coalesce(m.vote_count, 0) as vote_count, coalesce(m.popularity, 0) as popularity, m.countries",
    );
    if (queryVector) b.add(", 1 - (e.embedding <=> ?::vector) as sim from movie m join movie_embedding e on e.movie_id = m.id", vectorLiteral(queryVector));
    else b.add(", null::float8 as sim from movie m");
    b.add(" left join movie_tag t on t.movie_id = m.id where m.poster_path is not null and m.release_date <= current_date and m.vote_count >= ?", random ? 300 : MIN_VOTES);
    if (c.languages.length) b.add(" and m.original_language = any(?::text[])", c.languages);
    if (c.genresInclude.length) b.add(anyGenre ? " and m.genres && ?::text[]" : " and m.genres @> ?::text[]", c.genresInclude);
    if (c.genresExclude.length) b.add(" and not (m.genres && ?::text[])", c.genresExclude);
    // Shorts are not what "a movie" means, so there is a 40 minute floor unless the person asks for something shorter.
    const floor = c.runtimeMin != null ? Math.min(c.runtimeMin, FEATURE_FLOOR) : c.runtimeMax != null && c.runtimeMax <= 45 ? 0 : FEATURE_FLOOR;
    b.add(" and (m.runtime is null or m.runtime >= ?)", floor);
    if (c.runtimeMin != null && c.runtimeMin > FEATURE_FLOOR) b.add(" and m.runtime >= ?", c.runtimeMin);
    if (c.runtimeMax != null) b.add(" and m.runtime <= ?", c.runtimeMax);
    if (c.yearMin != null) b.add(" and extract(year from m.release_date) >= ?", c.yearMin);
    if (c.yearMax != null) b.add(" and extract(year from m.release_date) <= ?", c.yearMax);
    if (c.certificationMax != null) {
      // A film with no known certification is excluded: "family friendly" must not mean "unrated".
      b.add(" and coalesce(array_position(?::text[], m.certifications ->> 'CA'), array_position(?::text[], m.certifications ->> 'US')) <= ?", CERTIFICATIONS, CERTIFICATIONS, CERTIFICATIONS.indexOf(c.certificationMax) + 1);
    }
    if (personIds.length) b.add(" and exists (select 1 from movie_person mp where mp.movie_id = m.id and mp.person_id = any(?::int[]))", personIds);
    if (withoutIds.length) b.add(" and not exists (select 1 from movie_person mp where mp.movie_id = m.id and mp.person_id = any(?::int[]))", withoutIds);
    if (avail?.providers.length) {
      b.add(" and exists (select 1 from movie_provider mp where mp.movie_id = m.id and mp.region = ? and mp.provider_id = any(?::int[]) and mp.kind in ('flatrate', 'free', 'ads'))", avail.region, avail.providers);
    }
    if (exclude.size) b.add(" and m.id <> all(?::int[])", [...exclude]);
    if (queryVector) b.add(" order by e.embedding <=> ?::vector", vectorLiteral(queryVector));
    else b.add(random ? " order by random()" : " order by m.popularity desc nulls last");
    b.add(` limit ${CANDIDATES}`);
    const rows = queryVector ? await nearest(this.sql, (q) => b.run(q)) : await b.run(this.sql);
    return rows.map((r) => ({
      id: r.id,
      title: r.title,
      year: r.year ?? 0,
      runtime: r.runtime ?? null,
      language: r.original_language,
      genres: r.genres ?? [],
      moods: r.moods ?? null,
      energy: r.energy ?? null,
      intensity: r.emotional_intensity ?? null,
      romance: r.romance_level ?? null,
      humor: r.humor ?? null,
      suspense: r.suspense ?? null,
      ending: r.ending ?? null,
      contexts: r.contexts ?? null,
      confidence: r.confidence,
      voteAverage: r.vote_average,
      voteCount: r.vote_count,
      popularity: r.popularity,
      similarity: r.sim ?? null,
      embedding: null,
      summary: r.summary ?? null,
      countries: r.countries ?? [],
    }));
  }

  /** Which of these films feature any of these people (as cast or director). */
  async filmsWithPeople(personIds: number[], filmIds: number[]): Promise<Set<number>> {
    if (!personIds.length || !filmIds.length) return new Set();
    const rows = await this.sql`select distinct movie_id from movie_person where person_id = any(${personIds}::int[]) and movie_id = any(${filmIds}::int[])`;
    return new Set(rows.map((r) => r.movie_id as number));
  }

  /** Best-matching person for each name (trigram similarity, most credited wins ties). Names that match nothing are skipped. */
  async resolvePeople(names: string[]): Promise<number[]> {
    const ids: number[] = [];
    for (const name of names) {
      const [r] = await this.sql`select p.id from person p where similarity(p.name, ${name}) > ${TITLE_MATCH} order by similarity(p.name, ${name}) desc, (select count(*) from movie_person mp where mp.person_id = p.id) desc limit 1`;
      if (r) ids.push(r.id);
    }
    return ids;
  }

  async unresolvedPeople(names: string[], resolved: number[]): Promise<string[]> {
    if (names.length === resolved.length) return [];
    const missing: string[] = [];
    for (const name of names) if (!(await this.resolvePeople([name])).length) missing.push(name);
    return missing;
  }

  /** The catalogue films a typed title refers to. "Dune (2021)" picks by year. preferred: films this conversation has already shown. */
  async matchTitle(typed: string, preferred: Iterable<number> = []): Promise<TitleMatch> {
    const [, name = typed.trim(), year] = typed.trim().match(/^(.*\S)\s*\((\d{4})\)$/) ?? [];
    const mine = new Set(preferred);
    const rows = await this.sql`
      select id, title, original_title, coalesce(extract(year from release_date)::int, 0) as year,
        greatest(similarity(title, ${name}), similarity(coalesce(original_title, ''), ${name})) as score
      from movie where title % ${name} or lower(title) = lower(${name}) or lower(original_title) = lower(${name}) or id = any(${[...mine]}::int[])
      order by (lower(title) = lower(${name})) desc, score desc, popularity desc nulls last limit 400`;
    const key = plainTitle(name);
    const ref = (r: (typeof rows)[number]): TitleRef => ({ id: r.id, title: r.title, year: r.year });
    let exact = rows.filter((r) => key !== "" && (plainTitle(r.title) === key || plainTitle(r.original_title ?? "") === key) && (!year || r.year === Number(year)));
    if (exact.some((r) => mine.has(r.id))) exact = exact.filter((r) => mine.has(r.id));
    const close = exact.length ? undefined : rows.find((r) => r.score >= 0.3);
    return { exact: exact.map(ref), close: close ? ref(close) : null };
  }

  async embeddingOf(movieId: number): Promise<number[] | null> {
    const [r] = await this.sql`select embedding::text as v from movie_embedding where movie_id = ${movieId}`;
    return r ? parseVector(r.v) : null;
  }

  async embeddings(ids: number[]): Promise<Map<number, number[]>> {
    const out = new Map<number, number[]>();
    if (ids.length) for (const r of await this.sql`select movie_id, embedding::text as v from movie_embedding where movie_id = any(${ids}::int[])`) out.set(r.movie_id, parseVector(r.v));
    return out;
  }

  /** Average rating of the catalogue, the prior for the Bayesian quality term. Cached for an hour. */
  async catalogueMean(): Promise<number> {
    if (Date.now() - this.meanAt > 3_600_000) {
      const [r] = await this.sql`select coalesce(avg(vote_average), 6.5)::float8 as m from movie where vote_count >= ${MIN_VOTES}`;
      this.mean = r.m;
      this.meanAt = Date.now();
    }
    return this.mean;
  }
}
