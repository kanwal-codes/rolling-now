import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { movie, put, resetDb, sqlForTests, testApp, vec } from "./fixtures.ts";

const sql = sqlForTests();
const t = testApp(sql);
const { call, get } = t;
const U = "44444444-4444-4444-8444-444444444444";

afterAll(() => sql.end());
/** 1001 to 1030: Hindi comedies. 2001 to 2030: English horror. Their embeddings point in different directions. */
beforeEach(async () => {
  await resetDb(sql);
  const add = async (id: number, title: string, lang: string, genre: string, emb: number[], moods: string[], votes: number) => {
    await put(t.services, movie(id, title, lang, "2019-05-05", 100, genre, 50 + (id % 30), votes, 7.0 + (id % 10) / 10));
    await t.services.enrichStore.saveEmbedding(id, vec(...emb), `h${id}`);
    await t.services.enrichStore.saveTags(id, { moods, energy: 2, emotionalIntensity: 2, pacing: "moderate", romanceLevel: 0, humor: [], suspense: 1, ending: "unknown", contexts: [], summary: "A feel.", confidence: 0.8 }, "t");
  };
  for (let i = 1; i <= 30; i++) {
    await add(1000 + i, `Hasi Ghar ${i}`, "hi", "35:Comedy", [1, 0.01 * i, 0], ["funny", "heartwarming"], 800 + i * 40);
    await add(2000 + i, `Night Terror ${i}`, "en", "27:Horror", [0, 1, 0.01 * i], ["eerie", "dark"], 900 + i * 40);
  }
});

const react = async (user: string, film: number, body: unknown) => expect((await call("PUT", `/api/me/titles/movie/${film}`, { as: user, body })).status).toBe(200);
const allIds = (feed: any): string[] => feed.sections.flatMap((s: any) => s.films.map((f: any) => f.id));

