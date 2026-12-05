import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { Catalog } from "../src/catalog/catalog.ts";
import { TmdbClient } from "../src/ingest/tmdb.ts";
import type { EmbeddingClient } from "../src/enrich/embeddings.ts";
import type { TagResult } from "../src/enrich/tagger.ts";
import { movie, put, resetDb, sqlForTests, testApp, today, vec, watch, noOffers } from "./fixtures.ts";

const sql = sqlForTests();
const embeddings = { enabled: true, embed: async (): Promise<number[][]> => [vec(0.1, 1)] };
const t = testApp(sql, { embeddings: embeddings as unknown as EmbeddingClient });
const { get } = t;
const ALL = ["CA", "IN", "US", "GB"];
const ids = (json: { id: string }[]) => json.map((f) => f.id);

afterAll(() => sql.end());
beforeEach(async () => {
  await resetDb(sql);
  await put(t.services, movie(1001, "Rainy Sunday", "en", "2025-03-01", 96, "35:Comedy,10749:Romance", 55.5, 1200, 7.4, today(10), watch("CA", "flatrate", 8, "Netflix")), ALL);
  await put(t.services, movie(1002, "Sunheri Raat", "hi", "2024-06-01", 140, "18:Drama", 30, 800, 7.9, null, watch("IN", "free", 232, "ZEE5")), ALL);
  await put(t.services, movie(1003, "Midnight Crawl", "en", today(-20), 101, "53:Thriller,27:Horror", 80, 900, 6.8, today(-20), watch("CA", "ads", 73, "Tubi")), ALL);
  await put(t.services, movie(1004, "Old Classic", "en", "1962-05-05", 88, "18:Drama", 5, 1500, 8.0, null, noOffers()), ALL);
});

describe("nightly refresh", () => {
  const cron = testApp(sql, { cronSecret: "s3cret" });
  it("answers only to the cron secret", async () => {
    expect((await cron.get("/api/jobs/refresh")).status).toBe(401);
    expect((await cron.get("/api/jobs/refresh", "wrong")).status).toBe(401);
    expect((await get("/api/jobs/refresh", "s3cret")).status).toBe(401); // no secret configured: the route is off
    const ok = await cron.get("/api/jobs/refresh", "s3cret");
    expect(ok.status).toBe(200);
    expect(ok.json).toEqual({ oldChats: 0, skipped: "TMDB_READ_TOKEN is not set" }); // the test app has no TMDB token
  });
});

