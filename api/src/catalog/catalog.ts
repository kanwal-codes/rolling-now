import { dayFromNow, isoDate } from "../dates.ts";
import type { Row, Sql } from "../db.ts";
import { Builder, nearest, vectorLiteral } from "../db.ts";
import type { TmdbClient } from "../ingest/tmdb.ts";
import { Awards } from "./awards.ts";
import { GENRE_MOODS, moodsFromGenres, moodsFromTags, TAG_MOODS } from "./moods.ts";
import type { AwardFilm, AwardShelf, Availability, Film, FilmDetail, Home, MoreRow, NewFilms, PersonDetail, Provider, Vibe } from "./views.ts";

const COLS = "m.id, m.title, m.release_date, m.runtime, m.overview, m.tagline, m.poster_path, m.backdrop_path, m.logo_path";
/** A film is in a mood by its tags when it has them, by its genres otherwise. Needs "left join movie_tag t". */
const MOOD_MATCH = "((t.movie_id is not null and t.moods && ?::text[]) or (t.movie_id is null and m.genres && ?::text[]))";
const PAGE_SIZE = 60;
const STREAMING = ["flatrate", "free", "ads"];
/** A tier or resold channel of a service ("Netflix Standard with Ads", "Crave Amazon Channel"), not a service of its own. */
const TIER = / (with ads|amazon channel|apple tv channel|premium|basic|standard)\b/i;
/** The service a listing belongs to: "Netflix Standard with Ads" and "Paramount+ Amazon Channel" are "netflix" and "paramount plus". */
const serviceOf = (name: string) => name.toLowerCase().replace(/\+/g, " plus").replace(/\s*(standard with ads|basic with ads|with ads|amazon channel|apple tv channel|premium|basic|standard)\b/g, "").replace(/\s+/g, " ").trim();
/** The listing without tiers whose service is listed too, so a film shows "Netflix" rather than Netflix twice over. */
const withoutTiers = <T extends { name: string }>(list: T[], among: T[] = list): T[] =>
  list.filter((p) => !(TIER.test(p.name) && among.some((o) => o !== p && !TIER.test(o.name) && serviceOf(o.name) === serviceOf(p.name))));
const BASE = "https://image.tmdb.org/t/p/";

/** TMDB image URLs. Paths under /sample/ are served by the web app itself (dev seed data). */
export function img(path: string | null | undefined, size: string): string | null {
  if (!path || !path.trim()) return null;
  return path.startsWith("/sample/") ? path : BASE + size + path;
}

export const film = (r: Row, extra: Pick<Film, "date" | "job"> = {}): Film => ({
  id: String(r.id),
  title: r.title,
  year: r.release_date ? Number(String(r.release_date).slice(0, 4)) : 0,
  runtime: r.runtime ?? null,
  overview: r.overview ?? "",
  tagline: r.tagline ?? "",
  poster: img(r.poster_path, "w500"),
  backdrop: img(r.backdrop_path, "w1280"),
  thumb: img(r.backdrop_path, "w780"),
  logo: img(r.logo_path, "w500"),
  ...extra,
});

export interface SearchQuery {
  q?: string | null;
  mood?: string | null;
  runtimeMax?: number | null;
  decade?: number | null;
  language?: string | null;
  sort?: string | null;
  region?: string | null;
  providers?: number[];
  page?: number;
}

/** Escapes % and _ so user text is matched literally by like/ilike. */
export const likeEscape = (s: string) => s.replace(/\\/g, "\\\\").replace(/%/g, "\\%").replace(/_/g, "\\_");

const languageNames = new Intl.DisplayNames(["en"], { type: "language" });
const languageName = (code: string) => {
  try {
    return languageNames.of(code) ?? code;
  } catch {
    return code;
  }
};

/** Read side of the catalogue. Everything the web shows about a film comes from here. */
export class Catalog {
  private readonly sql: Sql;
  private readonly tmdb: TmdbClient;
  private readonly awards: Awards;

  constructor(sql: Sql, tmdb: TmdbClient, awards = new Awards()) {
    this.sql = sql;
    this.tmdb = tmdb;
    this.awards = awards;
  }

