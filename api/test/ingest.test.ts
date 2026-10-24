import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { mapMovie } from "../src/ingest/mapper.ts";
import { CatalogueSync, defaultOptions } from "../src/ingest/sync.ts";
import { TmdbClient } from "../src/ingest/tmdb.ts";
import { CatalogueWriter } from "../src/ingest/writer.ts";
import { movie, page, resetDb, sqlForTests, today, watch } from "./fixtures.ts";

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) => new Response(typeof body === "string" ? body : JSON.stringify(body), { status, headers });

/** A TMDB that answers from a list of [url fragment, response] pairs; an unexpected request fails the test. */
function fakeTmdb(routes: [string, () => Response][]) {
  const requests: { url: string; auth: string | null }[] = [];
  const fetchImpl = (async (url: string, init: RequestInit) => {
    requests.push({ url, auth: new Headers(init.headers).get("authorization") });
    const route = routes.find(([fragment]) => url.includes(fragment));
    if (!route) throw new Error(`unexpected request: ${url}`);
    return route[1]();
  }) as unknown as typeof fetch;
  return { fetchImpl, requests, client: new TmdbClient({ readToken: "secret-token", baseUrl: "https://tmdb.test/3", requestsPerSecond: 0 }, fetchImpl) };
}

describe("tmdb client", () => {
  it("sends the bearer token and fetches a film with everything appended", async () => {
    const f = fakeTmdb([["/movie/1001", () => json(movie(1001, "Rainy Sunday", "en", "2025-03-01", 96, "35:Comedy,10749:Romance", 55.5, 1200, 7.4, null, watch("CA", "flatrate", 8, "Netflix")))]]);
    const m = (await f.client.movie(1001))!;
    expect(m.title).toBe("Rainy Sunday");
    expect(m.credits!.cast).toHaveLength(2);
    expect(m["watch/providers"]!.results!.CA.flatrate![0].provider_name).toBe("Netflix");
    expect(f.requests[0].auth).toBe("Bearer secret-token");
    expect(decodeURIComponent(f.requests[0].url)).toContain("append_to_response=credits,keywords,release_dates,watch/providers,images");
  });

  it("retries on rate limit and server errors", async () => {
    const answers = [() => json("", 429, { "retry-after": "0" }), () => json("", 500), () => json(page(1, 7))];
    const f = fakeTmdb([["/movie/upcoming", () => answers.shift()!()]]);
    expect((await f.client.upcoming("CA", 1)).results.map((s) => s.id)).toEqual([7]);
    expect(f.requests).toHaveLength(3);
  });

  it("a missing film is null, not an error", async () => {
    expect(await fakeTmdb([["/movie/404", () => json("", 404)]]).client.movie(404)).toBeNull();
  });
});

describe("mapper", () => {
  it("keeps top cast, directors, the english logo, certifications and configured regions only", () => {
    const b = mapMovie(movie(1001, "Rainy Sunday", "en", "2025-03-01", 96, "35:Comedy,10749:Romance", 55.5, 1200, 7.4, today(10), watch("CA", "flatrate", 8, "Netflix")), ["CA", "US"]);
    expect(b.movie.genres).toEqual(["Comedy", "Romance"]);
    expect(b.movie.keywords).toEqual(["rain", "sunday"]);
    expect(b.movie.logoPath).toBe("/logo-en1001.png"); // the English logo, not the higher-voted French one
    expect(b.movie.certifications).toEqual({ CA: "PG", US: "PG-13" });
    expect(b.credits.map((c) => c.role)).toEqual(["director", "cast", "cast"]); // the editor is not a credit
    expect(b.releases.map((r) => r.region)).not.toContain("FR");
    expect(b.releases.some((r) => r.region === "CA" && r.type === 3)).toBe(true);
    expect(b.offers).toHaveLength(1);
    expect(b.offers[0].kind).toBe("flatrate");
  });

  it("drops dates that are not real days", () => {
    const m = movie(1, "X", "en", "2026-02-30", 90, "35:Comedy", 1, 1, 1);
    expect(mapMovie(m, ["CA"]).movie.releaseDate).toBeNull();
  });
});

const sql = sqlForTests();
afterAll(() => sql.end());
beforeEach(() => resetDb(sql));