describe("catalogue api", () => {
  it("home has picks, trending by popularity and mood rows", async () => {
    const { status, json } = await get("/api/home");
    expect(status).toBe(200);
    expect(json.source).toBe("tmdb");
    expect(ids(json.picks)).toEqual(["1003", "1001", "1002", "1004"]);
    expect(json.trending[0].id).toBe("1003");
    expect(json.trending[0].poster).toBe("https://image.tmdb.org/t/p/w500/poster1003.jpg");
    expect("date" in json.trending[0]).toBe(false);
    expect(ids(json.moods.cozy)).toContain("1001");
    expect(ids(json.moods.eerie)).toEqual(["1003"]);
  });

  it("the numbered list holds only films that are out and have at least 100 votes, most popular first", async () => {
    await put(t.services, movie(1010, "Not Out Yet", "en", today(30), 100, "18:Drama", 999, 500, 7), ALL);
    await put(t.services, movie(1011, "Barely Seen", "en", "2025-01-01", 100, "18:Drama", 998, 99, 7), ALL);
    expect(ids((await get("/api/home")).json.top)).toEqual(["1003", "1001", "1002", "1004"]);
  });

  it("new and coming films go by date on the New page and by popularity when asked", async () => {
    await put(t.services, movie(1020, "Quiet Soon", "en", today(5), 100, "18:Drama", 1, 0, 0, today(5), watch("CA", "flatrate", 8, "Netflix")), ALL);
    await put(t.services, movie(1021, "Loud Later", "en", today(40), 100, "18:Drama", 500, 0, 0, today(40)), ALL);
    await put(t.services, movie(1022, "Fresh Quiet", "en", today(-5), 100, "18:Drama", 2, 10, 6, null, watch("CA", "flatrate", 8, "Netflix")), ALL);
    await put(t.services, movie(1023, "Older Hit", "en", today(-60), 100, "18:Drama", 400, 900, 7, null, watch("CA", "flatrate", 8, "Netflix")), ALL);
    const byDate = (await get("/api/new?region=CA&providers=8")).json;
    expect(ids(byDate.upcoming)).toEqual(["1020", "1001", "1021"]); // 1001, from the setup, opens in ten days
    expect(ids(byDate.landed).indexOf("1022")).toBeLessThan(ids(byDate.landed).indexOf("1023"));
    const popular = (await get("/api/new?region=CA&providers=8&order=popular")).json;
    expect(ids(popular.upcoming)).toEqual(["1021", "1001", "1020"]);
    expect(ids(popular.landed).indexOf("1023")).toBeLessThan(ids(popular.landed).indexOf("1022"));
  });

  it("film detail carries credits, availability, moods and similar", async () => {
    const { status, json: d } = await get("/api/movies/1001");
    expect(status).toBe(200);
    expect([d.title, d.year, d.runtime]).toEqual(["Rainy Sunday", 2025, 96]);
    expect(d.logo).toBe("https://image.tmdb.org/t/p/w500/logo-en1001.png");
    expect(d.directors[0]).toEqual({ id: "10010", name: "Director 1001" });
    expect(d.cast[0]).toMatchObject({ name: "Actor One 1001", photo: "https://image.tmdb.org/t/p/w185/a1001.jpg" });
    expect(d.cast[1].photo).toBeNull();
    expect([d.certification, d.language, d.countries[0], d.score]).toEqual(["PG", "English", "United States of America", 7.4]);
    expect(d.moods.sort()).toEqual(["cozy", "lively", "romantic"]);
    expect(d.availability.CA.flatrate[0].name).toBe("Netflix");
    expect(d.availability.CA.rent).toEqual([]);
    expect(ids(d.similar)).not.toContain("1001");
    expect((await get("/api/movies/9")).status).toBe(404);
    expect((await get("/api/movies/abc")).status).toBe(400);
  });

  it("search by title, typo, person, mood, runtime, decade and sort", async () => {
    const q = async (qs: string) => (await get(`/api/movies/search?${qs}`)).json;
    expect(ids(await q("q=rainy"))).toEqual(["1001"]);
    expect(ids(await q("q=rainey%20sundy"))).toEqual(["1001"]);
    expect(ids(await q("q=director%201002"))).toEqual(["1002"]);
    expect(await q("q=100%25")).toEqual([]); // % is a literal, not a wildcard
    expect(ids(await q("mood=eerie"))).toEqual(["1003"]);
    expect(ids(await q("runtimeMax=100"))).not.toContain("1002");
    expect(ids(await q("decade=1960"))).toEqual(["1004"]);
    expect((await q("sort=newest"))[0].id).toBe("1003");
    expect((await q("sort=rating"))[0].id).toBe("1004");
    expect((await q(""))[0].id).toBe("1003"); // most popular first
  });

  it("search by language, with the number that matched in all beside the page", async () => {
    const search = async (qs: string) => {
      const res = await t.app.request(`/api/movies/search?${qs}`);
      return { films: (await res.json()) as unknown[], total: Number(res.headers.get("x-total-count")) };
    };
    const all = await search("");
    expect(all.total).toBe(all.films.length);
    const hindi = await search("language=hi");
    expect(hindi.films.length).toBeGreaterThan(0);
    expect(hindi.films.length).toBeLessThan(all.films.length);
    expect(hindi.total).toBe(hindi.films.length);
    expect((await search("language=xx")).films).toEqual([]);
  });

  it("search on my services uses the region", async () => {
    const q = async (qs: string) => (await get(`/api/movies/search?${qs}`)).json;
    expect(ids(await q("providers=232&region=IN"))).toEqual(["1002"]);
    expect(await q("providers=232&region=CA")).toEqual([]);
    expect(ids(await q("providers=8%7C73&region=CA")).sort()).toEqual(["1001", "1003"]);
    expect((await get("/api/movies/search?providers=abc")).status).toBe(400);
  });

  it("new splits now playing, upcoming and landed on my services", async () => {
    const { json: n } = await get("/api/new?region=CA");
    expect(ids(n.nowPlaying)).toEqual(["1003"]);
    expect(n.nowPlaying[0].date).toBe(today(-20));
    expect(ids(n.upcoming)).toEqual(["1001"]);
    expect(n.upcoming[0].date).toBe(today(10));
    expect(n.landed).toEqual([]);
    expect(ids((await get("/api/new?region=CA&providers=73")).json.landed)).toEqual(["1003"]);
  });

  it("under a film come rows for its genres, its mix of genres and one that is unlike it, each film once", async () => {
    for (let i = 1; i <= 20; i++) await put(t.services, movie(2000 + i, `Rom Com ${i}`, "en", "2020-01-01", 100, "35:Comedy,10749:Romance", 100 - i, 800 + i, 7.0));
    for (let i = 1; i <= 6; i++) await put(t.services, movie(3000 + i, `Great Drama ${i}`, "en", "2010-01-01", 120, "18:Drama", 50 - i, 5000, 8.4));
    const d = (await get("/api/movies/2001")).json;
    const rows = d.more as { id: string; title: string; films: { id: string }[] }[];
    expect(rows.map((r) => r.id)).toEqual(expect.arrayContaining(["like", "mix", "different"]));
    expect(rows.find((r) => r.id === "mix")!.title).toBe("More comedy and romance");
    const all = rows.flatMap((r) => r.films.map((f) => f.id));
    expect(new Set(all).size).toBe(all.length); // no film in two rows
    expect(all).not.toContain("2001"); // and never the film itself
    const different = rows.find((r) => r.id === "different")!.films.map((f) => f.id);
    expect(different.every((id) => id.startsWith("3"))).toBe(true); // shares no genre with it
    for (const r of rows) expect(r.films.length).toBeGreaterThanOrEqual(4);
  });

  it("a person shows their films with their role", async () => {
    const d = (await get("/api/people/10010")).json;
    expect([d.name, d.known, d.films.length, d.films[0].id, d.films[0].job]).toEqual(["Director 1001", "Directing", 1, "1001", "Director"]);
    const a = (await get("/api/people/10011")).json;
    expect([a.known, a.films[0].job]).toEqual(["Acting", "Lead"]);
    expect((await get("/api/people/5")).status).toBe(404);
  });

  it("a director filed under writing by TMDB is still shown as directing", async () => {
    await sql`update person set known_for = 'Writing' where id = 10010`;
    expect((await get("/api/people/10010")).json.known).toBe("Directing");
  });

  it("similar prefers the same language, then shared genres", async () => {
    await put(t.services, movie(1005, "English Comedy", "en", "2023-01-01", 90, "35:Comedy", 1, 500, 6.5));
    await put(t.services, movie(1006, "Hindi Comedy", "hi", "2023-01-01", 90, "35:Comedy,10749:Romance", 99, 500, 6.5));
    const d = (await get("/api/movies/1001")).json;
    expect([d.similar[0].id, d.similar[1].id]).toEqual(["1005", "1006"]);
  });

  it("a biography is fetched on first view and kept", async () => {
    let calls = 0;
    const fetchImpl = (async () => {
      calls++;
      return new Response(JSON.stringify({ id: 10010, name: "Director 1001", biography: "Born in a rainy town.", birthday: "1970-02-03", place_of_birth: "Leeds", profile_path: "/d.jpg", known_for_department: "Directing" }));
    }) as unknown as typeof fetch;
    const catalog = new Catalog(sql, new TmdbClient({ readToken: "t", baseUrl: "https://tmdb.test/3", requestsPerSecond: 0 }, fetchImpl));
    const first = (await catalog.person(10010))!;
    const second = (await catalog.person(10010))!;
    expect([first.bio, first.born, first.place, first.photo]).toEqual(["Born in a rainy town.", "1970-02-03", "Leeds", "https://image.tmdb.org/t/p/w500/d.jpg"]);
    expect(second.bio).toBe(first.bio);
    expect(calls).toBe(1);
  });

  it("a trailer is looked up once, preferring an official YouTube trailer, and remembered", async () => {
    let calls = 0;
    const fetchImpl = (async () => {
      calls++;
      return new Response(JSON.stringify({ results: [
        { key: "teaser1", site: "YouTube", type: "Teaser", official: true, published_at: "2024-01-01" },
        { key: "described1", site: "YouTube", type: "Trailer", name: "Audio Described Official Trailer", official: true, published_at: "2024-04-01" },
        { key: "reissue1", site: "YouTube", type: "Trailer", name: "25th Anniversary Official Trailer", official: true, published_at: "2024-05-01" },
        { key: "vimeo1", site: "Vimeo", type: "Trailer", official: true },
        { key: "fan1", site: "YouTube", type: "Trailer", official: false, published_at: "2024-03-01" },
        { key: "official1", site: "YouTube", type: "Trailer", name: "Official Trailer", official: true, published_at: "2024-02-01" },
      ] }));
    }) as unknown as typeof fetch;
    const catalog = new Catalog(sql, new TmdbClient({ readToken: "t", baseUrl: "https://tmdb.test/3", requestsPerSecond: 0 }, fetchImpl));
    expect((await catalog.detail(1001))!.trailer).toBe("official1");
    expect((await catalog.detail(1001))!.trailer).toBe("official1");
    expect(calls).toBe(1);
    expect((await get("/api/movies/1002")).json.trailer).toBeNull(); // the test app has no TMDB token
  });

  it("a film shows a streaming service once, not again under its ad tier or a reseller channel", async () => {
    await sql`insert into provider (id, name) values (8, 'Netflix'), (1796, 'Netflix Standard with Ads'), (9, 'Prime Video'), (119, 'Prime Video Amazon Channel') on conflict do nothing`;
    await sql`insert into movie_provider (movie_id, region, provider_id, kind) values (1001, 'CA', 8, 'flatrate'), (1001, 'CA', 1796, 'ads'), (1001, 'CA', 119, 'flatrate'), (1001, 'CA', 9, 'rent') on conflict do nothing`;
    const ca = (await get("/api/movies/1001")).json.availability.CA;
    expect(ca.flatrate.map((p: { name: string }) => p.name).sort()).toEqual(["Netflix", "Prime Video Amazon Channel"]); // "Prime Video" itself is only for rent here, so its channel stays
    expect(ca.ads).toEqual([]);
    expect(ca.rent.map((p: { name: string }) => p.name)).toEqual(["Prime Video"]);
  });

  it("a film knows which regions it is in cinemas in", async () => {
    // In the fixtures 1003 opened in theatres twenty days ago, and 1004 is from 1962.
    expect((await get("/api/movies/1003")).json.inTheatres).toEqual(expect.arrayContaining(["CA"]));
    expect((await get("/api/movies/1004")).json.inTheatres).toEqual([]); // an old film is not in cinemas
  });

  it("providers are listed in display order", async () => {
    await t.services.writer.upsertRegionProviders("CA", [
      { provider_id: 9, provider_name: "Prime Video", logo_path: "/9.jpg", display_priority: 2 },
      { provider_id: 8, provider_name: "Netflix", logo_path: "/8.jpg", display_priority: 1 },
    ]);
    const { json } = await get("/api/providers?region=CA");
    expect(json.map((p: any) => p.name)).toEqual(["Netflix", "Prime Video"]);
    expect(json[0].logo).toBe("https://image.tmdb.org/t/p/w92/8.jpg");
    expect((await get("/api/providers?region=IN")).json).toEqual([]);
  });

  it("the preference options list the genres and countries", async () => {
    const { json } = await get("/api/preferences/options");
    expect(json.genres).toContain("Comedy");
    expect(json.genres).not.toContain("TV Movie");
    expect(Array.isArray(json.countries)).toBe(true);
  });

  it("people can be found by the start of their name", async () => {
    expect((await get("/api/people/search?q=Director%2010")).json.map((p: any) => p.name)).toContain("Director 1001");
    expect((await get("/api/people/search?q=x")).json).toEqual([]);
  });
});