  async home(): Promise<Home> {
    const { sql } = this;
    const picks = await sql.unsafe(`select ${COLS} from movie m where m.backdrop_path is not null and coalesce(m.overview, '') <> '' and m.vote_count >= 200 order by m.popularity desc nulls last limit 6`);
    // The strip above, the trending row and the mood rows show different films. A small catalogue cannot afford that, so a row that would be nearly empty keeps its repeats.
    const shown = new Set<number>(picks.map((r) => r.id as number));
    const fresh = (rows: Row[], size: number) => {
      const unseen = rows.filter((r) => !shown.has(r.id as number));
      const take = (unseen.length >= 8 ? unseen : rows).slice(0, size);
      for (const r of take) shown.add(r.id as number);
      return take;
    };
    const trending = fresh(await sql.unsafe(`select ${COLS} from movie m where m.poster_path is not null order by m.popularity desc nulls last limit 30`), 24);
    // The popular films fit several moods, so the narrow moods choose first.
    const moods: Record<string, Film[]> = {};
    for (const mood of ["romantic", "eerie", "tense", "cozy", "thoughtful", "lively"]) {
      const rows = await new Builder()
        .add(`select ${COLS} from movie m left join movie_tag t on t.movie_id = m.id where m.poster_path is not null and ${MOOD_MATCH} and m.vote_count >= 400 and m.vote_average >= 6.5 order by m.popularity desc nulls last limit 300`, TAG_MOODS[mood], GENRE_MOODS[mood])
        .run(sql);
      moods[mood] = fresh(rows, 20).map((r) => film(r));
    }
    // The numbered list on Discover: films that are out, with enough votes that a thinly known title cannot take the top spot. It may repeat the rows above.
    const top = await sql.unsafe(`select ${COLS} from movie m where m.poster_path is not null and m.release_date <= $1::date and m.vote_count >= 100 order by m.popularity desc nulls last limit 10`, [isoDate(new Date())]);
    const awards = await this.awardShelf();
    return { source: "tmdb", picks: picks.map((r) => film(r)), trending: trending.map((r) => film(r)), top: top.map((r) => film(r)), moods, ...(awards && { awards }) };
  }

  private async awardShelf(): Promise<AwardShelf | undefined> {
    const latest = this.awards.latest();
    // more than are shown, as some winners are not in the catalogue or have no wide picture
    const newest = latest.ids.slice(0, 30);
    const most = this.awards.mostOscars().slice(0, 60);
    const india = this.awards.honouredInIndia();
    const all = [...new Set([...newest, ...most, ...india])];
    if (!all.length) return undefined;
    const rows = await this.sql.unsafe(`select ${COLS}, m.original_language, m.vote_count from movie m where m.id = any($1::int[]) and m.backdrop_path is not null`, [all]);
    const byId = new Map(rows.map((r) => [r.id as number, r]));
    const shelf = (ids: number[]): AwardFilm[] => ids.filter((id) => byId.has(id)).slice(0, 12).map((id) => ({ ...film(byId.get(id)!), awards: this.awards.of(id)! }));
    const hindi = india.filter((id) => byId.get(id)?.original_language === "hi").sort((a, b) => (byId.get(b)!.vote_count ?? 0) - (byId.get(a)!.vote_count ?? 0));
    const out = { ceremony: latest.ceremony, latest: shelf(newest), most: shelf(most), hindi: shelf(hindi) };
    return out.latest.length || out.most.length || out.hindi.length ? out : undefined;
  }

  /** Cards for the given ids, in the order given. Ids that no longer exist are skipped. */
  async films(ids: number[]): Promise<Film[]> {
    if (!ids.length) return [];
    const rows = await this.sql.unsafe(`select ${COLS} from movie m where m.id = any($1::int[])`, [ids]);
    const byId = new Map(rows.map((r) => [r.id as number, film(r)]));
    return ids.map((i) => byId.get(i)).filter((f): f is Film => !!f);
  }

