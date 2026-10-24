import type { Config } from "../config.ts";

/** The slice of TMDB's JSON the app reads. Unknown fields are ignored. */
export interface TmdbPage<T> {
  page: number;
  total_pages: number;
  results: T[];
}
export interface TmdbSummary {
  id: number;
  title: string;
  release_date?: string;
}
export interface TmdbProvider {
  provider_id: number;
  provider_name: string;
  logo_path?: string | null;
  display_priority?: number | null;
}
export interface TmdbOffers {
  flatrate?: TmdbProvider[];
  free?: TmdbProvider[];
  ads?: TmdbProvider[];
  rent?: TmdbProvider[];
  buy?: TmdbProvider[];
}
export interface TmdbMovie {
  id: number;
  title: string;
  original_title?: string;
  overview?: string;
  tagline?: string;
  release_date?: string;
  runtime?: number | null;
  original_language?: string;
  popularity?: number;
  vote_average?: number;
  vote_count?: number;
  poster_path?: string | null;
  backdrop_path?: string | null;
  genres?: { id: number; name: string }[];
  production_countries?: { iso_3166_1: string; name?: string }[];
  credits?: {
    cast?: { id: number; name: string; character?: string; profile_path?: string | null; order?: number }[];
    crew?: { id: number; name: string; job?: string; profile_path?: string | null }[];
  };
  keywords?: { keywords?: { name: string }[] };
  release_dates?: { results?: { iso_3166_1: string; release_dates?: { certification?: string; release_date?: string; type: number }[] }[] };
  images?: { logos?: { file_path: string; iso_639_1?: string | null; vote_average?: number }[] };
  "watch/providers"?: { results?: Record<string, TmdbOffers> };
}
export interface TmdbVideo {
  key: string;
  name?: string;
  site: string;
  type: string;
  official?: boolean;
  published_at?: string;
}
export interface TmdbPerson {
  id: number;
  name: string;
  biography?: string;
  birthday?: string | null;
  place_of_birth?: string | null;
  profile_path?: string | null;
  known_for_department?: string;
}

const ATTEMPTS = 4;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Thin TMDB v3 client: bearer auth, a request-rate throttle, and retries on 429 and 5xx. The token is never logged. */
export class TmdbClient {
  private readonly minInterval: number;
  private nextSlot = 0;

  private readonly cfg: Config["tmdb"];
  private readonly fetchImpl: typeof fetch;

  constructor(cfg: Config["tmdb"], fetchImpl: typeof fetch = fetch) {
    this.cfg = cfg;
    this.fetchImpl = fetchImpl;
    this.minInterval = cfg.requestsPerSecond > 0 ? 1000 / cfg.requestsPerSecond : 0;
  }

  get enabled() {
    return this.cfg.readToken.trim() !== "";
  }

  discover(params: Record<string, string>, page: number) {
    return this.need(this.get<TmdbPage<TmdbSummary>>("/discover/movie", { ...params, page: String(page) }));
  }

  nowPlaying(region: string, page: number) {
    return this.need(this.get<TmdbPage<TmdbSummary>>("/movie/now_playing", { region, page: String(page) }));
  }

  upcoming(region: string, page: number) {
    return this.need(this.get<TmdbPage<TmdbSummary>>("/movie/upcoming", { region, page: String(page) }));
  }

  trending(page: number) {
    return this.need(this.get<TmdbPage<TmdbSummary>>("/trending/movie/week", { page: String(page) }));
  }

  /** One call with everything the catalogue stores. Null when TMDB has no such film. */
  movie(id: number) {
    return this.get<TmdbMovie>(`/movie/${id}`, { append_to_response: "credits,keywords,release_dates,watch/providers,images", include_image_language: "en,null" });
  }

  videos(id: number) {
    return this.get<{ results?: TmdbVideo[] }>(`/movie/${id}/videos`, { language: "en-US" });
  }

  person(id: number) {
    return this.get<TmdbPerson>(`/person/${id}`, {});
  }

  providers(region: string) {
    return this.need(this.get<{ results: TmdbProvider[] }>("/watch/providers/movie", { watch_region: region }));
  }

  private async need<T>(p: Promise<T | null>): Promise<T> {
    const v = await p;
    if (v === null) throw new Error("TMDB returned nothing");
    return v;
  }

  private async get<T>(path: string, params: Record<string, string>): Promise<T | null> {
    const url = `${this.cfg.baseUrl}${path}?${new URLSearchParams(params)}`;
    for (let attempt = 1; ; attempt++) {
      await this.throttle();
      const res = await this.fetchImpl(url, { headers: { authorization: `Bearer ${this.cfg.readToken}`, accept: "application/json" } });
      if (res.ok) return (await res.json()) as T;
      if (res.status === 404) return null;
      const retryable = res.status === 429 || res.status >= 500;
      if (!retryable || attempt === ATTEMPTS) throw new Error(`TMDB ${path} answered ${res.status}`);
      const retryAfter = res.headers.get("retry-after");
      await sleep(res.status === 429 && retryAfter ? Number(retryAfter) * 1000 : 500 * 2 ** (attempt - 1));
    }
  }

  /** Spaces requests evenly. */
  private async throttle() {
    if (!this.minInterval) return;
    const now = performance.now();
    const wait = this.nextSlot - now;
    this.nextSlot = Math.max(now, this.nextSlot) + this.minInterval;
    if (wait > 0) await sleep(wait);
  }
}