const tags = (summary: string, energy: number, ...moods: string[]): TagResult => ({ moods, energy, emotionalIntensity: 2, pacing: "moderate", romanceLevel: 1, humor: [], suspense: 1, ending: "unknown", contexts: ["friends"], summary, confidence: 0.7 });

describe("tags and vibe", () => {
  it("moods come from tags when a film has them and from genres when it does not", async () => {
    // Tagged as relaxing even though its genres say Thriller and Horror: the tags win.
    await t.services.enrichStore.saveTags(1003, tags("Oddly gentle for a horror.", 1, "relaxing", "heartwarming"), "test");
    const d = (await get("/api/movies/1003")).json;
    expect(d.moods).toEqual(["cozy"]);
    expect(d.vibe).toMatchObject({ summary: "Oddly gentle for a horror.", moods: ["relaxing", "heartwarming"], energy: 1, confidence: 0.7 });
    const untagged = (await get("/api/movies/1004")).json;
    expect(untagged.moods).toEqual(["thoughtful"]);
    expect(untagged.vibe).toBeNull();
    expect(ids((await get("/api/movies/search?mood=cozy")).json)).toContain("1003");
    expect(ids((await get("/api/movies/search?mood=eerie")).json)).not.toContain("1003");
    expect(ids((await get("/api/home")).json.moods.cozy)).toContain("1003");
  });

  it("similar films come from embedding neighbours when the film is embedded", async () => {
    const e = t.services.enrichStore;
    await e.saveEmbedding(1001, vec(1, 0), "a");
    await e.saveEmbedding(1002, vec(0.9, 0.1), "b");
    await e.saveEmbedding(1003, vec(0, 1), "c");
    expect(ids((await get("/api/movies/1001")).json.similar)).toEqual(["1002", "1003"]);
    // 1004 has no embedding, so it falls back to genre overlap instead of failing.
    expect(ids((await get("/api/movies/1004")).json.similar)).toContain("1002");
  });

  it("vibe search returns the nearest films to the embedded query", async () => {
    const e = t.services.enrichStore;
    await e.saveEmbedding(1001, vec(1, 0), "a");
    await e.saveEmbedding(1002, vec(0.9, 0.1), "b");
    await e.saveEmbedding(1003, vec(0, 1), "c");
    expect(ids((await get("/api/movies/vibe?q=a%20creepy%20night%20in")).json)).toEqual(["1003", "1002", "1001"]);
    expect((await get("/api/movies/vibe?q=x&limit=1")).json).toHaveLength(1);
  });

  it("vibe search validates input and reports when it is not configured", async () => {
    expect((await get("/api/movies/vibe?q=%20%20")).status).toBe(400);
    expect((await get(`/api/movies/vibe?q=${"x".repeat(301)}`)).status).toBe(400);
    const off = testApp(sql, { embeddings: { enabled: false } as unknown as EmbeddingClient });
    expect((await off.get("/api/movies/vibe?q=cozy")).status).toBe(503);
  });
});