  async detail(id: number): Promise<FilmDetail | null> {
    const { sql } = this;
    const [m] = await sql.unsafe(`select m.*, ${COLS.replace("m.id, ", "")} from movie m where m.id = $1`, [id]);
    if (!m) return null;
    const f = film(m);
    const genres: string[] = m.genres ?? [];
    const votes: number = m.vote_count ?? 0;
    // Everything below is independent of the rest, so it runs together: the page waits for the slowest part, not the sum of all of them.
    const directorsP = sql`select p.id, p.name from movie_person mp join person p on p.id = mp.person_id where mp.movie_id = ${id} and mp.role = 'director' order by p.name`.then((rows) => rows.map((r) => ({ id: String(r.id), name: r.name as string })));
    const castP = sql`select p.id, p.name, p.profile_path, mp.character from movie_person mp join person p on p.id = mp.person_id where mp.movie_id = ${id} and mp.role = 'cast' order by mp.billing limit 9`.then((rows) =>
      rows.map((r) => ({ id: String(r.id), name: r.name as string, role: (r.character ?? "") as string, photo: img(r.profile_path, "w185") })),
    );
    const similarP = this.similar(id, genres, m.keywords ?? [], m.original_language);
    const moreP = Promise.all([directorsP, castP, similarP]).then(([directors, cast, similar]) => this.moreRows(id, genres, m.original_language, similar, directors[0], cast[0]));
    const [vibe, directors, cast, similar, more, availability, trailer, inTheatres] = await Promise.all([
      this.vibeOf(id),
      directorsP,
      castP,
      similarP,
      moreP,
      this.availability(id),
      this.trailerOf(id, m.trailer_key, m.trailer_synced_at),
      sql`select distinct region from movie_release where movie_id = ${id} and type in (2, 3) and release_date between ${dayFromNow(-45)}::date and ${isoDate(new Date())}::date order by region`.then((rows) => rows.map((r) => r.region as string)),
    ]);
    return {
      id: f.id,
      title: f.title,
      year: f.year,
      runtime: f.runtime,
      overview: f.overview,
      tagline: f.tagline,
      poster: f.poster,
      backdrop: f.backdrop,
      thumb: f.thumb,
      logo: f.logo,
      genres,
      directors,
      cast,
      score: votes > 0 ? Math.round((m.vote_average ?? 0) * 10) / 10 : null,
      votes: votes > 0 ? votes : null,
      certification: certification(m.certifications),
      releaseDate: m.release_date ?? null,
      language: languageName(m.original_language),
      countries: m.countries ?? [],
      moods: vibe ? moodsFromTags(vibe.moods) : moodsFromGenres(genres),
      similar,
      more,
      availability,
      vibe,
      awards: this.awards.of(id),
      trailer,
      inTheatres,
    };
  }

  /**
   * What to watch after this film, in rows: films like it by feel, films that share its genres (and the mix of its two main ones), more from its director and its
   * lead, and one row that is deliberately unlike it. A film shows up in one row only. Rows with fewer than four films are left out.
   */
  private async moreRows(id: number, genres: string[], language: string, similar: Film[], director?: { id: string; name: string }, lead?: { id: string; name: string }): Promise<MoreRow[]> {
    const { sql } = this;
    const q = (text: string, params: unknown[]) => sql.unsafe(text, params as any[]).then((rows) => rows.map((r) => film(r)));
    const where = "m.id <> $1 and m.poster_path is not null and m.release_date <= current_date";
    const byGenre = (gs: string[]) => q(`select ${COLS} from movie m where ${where} and m.vote_count >= 500 and m.genres @> $2::text[] order by (m.original_language = $3) desc, m.popularity desc nulls last limit 30`, [id, gs, language]);
    const byPerson = (person: string) => q(`select ${COLS} from movie_person mp join movie m on m.id = mp.movie_id where ${where} and mp.person_id = $2 group by m.id order by m.popularity desc nulls last limit 30`, [id, Number(person)]);
    const [g1, g2] = genres;
    const [mix, first, second, byDirector, byLead, different] = await Promise.all([
      g1 && g2 ? byGenre([g1, g2]) : Promise.resolve([]),
      g1 ? byGenre([g1]) : Promise.resolve([]),
      genres[1] ? byGenre([genres[1]]) : Promise.resolve([]),
      director ? byPerson(director.id) : Promise.resolve([]),
      lead ? byPerson(lead.id) : Promise.resolve([]),
      genres.length ? q(`select ${COLS} from movie m where ${where} and m.vote_count >= 3000 and m.vote_average >= 7.8 and not (m.genres && $2::text[]) order by md5(m.id::text || $1::text) limit 30`, [id, genres]) : Promise.resolve([]),
    ]);
    const lower = (g: string) => g.toLowerCase();
    const hasMix = mix.filter((f) => f.id !== String(id)).length >= 4; // the single-genre rows only stand in when there is no mix of the two
    const rows: MoreRow[] = [
      { id: "like", title: "More like this", reason: "Close in feel", films: similar },
      { id: "mix", title: g1 && g2 ? `More ${lower(g1)} and ${lower(g2)}` : "", reason: g1 && g2 ? `Films that are both ${lower(g1)} and ${lower(g2)}` : "", films: mix },
      { id: "genre-1", title: g1 && !hasMix ? `More ${lower(g1)}` : "", reason: g1 ? `Popular ${lower(g1)} films` : "", films: first },
      { id: "genre-2", title: g2 && !hasMix ? `More ${lower(g2)}` : "", reason: g2 ? `Popular ${lower(g2)} films` : "", films: second },
      { id: "director", title: director ? `More from ${director.name}` : "", reason: director ? `Also directed by ${director.name}` : "", films: byDirector },
      { id: "lead", title: lead ? `More with ${lead.name}` : "", reason: lead ? `${lead.name} in other films` : "", films: byLead },
      { id: "different", title: "Something completely different", reason: genres.length ? `Nothing like ${genres.map(lower).join(", ")}, but loved` : "Loved by a lot of people", films: different },
    ];
    const used = new Set<string>([String(id)]);
    const out: MoreRow[] = [];
    for (const r of rows) {
      const films = r.films.filter((f) => !used.has(f.id)).slice(0, r.id === "like" ? 10 : 20);
      if (films.length < 4 || !r.title) continue;
      films.forEach((f) => used.add(f.id));
      out.push({ ...r, films });
    }
    return out;
  }

