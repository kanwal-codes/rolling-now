import type Anthropic from "@anthropic-ai/sdk";
import { inject } from "vitest";
import { createApp } from "../src/app.ts";
import type { RemoveLogin } from "../src/auth.ts";
import { Awards } from "../src/catalog/awards.ts";
import { loadConfig } from "../src/config.ts";
import { connect, type Sql } from "../src/db.ts";
import { dayFromNow } from "../src/dates.ts";
import type { EmbeddingClient } from "../src/enrich/embeddings.ts";
import type { IntentParser } from "../src/chat/intent.ts";
import { mapMovie } from "../src/ingest/mapper.ts";
import type { TmdbMovie, TmdbPage } from "../src/ingest/tmdb.ts";
import { buildServices } from "../src/services.ts";
import type { Claims } from "../src/user/service.ts";

/** TMDB-shaped JSON for tests. Dates are relative to today so New / Coming soon stays valid. */
export const today = (offsetDays: number) => dayFromNow(offsetDays);

/** An offers block for one region, e.g. watch("CA", "flatrate", 8, "Netflix"). */
export const watch = (region: string, kind: string, providerId: number, name: string) => ({
  results: { [region]: { link: "https://www.themoviedb.org/movie/x/watch", [kind]: [{ provider_id: providerId, provider_name: name, logo_path: `/p${providerId}.jpg`, display_priority: 1 }] } },
});

export const noOffers = () => ({ results: {} });

/**
 * genres: "35:Comedy,10749:Romance". theatrical: release date in CA (type 3), or null for none.
 */
export function movie(id: number, title: string, lang: string, release: string, runtime: number, genres: string, popularity: number, votes: number, average: number, theatrical: string | null = null, watchProviders: unknown = noOffers()): TmdbMovie {
  return {
    id,
    title,
    original_title: title,
    overview: `An overview of ${title}.`,
    tagline: "A tagline.",
    release_date: release,
    runtime,
    original_language: lang,
    popularity,
    vote_average: average,
    vote_count: votes,
    poster_path: `/poster${id}.jpg`,
    backdrop_path: `/back${id}.jpg`,
    genres: genres.split(",").map((g) => ({ id: Number(g.split(":")[0]), name: g.split(":")[1] })),
    production_countries: [{ iso_3166_1: "US", name: "United States of America" }],
    credits: {
      cast: [
        { id: id * 10 + 1, name: `Actor One ${id}`, character: "Lead", profile_path: `/a${id}.jpg`, order: 0 },
        { id: id * 10 + 2, name: `Actor Two ${id}`, character: "Friend", profile_path: null, order: 1 },
      ],
      crew: [
        { id: id * 10, name: `Director ${id}`, job: "Director", profile_path: null },
        { id: id * 10 + 3, name: "Someone", job: "Editor", profile_path: null },
      ],
    },
    keywords: { keywords: [{ name: "rain" }, { name: "sunday" }] },
    release_dates: {
      results: [
        { iso_3166_1: "CA", release_dates: [{ certification: "PG", release_date: `${release}T00:00:00.000Z`, type: 4 }, ...(theatrical ? [{ release_date: `${theatrical}T00:00:00.000Z`, type: 3 }] : [])] },
        { iso_3166_1: "US", release_dates: [{ certification: "PG-13", release_date: `${release}T00:00:00.000Z`, type: 3 }] },
        { iso_3166_1: "FR", release_dates: [{ certification: "", release_date: `${release}T00:00:00.000Z`, type: 3 }] },
      ],
    },
    images: { logos: [{ file_path: `/logo-fr${id}.png`, iso_639_1: "fr", vote_average: 9 }, { file_path: `/logo-en${id}.png`, iso_639_1: "en", vote_average: 5 }] },
    "watch/providers": watchProviders as TmdbMovie["watch/providers"],
  };
}

export const page = (totalPages: number, ...ids: number[]): TmdbPage<{ id: number; title: string; release_date: string }> => ({
  page: 1,
  total_pages: totalPages,
  results: ids.map((id) => ({ id, title: `Film ${id}`, release_date: "2026-01-01" })),
});