describe("catalogue sync", () => {
  const syncWith = (f: ReturnType<typeof fakeTmdb>) => new CatalogueSync(f.client, new CatalogueWriter(sql), ["CA", "IN", "US", "GB"]);
  const options = () => ({ ...defaultOptions(), limit: 10, minYear: new Date().getFullYear(), perSlice: 5 });

  it("stores films, people, offers and releases, and skips fresh ones", async () => {
    const f = fakeTmdb([
      ["with_original_language=en", () => json(page(1, 1001))],
      ["with_original_language=hi", () => json(page(1, 1002))],
      ["/movie/1001", () => json(movie(1001, "Rainy Sunday", "en", "2025-03-01", 96, "35:Comedy,10749:Romance", 55.5, 1200, 7.4, today(10), watch("CA", "flatrate", 8, "Netflix")))],
      ["/movie/1002", () => json(movie(1002, "Sunheri Raat", "hi", "2024-06-01", 140, "18:Drama", 30, 800, 7.9, null, watch("IN", "free", 232, "ZEE5")))],
    ]);
    expect(await syncWith(f).syncCatalogue(options())).toBe(2);
    expect((await sql`select count(*)::int as n from movie`)[0].n).toBe(2);
    expect((await sql`select original_language from movie where id = 1002`)[0].original_language).toBe("hi");
    expect((await sql`select logo_path from movie where id = 1001`)[0].logo_path).toBe("/logo-en1001.png");
    expect((await sql`select certifications ->> 'CA' as c from movie where id = 1001`)[0].c).toBe("PG");
    expect((await sql`select count(*)::int as n from movie_person where movie_id = 1001`)[0].n).toBe(3);
    expect((await sql`select p.name from movie_provider mp join provider p on p.id = mp.provider_id where mp.movie_id = 1001 and mp.region = 'CA'`)[0].name).toBe("Netflix");
    expect((await sql`select count(*)::int as n from movie_release where movie_id = 1001 and region = 'CA' and type = 3`)[0].n).toBe(1);

    // A second run finds both films fresh and must not fetch their details again.
    const before = f.requests.filter((r) => r.url.includes("/movie/100")).length;
    expect(await syncWith(f).syncCatalogue(options())).toBe(0);
    expect(f.requests.filter((r) => r.url.includes("/movie/100")).length).toBe(before);
  });

  it("a failing film is skipped without stopping the run", async () => {
    const f = fakeTmdb([
      ["with_original_language=en", () => json(page(1, 1001, 1003))],
      ["with_original_language=hi", () => json(page(1))],
      ["/movie/1001", () => json('{"id": 1001, "title": ')], // truncated JSON
      ["/movie/1003", () => json(movie(1003, "Okay", "en", "2025-01-01", 90, "35:Comedy", 1, 500, 6.0))],
    ]);
    expect(await syncWith(f).syncCatalogue(options())).toBe(1);
    expect((await sql`select id from movie`).map((r) => r.id)).toEqual([1003]);
  });

  it("new releases include a hit in any language, found by discover or by trending", async () => {
    const f = fakeTmdb([
      ["/movie/now_playing", () => json(page(1))],
      ["/movie/upcoming", () => json(page(1))],
      ["/discover/movie", () => json(page(1, 1005))],
      ["/trending/movie/week", () => json(page(1, 1006))],
      ["/movie/1005", () => json(movie(1005, "Hope", "ko", "2026-09-09", 157, "878:Science Fiction", 90, 311, 6.8))],
      ["/movie/1006", () => json(movie(1006, "Trending Elsewhere", "ja", "2026-10-01", 100, "18:Drama", 80, 200, 7.0))],
    ]);
    expect(await syncWith(f).syncNew()).toBe(2);
    expect((await sql`select id from movie order by id`).map((r) => r.id)).toEqual([1005, 1006]);
    expect(f.requests.some((r) => r.url.includes("/discover/movie") && decodeURIComponent(r.url).includes("with_original_language"))).toBe(false);
  });

  it("stores each region's services in display order", async () => {
    const providers = { results: [{ provider_id: 9, provider_name: "Prime Video", logo_path: "/9.jpg", display_priority: 2 }, { provider_id: 8, provider_name: "Netflix", logo_path: "/8.jpg", display_priority: 1 }] };
    const f = fakeTmdb([["/watch/providers/movie", () => json(providers)]]);
    await syncWith(f).syncProviders();
    expect((await sql`select count(*)::int as n from provider`)[0].n).toBe(2);
    expect((await sql`select p.name from provider_region pr join provider p on p.id = pr.provider_id where pr.region = 'CA' order by pr.display_priority`).map((r) => r.name)).toEqual(["Netflix", "Prime Video"]);
  });
});