describe("feed", () => {
  it("a visitor gets editorial sections for their languages and no film twice", async () => {
    const feed = (await get("/api/feed?languages=en")).json;
    expect(feed.personalised).toBe(false);
    for (const s of feed.sections) expect(s.films.length).toBeGreaterThanOrEqual(4);
    expect(feed.sections[0].id).toBe("popular-en");
    const ids = allIds(feed);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.every((id) => id.startsWith("2"))).toBe(true); // English only: the Hindi comedies are not shown
  });

  it("personalised sections stay locked until five positive signals", async () => {
    for (let i = 1; i <= 4; i++) await react(U, 1000 + i, { rating: "love" });
    expect((await get("/api/me/feed", U)).json.personalised).toBe(false);
    await react(U, 1005, { rating: "love" });
    expect((await get("/api/me/feed", U)).json.personalised).toBe(true);
  });

  it("loving comedies puts similar films first and never shows what was already seen", async () => {
    for (let i = 1; i <= 6; i++) await react(U, 1000 + i, { rating: "love" });
    await react(U, 1007, { watched: true });
    await react(U, 2001, { rating: "pass" });

    const feed = (await get("/api/me/feed", U)).json;
    expect(feed.personalised).toBe(true);
    const first = feed.sections[0];
    expect(first.id).toBe("for-you");
    expect(first.reason.toLowerCase()).toContain("comedy");
    expect(first.films.filter((f: any) => f.id.startsWith("1")).length).toBeGreaterThanOrEqual(first.films.length - 1);
    const ids = allIds(feed);
    expect(ids).not.toContain("1007");
    expect(ids).not.toContain("2001");
    expect(new Set(ids).size).toBe(ids.length);
    expect(feed.sections.length).toBeLessThanOrEqual(12);
  });

  it("a section 'because you loved' a film is built from that film's neighbours", async () => {
    for (let i = 1; i <= 5; i++) await react(U, 1000 + i, { rating: "love" });
    const loved = (await get("/api/me/feed", U)).json.sections.filter((s: any) => s.id.startsWith("loved-")).map((s: any) => s.title);
    expect(loved.length).toBeGreaterThan(0);
    for (const title of loved) expect(title.startsWith("Because you loved Hasi Ghar")).toBe(true);
  });

  it("the taste summary shows what was learned and muting removes it everywhere", async () => {
    for (let i = 1; i <= 6; i++) await react(U, 1000 + i, { rating: "love" });
    const summary = (await get("/api/me/taste", U)).json;
    expect(summary).toMatchObject({ unlocked: true, positiveSignals: 6 });
    expect(summary.genres[0].name).toBe("Comedy");
    expect(summary.genres[0].affinity).toBeGreaterThan(0.6);
    expect(summary.languages[0].name).toBe("hi");

    expect((await call("PUT", "/api/me/taste/muted?key=genres:Comedy", { as: U })).status).toBe(204);
    const muted = (await get("/api/me/taste", U)).json;
    expect(muted.muted).toContain("genres:Comedy");
    expect(muted.genres.some((g: any) => g.name === "Comedy")).toBe(false);
    expect((await get("/api/me/feed", U)).json.sections[0].reason.toLowerCase()).not.toContain("comedy");

    expect((await call("DELETE", "/api/me/taste/muted?key=genres:Comedy", { as: U })).status).toBe(204);
    expect((await get("/api/me/taste", U)).json.genres[0].name).toBe("Comedy");
    expect((await call("PUT", "/api/me/taste/muted?key=nonsense", { as: U })).status).toBe(400);
  });

  it("every reaction updates the stored profile", async () => {
    await react(U, 1001, { rating: "love" });
    await react(U, 1002, { saved: true });
    const [row] = await sql`select n_events, profile::text as profile, taste_vector is not null as has_vector from user_taste`;
    expect(row.n_events).toBe(2);
    expect(row.profile).toContain("genres:Comedy");
    expect(row.has_vector).toBe(true);
  });

  it("a person who prefers English only sees English films", async () => {
    expect((await call("PATCH", "/api/me", { as: U, body: { languages: ["en"] } })).status).toBe(200);
    for (let i = 1; i <= 6; i++) await react(U, 2000 + i, { rating: "love" });
    const ids = allIds((await get("/api/me/feed", U)).json);
    expect(ids.length).toBeGreaterThan(0);
    expect(ids.every((id) => id.startsWith("2"))).toBe(true);
  });

  it("the personalised feed needs a sign-in but the editorial one does not", async () => {
    expect((await get("/api/me/feed")).status).toBe(401);
    const feed = await get("/api/feed");
    expect(feed.status).toBe(200);
    expect(feed.json.personalised).toBe(false);
    expect(feed.json.sections[0].reason).toContain("watching");
  });

  it("what a person says outright shapes the feed from the first minute", async () => {
    await call("PATCH", "/api/me", { as: U, body: { preferences: { likeGenres: ["Comedy"], avoidGenres: ["Horror"] } } });
    const feed = (await get("/api/me/feed", U)).json;
    expect(feed.personalised).toBe(true);
    expect(feed.sections[0].id).toBe("liked-Comedy");
    expect(allIds(feed).every((id) => id.startsWith("1"))).toBe(true); // the horror is avoided everywhere
  });

  it("rows are marked as Made for you (steady), explore (reshuffles) or editorial, and a seed makes the explore rows repeatable", async () => {
    for (let i = 1; i <= 6; i++) await react(U, 1000 + i, { rating: "love" });
    const a = (await get("/api/me/feed?seed=one", U)).json;
    const b = (await get("/api/me/feed?seed=one", U)).json;
    expect(b).toEqual(a);
    expect(a.sections[0]).toMatchObject({ id: "for-you", kind: "core" });
    expect(a.sections.some((x: any) => x.kind === "explore")).toBe(true);
    const core = (f: any) => f.sections.filter((x: any) => x.kind === "core").map((x: any) => [x.id, x.films.map((y: any) => y.id)]);
    expect(core((await get("/api/me/feed?seed=two", U)).json)).toEqual(core(a)); // Made for you stays put between visits
  });

  it("the 'haven't watched' row leaves out the watchlist as well as what was seen", async () => {
    for (let i = 1; i <= 6; i++) await react(U, 1000 + i, { rating: "love" });
    await react(U, 1020, { saved: true });
    await react(U, 1021, { watched: true });
    const feed = (await get("/api/me/feed?seed=x", U)).json;
    const unseen = feed.sections.find((x: any) => x.id === "unseen");
    expect(unseen.kind).toBe("explore");
    const ids = unseen.films.map((f: any) => f.id);
    expect(ids).not.toContain("1020");
    expect(ids).not.toContain("1021");
    expect(ids.some((id: string) => ["1001", "1002", "1003", "1004", "1005", "1006"].includes(id))).toBe(false); // already loved
  });

  it("what a person keeps turning away from is learned and left out of every row", async () => {
    for (let i = 1; i <= 6; i++) await react(U, 1000 + i, { rating: "love" });
    for (let i = 1; i <= 6; i++) await react(U, 2000 + i, { rating: "pass" });
    const ids = allIds((await get("/api/me/feed?seed=x", U)).json);
    expect(ids.length).toBeGreaterThan(0);
    expect(ids.some((id) => id.startsWith("2"))).toBe(false); // the horror is gone, not just the six they passed on
  });

  it("a visitor's browser preferences give the same rows without an account", async () => {
    const feed = (await call("POST", "/api/feed", { body: { languages: ["hi", "en"], preferences: { likeGenres: ["Horror"] }, seen: [2001, 2002] } })).json;
    expect(feed.personalised).toBe(true);
    expect(feed.sections[0].id).toBe("liked-Horror");
    expect(allIds(feed)).not.toContain("2001");
  });
});
