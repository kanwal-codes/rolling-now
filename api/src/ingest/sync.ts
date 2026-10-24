import { dayFromNow } from "../dates.ts";
import { mapMovie } from "./mapper.ts";
import type { TmdbClient } from "./tmdb.ts";
import type { CatalogueWriter } from "./writer.ts";

const TMDB_PAGE_CAP = 500;
const LANGUAGES = ["en", "hi"];

/**
 * maxFilms: maximum films to fetch in this run. minYear: oldest release year to include. perSlice: cap on films per (language, year) slice, so one busy
 * year does not use the whole limit. force: refetch films even if synced within the last 7 days.
 */
export interface SyncOptions {
  limit: number;
  minYear: number;
  perSlice: number;
  minVotesEn: number;
  minVotesHi: number;
  force: boolean;
}

export const defaultOptions = (): SyncOptions => ({ limit: Number.MAX_SAFE_INTEGER, minYear: 1950, perSlice: 250, minVotesEn: 300, minVotesHi: 30, force: false });

/** The ingest jobs. Idempotent and resumable: films synced recently are skipped, so a failed run can simply be re-run. */
export class CatalogueSync {
  private readonly tmdb: TmdbClient;
  private readonly writer: CatalogueWriter;
  private readonly regions: string[];

  constructor(tmdb: TmdbClient, writer: CatalogueWriter, regions: string[]) {
    this.tmdb = tmdb;
    this.writer = writer;
    this.regions = regions;
  }

  /** Slices discover by language and release year (past TMDB's 500-page cap), then fetches each film once. */
  async syncCatalogue(o: SyncOptions): Promise<number> {
    const ids = new Set<number>();
    const thisYear = new Date().getFullYear();
    slices: for (let year = thisYear; year >= o.minYear; year--) {
      for (const lang of LANGUAGES) {
        const slice: number[] = [];
        for (let page = 1; page <= TMDB_PAGE_CAP && slice.length < o.perSlice; page++) {
          const res = await this.tmdb.discover(
            { with_original_language: lang, primary_release_year: String(year), "vote_count.gte": String(lang === "hi" ? o.minVotesHi : o.minVotesEn), sort_by: "popularity.desc", include_adult: "false" },
            page,
          );
          res.results.forEach((s) => slice.push(s.id));
          if (page >= res.total_pages) break;
        }
        slice.slice(0, o.perSlice).forEach((id) => ids.add(id));
        if (ids.size >= o.limit) break slices;
      }
      console.log(`Collected ${ids.size} ids through ${year}`);
    }
    return this.fetch([...ids].slice(0, o.limit), o.force ? 0 : 7);
  }

  /** Upcoming, now playing, recent and trending releases, in any language (a Korean hit belongs here as much as an English one), refreshed daily. */
  async syncNew(): Promise<number> {
    const ids = new Set<number>();
    for (const region of this.regions) {
      for (let page = 1; page <= 3; page++) {
        (await this.tmdb.nowPlaying(region, page)).results.forEach((s) => ids.add(s.id));
        (await this.tmdb.upcoming(region, page)).results.forEach((s) => ids.add(s.id));
      }
    }
    for (let page = 1; page <= 5; page++) {
      const res = await this.tmdb.discover(
        { "primary_release_date.gte": dayFromNow(-90), "primary_release_date.lte": dayFromNow(120), sort_by: "popularity.desc", include_adult: "false" },
        page,
      );
      res.results.forEach((s) => ids.add(s.id));
    }
    for (let page = 1; page <= 2; page++) (await this.tmdb.trending(page)).results.forEach((s) => ids.add(s.id));
    return this.fetch([...ids], 1, true);
  }

  /** Which streaming services exist in each region, in TMDB's display order. */
  async syncProviders() {
    for (const region of this.regions) {
      await this.writer.upsertRegionProviders(region, (await this.tmdb.providers(region)).results);
      console.log(`Providers synced for ${region}`);
    }
  }

  /** The catalogue proper is English and Hindi; films that are new or trending are kept in any language, so a hit from anywhere can be opened. */
  private async fetch(ids: number[], freshDays: number, anyLanguage = false): Promise<number> {
    const skip = freshDays > 0 ? await this.writer.freshIds(ids, freshDays) : new Set<number>();
    const todo = ids.filter((id) => !skip.has(id));
    console.log(`${todo.length} films to fetch (${skip.size} already fresh)`);
    let done = 0;
    for (const id of todo) {
      try {
        const movie = await this.tmdb.movie(id);
        if (movie && (anyLanguage || LANGUAGES.includes(movie.original_language ?? ""))) {
          await this.writer.upsert(mapMovie(movie, this.regions));
          done++;
        }
      } catch (e) {
        console.warn(`Skipping film ${id}: ${(e as Error).message}`);
      }
      if ((done + 1) % 100 === 0) console.log(`${done} / ${todo.length} films stored`);
    }
    console.log(`Stored ${done} films`);
    return done;
  }
}