  private async vibeOf(id: number): Promise<Vibe | null> {
    const [t] = await this.sql`select summary, moods, energy, emotional_intensity, pacing, romance_level, suspense, humor, contexts, confidence from movie_tag where movie_id = ${id}`;
    if (!t) return null;
    return {
      summary: t.summary,
      moods: t.moods ?? [],
      energy: t.energy,
      emotionalIntensity: t.emotional_intensity,
      pacing: t.pacing,
      romanceLevel: t.romance_level,
      suspense: t.suspense,
      humor: t.humor ?? [],
      contexts: t.contexts ?? [],
      confidence: t.confidence,
    };
  }

  /** Nearest films by embedding when the film has one; otherwise same language, then shared genres, then shared keywords. */
  private async similar(id: number, genres: string[], keywords: string[], language: string): Promise<Film[]> {
    const byVector = await nearest(this.sql, (q) =>
      q.unsafe(
        `select ${COLS} from movie_embedding e join movie m on m.id = e.movie_id where e.movie_id <> $1 and m.poster_path is not null and m.vote_count >= 50 order by e.embedding <=> (select embedding from movie_embedding where movie_id = $1) limit 10`,
        [id],
      ),
    );
    if (byVector.length) return byVector.map((r) => film(r));
    if (!genres.length) return [];
    const rows = await this.sql.unsafe(
      `select ${COLS} from movie m where m.id <> $1 and m.poster_path is not null and m.genres && $2::text[] order by (m.original_language = $3) desc, cardinality(array(select unnest(m.genres) intersect select unnest($2::text[]))) desc, cardinality(array(select unnest(m.keywords) intersect select unnest($4::text[]))) desc, m.popularity desc nulls last limit 10`,
      [id, genres, language, keywords],
    );
    return rows.map((r) => film(r));
  }

  private async availability(id: number): Promise<Record<string, Availability>> {
    const rows = await this.sql`select mp.region, mp.kind, p.id, p.name, p.logo_path from movie_provider mp join provider p on p.id = mp.provider_id where mp.movie_id = ${id} order by mp.region, p.name`;
    const byRegion = new Map<string, Record<string, Provider[]>>();
    for (const r of rows) {
      const kinds = byRegion.get(r.region) ?? {};
      (kinds[r.kind] ??= []).push({ id: r.id, name: r.name, logo: img(r.logo_path, "w92") });
      byRegion.set(r.region, kinds);
    }
    const out: Record<string, Availability> = {};
    for (const [region, k] of byRegion) {
      // A tier counts as a duplicate of its service wherever the service streams, so "Netflix" under subscription hides "Netflix Standard with Ads" under ads.
      const streaming = [...(k.flatrate ?? []), ...(k.free ?? []), ...(k.ads ?? [])];
      const own = (list: Provider[] = []) => withoutTiers(list, streaming);
      out[region] = { flatrate: own(k.flatrate), free: own(k.free), ads: own(k.ads), rent: withoutTiers(k.rent ?? []), buy: withoutTiers(k.buy ?? []) };
    }
    return out;
  }