/** A vector of the catalogue's size with the first few numbers set and the rest zero. */
export const vec = (...head: number[]) => Array.from({ length: 1536 }, (_, i) => head[i] ?? 0);

export const sqlForTests = (): Sql => connect(inject("dbUrl"), { max: 4 });

export const resetDb = (sql: Sql) => sql`truncate movie, person, provider, app_user, chat_log, chat_usage, deleted_account cascade`;

/** Everything wired against the test database, with the model and embeddings stubbed. Sign-in accepts a token that is just a user id. */
export function testApp(sql: Sql, overrides: { intent?: IntentParser; embeddings?: EmbeddingClient; cronSecret?: string; awards?: Awards; removeLogin?: RemoveLogin; anthropic?: Anthropic } = {}) {
  const cfg = loadConfig({});
  // no awards unless a test brings its own, so the real file never leaks into expectations
  const services = buildServices(cfg, sql, { ...overrides, awards: overrides.awards ?? new Awards({ built: "", films: {} }) });
  const verify = async (token: string): Promise<Claims> => {
    if (token.startsWith("bad")) throw new Error("not a valid token");
    return { sub: token };
  };
  const app = createApp(services, verify, overrides.cronSecret);
  const call = async (method: string, path: string, opts: { as?: string; body?: unknown; headers?: Record<string, string> } = {}) => {
    const res = await app.request(path, {
      method,
      headers: { ...(opts.body !== undefined ? { "content-type": "application/json" } : {}), ...(opts.as ? { authorization: `Bearer ${opts.as}` } : {}), ...opts.headers },
      body: opts.body === undefined ? undefined : typeof opts.body === "string" ? opts.body : JSON.stringify(opts.body),
    });
    const text = await res.text();
    let json: any;
    try {
      json = text ? JSON.parse(text) : undefined;
    } catch {
      json = text;
    }
    return { status: res.status, json };
  };
  return { cfg, services, app, call, get: (p: string, as?: string) => call("GET", p, { as }) };
}

/** One round of a scripted model: what it writes, and the tools it calls. An Error makes the round fail. */
/** blocks: a reply in several pieces, as with a web search. Each is [block type, its text]. */
export type Round = { text?: string; blocks?: [string, string?][]; tools?: [string, Record<string, unknown>][] } | Error;

/** Stands in for Claude: each request takes the next scripted round. Records what was asked and what the tools answered. */
export function fakeClaude() {
  const script: Round[] = [];
  const requests: any[] = [];
  const client = {
    messages: {
      stream: (params: any) => {
        requests.push(structuredClone(params));
        const round = script.shift() ?? {};
        const on: Record<string, (x: any) => void> = {};
        const onText = (d: string) => on.text?.(d);
        return {
          on: (event: string, fn: (x: any) => void) => void (on[event] = fn),
          finalMessage: async () => {
            if (round instanceof Error) throw round;
            if (round.text) onText(round.text);
            for (const [type, text] of round.blocks ?? []) {
              on.streamEvent?.({ type: "content_block_start", content_block: { type } });
              if (text) onText(text);
            }
            const content = [...(round.text ? [{ type: "text", text: round.text }] : []), ...(round.tools ?? []).map(([name, input], i) => ({ type: "tool_use", id: `t${requests.length}_${i}`, name, input }))];
            const searches = (round.blocks ?? []).filter(([type]) => type === "server_tool_use").length;
            return { content, stop_reason: round.tools?.length ? "tool_use" : "end_turn", usage: { input_tokens: 100, output_tokens: 10, server_tool_use: { web_search_requests: searches } } };
          },
        };
      },
    },
  };
  /** What the tools sent back to the model in answer to the given request (1 is the second request). */
  const results = (request: number) => (requests[request]?.messages.at(-1)?.content ?? []).map((r: any) => JSON.parse(r.content));
  return { script, requests, results, client: client as unknown as Anthropic };
}

/** Stores a film as the ingest would. */
export const put = (services: ReturnType<typeof buildServices>, json: TmdbMovie, regions = ["CA"]) => services.writer.upsert(mapMovie(json, regions));