  /** A page of films, and how many match in all (0 for a page past the end). */
  async search(s: SearchQuery): Promise<{ films: Film[]; total: number }> {
    const b = new Builder().add(`select ${COLS}, count(*) over()::int as total from movie m left join movie_tag t on t.movie_id = m.id where m.poster_path is not null`);
    const text = !!s.q && s.q.trim() !== "";
    const q = s.q?.trim() ?? "";
    const like = `%${likeEscape(q)}%`;
    if (text) {
      b.add(" and (m.title ilike ? or m.title % ? or exists (select 1 from movie_person mp join person p on p.id = mp.person_id where mp.movie_id = m.id and p.name ilike ?))", like, q, like);
    }
    if (s.mood && s.mood in GENRE_MOODS) b.add(` and ${MOOD_MATCH}`, TAG_MOODS[s.mood], GENRE_MOODS[s.mood]);
    if (s.runtimeMax != null) b.add(" and m.runtime <= ?", s.runtimeMax);
    if (s.language) b.add(" and m.original_language = ?", s.language);
    if (s.decade != null) b.add(" and m.release_date >= ?::date and m.release_date < ?::date", `${s.decade}-01-01`, `${s.decade + 10}-01-01`);
    if (s.providers?.length) {
      b.add(" and exists (select 1 from movie_provider mpv where mpv.movie_id = m.id and mpv.region = ? and mpv.provider_id = any(?::int[]) and mpv.kind = any(?::text[]))", s.region ?? "CA", s.providers, STREAMING);
    }
    const sort = s.sort ?? "popular";
    if (sort === "rating") b.add(" and m.vote_count >= 1000 order by m.vote_average desc nulls last, m.vote_count desc");
    else if (sort === "newest") b.add(" order by m.release_date desc nulls last");
    // Films named like the query come first; films matched only through a person (a director, a cast member) follow, most popular first.
    else if (text) b.add(" order by case when m.title ilike ? then greatest(similarity(m.title, ?), 0.5) when similarity(m.title, ?) >= 0.3 then similarity(m.title, ?) else 0 end desc, m.popularity desc nulls last", like, q, q, q);
    else b.add(" order by m.popularity desc nulls last");
    b.add(` limit ${PAGE_SIZE} offset ${Math.max(0, s.page ?? 0) * PAGE_SIZE}`);
    const rows = await b.run(this.sql);
    return { films: rows.map((r) => film(r)), total: rows[0]?.total ?? 0 };
  }

  /** Films whose feel is closest to a free-text description, e.g. "a warm hug after a terrible day". */
  async vibe(query: ArrayLike<number>, limit: number): Promise<Film[]> {
    const rows = await nearest(this.sql, (q) =>
      q.unsafe(`select ${COLS} from movie_embedding e join movie m on m.id = e.movie_id where m.poster_path is not null and m.vote_count >= 100 order by e.embedding <=> $1::vector limit $2`, [vectorLiteral(query), limit]),
    );
    return rows.map((r) => film(r));
  }

  /** popularFirst orders coming and newly streaming films by how talked about they are (Discover), not by date (the New page). */
  async news(region: string, providers: number[], popularFirst = false): Promise<NewFilms> {
    const { sql } = this;
    const today = isoDate(new Date());
    const theatrical = `select ${COLS}, min(r.release_date)::text as d from movie m join movie_release r on r.movie_id = m.id where r.region = $1 and r.type in (2, 3) and m.poster_path is not null and `;
    const dated = (r: Row) => film(r, { date: r.d });
    const nowPlaying = await sql.unsafe(`${theatrical}r.release_date between $2::date and $3::date group by m.id order by m.popularity desc nulls last limit 20`, [region, dayFromNow(-45), today]);
    // The most talked-about releases of the next few months, shown in date order, so unknown titles do not fill the list.
    const upcoming = (await sql.unsafe(`${theatrical}r.release_date > $2::date and r.release_date <= $3::date group by m.id order by m.popularity desc nulls last limit 36`, [region, today, dayFromNow(120)]));
    if (!popularFirst) upcoming.sort((a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : 0));
    const landed = providers.length
      ? await sql.unsafe(
          `select ${COLS}, m.release_date::text as d from movie m where m.poster_path is not null and m.release_date between $2::date and $3::date and exists (select 1 from movie_provider mpv where mpv.movie_id = m.id and mpv.region = $1 and mpv.provider_id = any($4::int[]) and mpv.kind = any($5::text[])) order by ${popularFirst ? "m.popularity desc nulls last" : "m.release_date desc"} limit 24`,
          [region, dayFromNow(-150), today, providers, STREAMING],
        )
      : [];
    return { source: "tmdb", nowPlaying: nowPlaying.map(dated), upcoming: upcoming.map(dated), landed: landed.map(dated) };
  }

  async person(id: number): Promise<PersonDetail | null> {
    const { sql } = this;
    const read = async () =>
      (await sql`select id, name, profile_path, biography, birthday::text as birthday, place_of_birth, known_for, detail_synced_at from person where id = ${id}`)[0];
    let p = await read();
    if (!p) return null;
    if (p.detail_synced_at == null && this.tmdb.enabled) {
      await this.fetchDetails(id);
      p = (await read()) ?? p;
    }
    const films = (
      await sql`select ${sql.unsafe(COLS)}, string_agg(distinct case when mp.role = 'director' then 'Director' else coalesce(nullif(mp.character, ''), 'Actor') end, ', ') as job from movie_person mp join movie m on m.id = mp.movie_id where mp.person_id = ${id} and m.poster_path is not null group by m.id order by m.popularity desc nulls last limit 36`
    ).map((r) => film(r, { job: r.job }));
    const mostlyDirected = films.filter((f) => f.job === "Director").length * 2 > films.length;
    return {
      id: String(id),
      name: p.name,
      photo: img(p.profile_path, "w500"),
      known: mostlyDirected ? "Directing" : (p.known_for ?? "Acting"),
      bio: p.biography ?? "",
      born: p.birthday ?? null,
      place: p.place_of_birth ?? null,
      films,
      source: "tmdb",
    };
  }

  /** Biographies are fetched on first view, then kept. */
  /** The stored trailer, or (the first time a film is opened) the best YouTube trailer TMDB lists: official first, then the newest. Remembered either way. */
  private async trailerOf(id: number, key: string | null, syncedAt: unknown): Promise<string | null> {
    if (key || syncedAt || !this.tmdb.enabled) return key ?? null;
    try {
      // Not the audio-described, captioned or signed versions, which are for a particular audience, nor trailers for a re-release or a different cut.
      const odd = /audio.?describ|described|captioned|sign language|\bASL\b|\bAD\b|re-?release|anniversary|restor|imax|teaser|behind the scenes|featurette|clip/i;
      const found = ((await this.tmdb.videos(id))?.results ?? []).filter((v) => v.site === "YouTube" && (v.type === "Trailer" || v.type === "Teaser") && !odd.test(v.name ?? ""));
      const rank = (v: { name?: string; type: string; official?: boolean }) => Number(/official trailer/i.test(v.name ?? "")) * 4 + Number(v.type === "Trailer") * 2 + Number(!!v.official);
      found.sort((a, b) => rank(b) - rank(a) || (b.published_at ?? "").localeCompare(a.published_at ?? ""));
      const best = found[0]?.key ?? null;
      await this.sql`update movie set trailer_key = ${best}, trailer_synced_at = now() where id = ${id}`;
      return best;
    } catch (e) {
      console.warn(`Could not fetch the trailer of film ${id}: ${(e as Error).message}`);
      return null;
    }
  }

  private async fetchDetails(id: number) {
    try {
      const t = await this.tmdb.person(id);
      if (!t) return;
      await this.sql`update person set biography = ${t.biography ?? null}, birthday = nullif(${t.birthday ?? ""}, '')::date, place_of_birth = ${t.place_of_birth ?? null}, known_for = ${t.known_for_department ?? null}, profile_path = coalesce(${t.profile_path ?? null}, profile_path), detail_synced_at = now() where id = ${id}`;
    } catch (e) {
      console.warn(`Could not fetch person ${id}: ${(e as Error).message}`);
    }
  }

  async providers(region: string): Promise<Provider[]> {
    // The services with the most streamable films here come first. Tiers and resold channels ("... with Ads", "... Amazon Channel") are left out, as the service itself is listed.
    const rows = await this.sql`select p.id, p.name, p.logo_path from provider p join provider_region pr on pr.provider_id = p.id left join movie_provider mp on mp.provider_id = p.id and mp.region = pr.region and mp.kind = any(${STREAMING}) where pr.region = ${region} group by p.id, p.name, p.logo_path, pr.display_priority order by count(mp.movie_id) desc, pr.display_priority nulls last, p.name limit 60`;
    const seen = new Set<string>();
    return rows
      .filter((r) => !TIER.test(r.name) && !seen.has(r.name) && !!seen.add(r.name))
      .slice(0, 30)
      .map((r) => ({ id: r.id, name: r.name, logo: img(r.logo_path, "w92") }));
  }
}

function certification(certs: Record<string, unknown> | null): string | null {
  if (!certs) return null;
  for (const region of ["CA", "US", "GB", "IN"]) {
    const v = certs[region];
    if (typeof v === "string" && v.trim() !== "") return v;
  }
  return null;
}
