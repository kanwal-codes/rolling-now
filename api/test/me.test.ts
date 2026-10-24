import { afterAll, beforeEach, describe, expect, it } from "vitest";
import type { TagResult } from "../src/enrich/tagger.ts";
import { movie, put, resetDb, sqlForTests, testApp } from "./fixtures.ts";

const sql = sqlForTests();
const t = testApp(sql);
const { call, get } = t;
const U1 = "11111111-1111-4111-8111-111111111111";
const U2 = "22222222-2222-4222-8222-222222222222";
const U = "33333333-3333-4333-8333-333333333333";

afterAll(() => sql.end());
beforeEach(async () => {
  await resetDb(sql);
  await put(t.services, movie(1001, "Rainy Sunday", "en", "2024-01-01", 100, "35:Comedy,10749:Romance", 10, 800, 7.5));
  await put(t.services, movie(1002, "Sunheri Raat", "en", "2024-01-01", 100, "18:Drama", 10, 800, 7.5));
  const tags: TagResult = { moods: ["relaxing", "heartwarming"], energy: 2, emotionalIntensity: 1, pacing: "moderate", romanceLevel: 1, humor: [], suspense: 0, ending: "unknown", contexts: [], summary: "Gentle.", confidence: 0.8 };
  await t.services.enrichStore.saveTags(1001, tags, "t");
});

const count = async (table: string) => (await sql.unsafe(`select count(*)::int as n from ${table}`))[0].n as number;

describe("accounts api", () => {
  it("everything under /api/me needs a sign-in, and public endpoints stay open", async () => {
    expect((await get("/api/me")).status).toBe(401);
    expect((await get("/api/me/library")).status).toBe(401);
    expect((await call("PUT", "/api/me/titles/movie/1001", { body: { saved: true } })).status).toBe(401);
    expect((await get("/api/movies/1001")).status).toBe(200);
    expect((await get("/actuator/health")).status).toBe(200);
  });

  it("a bad token is rejected, even on a public endpoint", async () => {
    expect((await get("/api/me", "bad-token")).status).toBe(401);
    expect((await get("/api/home", "bad-token")).status).toBe(401);
    expect((await get("/api/me", "not-a-uuid")).status).toBe(401); // a token whose subject is not one of our users
  });

  it("the first request creates the user and profile edits persist", async () => {
    const first = (await get("/api/me", U1)).json;
    expect(first).toMatchObject({ region: "CA", onboarded: false, displayName: null, services: [] });
    const patched = await call("PATCH", "/api/me", { as: U1, body: { displayName: "  Kanwal ", region: "IN", languages: ["hi", "en"], onboarded: true, services: [8, 9], settings: { reduceMotion: true } } });
    expect(patched.status).toBe(200);
    expect(patched.json).toMatchObject({ displayName: "Kanwal", region: "IN", languages: ["hi", "en"], services: [8, 9], settings: { reduceMotion: true } });
    expect(await count("app_user")).toBe(1);
    // changing country alone clears the services, which differ per country
    expect((await call("PATCH", "/api/me", { as: U1, body: { region: "US" } })).json.services).toEqual([]);
  });

  it("the session says who is signed in", async () => {
    const s = (await get("/api/me/session", U1)).json;
    expect(s).toEqual({ id: U1, email: null, name: null });
  });

  it("profile input is validated", async () => {
    for (const bad of [{ region: "ZZ" }, { languages: ["fr"] }, { displayName: "x".repeat(31) }, { onboarded: "yes" }, { role: "admin" }, { services: "8" }]) {
      expect((await call("PATCH", "/api/me", { as: U1, body: bad })).status).toBe(400);
    }
  });

  it("preferences are checked against what we know and stored", async () => {
    const r = await call("PATCH", "/api/me", { as: U1, body: { preferences: { likeGenres: ["Comedy", "Nope"], avoidGenres: ["Comedy", "Horror"], yearMin: 1850, runtimeMax: 120, certificationMax: "PG", likePeople: [{ id: 31, name: " Tom Hanks " }, { id: "x" }] } } });
    expect(r.json.preferences).toEqual({ avoidGenres: ["Comedy", "Horror"], likeGenres: [], yearMin: null, likeCountries: [], likePeople: [{ id: 31, name: "Tom Hanks" }], certificationMax: "PG", runtimeMax: 120, onlyMyServices: false });
  });

  it("saving, watching and rating a film shows up in the library and is recorded as events", async () => {
    expect((await call("PUT", "/api/me/titles/movie/1001", { as: U1, body: { saved: true } })).json.saved).toBe(true);
    const r = await call("PUT", "/api/me/titles/movie/1001?source=chat", { as: U1, body: { verdict: 3 } });
    expect(r.json).toMatchObject({ watched: true, rating: "love" });
    const lib = (await get("/api/me/library", U1)).json;
    expect(lib.items).toHaveLength(1);
    expect(lib.items[0]).toMatchObject({ film: { title: "Rainy Sunday" }, saved: true, verdict: 3, moods: ["cozy"], directors: ["Director 1001"] });
    expect((await sql`select type from interaction order by id`).map((r) => r.type)).toEqual(["save", "watched", "love", "verdict"]);
    expect((await sql`select source from interaction where type = 'verdict'`)[0].source).toBe("chat");

    // clearing everything removes the row entirely
    await call("PUT", "/api/me/titles/movie/1001", { as: U1, body: { saved: false, watched: false, rating: null } });
    expect((await get("/api/me/library", U1)).json.items).toEqual([]);
  });

  it("a film's watched date is kept from the first time it was marked, and cleared when it is unmarked", async () => {
    await call("PUT", "/api/me/titles/movie/1001", { as: U1, body: { saved: true } });
    expect((await get("/api/me/library", U1)).json.items[0].watchedAt).toBeNull();
    await call("PUT", "/api/me/titles/movie/1001", { as: U1, body: { watched: true } });
    const first = (await get("/api/me/library", U1)).json.items[0].watchedAt;
    expect(first).toBeGreaterThan(Date.now() - 60_000);
    await sql`update user_title set watched_at = now() - interval '3 days'`;
    await call("PUT", "/api/me/titles/movie/1001", { as: U1, body: { verdict: 2 } }); // a later change does not move the date
    expect((await get("/api/me/library", U1)).json.items[0].watchedAt).toBeLessThan(first - 2 * 86_400_000);
    await call("PUT", "/api/me/titles/movie/1001", { as: U1, body: { watched: false } });
    expect((await get("/api/me/library", U1)).json.items[0].watchedAt).toBeNull();
  });

  it("a list opens through its link only while sharing is on, and only its owner can turn it on", async () => {
    await call("POST", "/api/me/lists", { as: U, body: { name: "Rainy Sunday picks", filmId: 1001 } });
    await call("PATCH", "/api/me", { as: U, body: { displayName: "Priya Shah" } });
    const id = (await sql`select id from user_list`)[0].id;
    expect((await get("/api/lists/shared/nope-nope")).status).toBe(404);
    expect((await call("PUT", `/api/me/lists/${id}/share`, { as: U2 })).status).toBe(404);
    const { token } = (await call("PUT", `/api/me/lists/${id}/share`, { as: U })).json;
    expect(token).toMatch(/^[\w-]{12}$/);
    expect((await call("PUT", `/api/me/lists/${id}/share`, { as: U })).json.token).toBe(token); // turning it on again keeps the link
    const opened = await get(`/api/lists/shared/${token}`);
    expect(opened.json).toMatchObject({ name: "Rainy Sunday picks", by: "Priya", films: [{ id: "1001" }] });
    expect((await get("/api/me/library", U)).json.lists[0].shareToken).toBe(token);
    expect((await call("DELETE", `/api/me/lists/${id}/share`, { as: U })).status).toBe(204);
    expect((await get(`/api/lists/shared/${token}`)).status).toBe(404);
  });

  it("title updates reject bad input, unknown films and series for now", async () => {
    expect((await call("PUT", "/api/me/titles/movie/1001", { as: U1, body: { verdict: 9 } })).status).toBe(400);
    expect((await call("PUT", "/api/me/titles/movie/999", { as: U1, body: { saved: true } })).status).toBe(404);
    expect((await call("PUT", "/api/me/titles/tv/1001", { as: U1, body: { saved: true } })).status).toBe(400);
    expect((await call("PUT", "/api/me/titles/movie/1001", { as: U1, body: "[1]" })).status).toBe(400);
  });

  it("people cannot see or change each other's data", async () => {
    await call("PUT", "/api/me/titles/movie/1001", { as: U1, body: { saved: true } });
    await call("POST", "/api/me/lists", { as: U1, body: { name: "Mine" } });
    const listId = (await sql`select id from user_list`)[0].id;

    const other = (await get("/api/me/library", U2)).json;
    expect([other.items, other.lists]).toEqual([[], []]);
    expect((await call("DELETE", `/api/me/lists/${listId}`, { as: U2 })).status).toBe(404);
    expect((await call("PUT", `/api/me/lists/${listId}/items/1002`, { as: U2 })).status).toBe(404);
    expect((await call("PATCH", `/api/me/lists/${listId}`, { as: U2, body: { name: "Stolen" } })).status).toBe(404);
    expect((await sql`select name from user_list`)[0].name).toBe("Mine");
  });

  it("lists can be created, filled, renamed and deleted", async () => {
    const made = await call("POST", "/api/me/lists", { as: U, body: { name: "Rainy Sunday", filmId: 1001 } });
    expect(made.json).toMatchObject({ name: "Rainy Sunday", films: [{ id: "1001" }] });
    const id = (await sql`select id from user_list`)[0].id;
    expect((await call("PUT", `/api/me/lists/${id}/items/1002`, { as: U })).status).toBe(204);
    expect((await call("PUT", `/api/me/lists/${id}/items/1002`, { as: U })).status).toBe(204); // adding twice is harmless
    expect((await call("PATCH", `/api/me/lists/${id}`, { as: U, body: { name: "With Priya" } })).status).toBe(204);
    const lib = (await get("/api/me/library", U)).json;
    expect([lib.lists[0].name, lib.lists[0].films.length]).toEqual(["With Priya", 2]);
    expect((await call("DELETE", `/api/me/lists/${id}/items/1001`, { as: U })).status).toBe(204);
    expect((await call("POST", "/api/me/lists", { as: U, body: { name: "  " } })).status).toBe(400);
    expect((await call("POST", "/api/me/lists", { as: U, body: {} })).status).toBe(400);
    expect((await call("DELETE", `/api/me/lists/${id}`, { as: U })).status).toBe(204);
    expect((await get("/api/me/library", U)).json.lists).toEqual([]);
  });

  it("importing what the browser had merges without overwriting and is safe to repeat", async () => {
    await call("PUT", "/api/me/titles/movie/1002", { as: U, body: { verdict: 1 } }); // already on the server
    const body = {
      library: { "1001": { saved: true, remind: true }, "1002": { saved: true, verdict: 3 }, "his-girl-friday": { saved: true }, "555": { saved: true }, "1001x": { saved: true } },
      lists: [{ name: "Rainy Sunday", filmIds: ["1001", "1002", "nope"] }, { name: "", filmIds: [] }],
      settings: { displayName: "Kanwal", region: "IN", services: [8], onboarded: true },
    };
    const first = await call("POST", "/api/me/import", { as: U, body });
    expect(first.json).toEqual({ titles: 1, lists: 1, profileApplied: true });
    // the server's own verdict for 1002 survived; unknown and sample ids were skipped
    expect((await sql`select verdict from user_title where tmdb_id = 1002`)[0].verdict).toBe(1);
    expect(await count("user_title")).toBe(2);
    expect((await get("/api/me", U)).json).toMatchObject({ displayName: "Kanwal", services: [8] });

    expect((await call("POST", "/api/me/import", { as: U, body })).json).toEqual({ titles: 0, lists: 0, profileApplied: false });
    expect(await count("user_list")).toBe(1);
    expect(await count("user_list_item")).toBe(2);
  });

  it("the welcome tour answers come across even when sign-up already gave the account a name, and an answered account is never overwritten", async () => {
    // the name typed at sign-up is on the account before the first import
    await call("PATCH", "/api/me", { as: U, body: { displayName: "Kanwal" } });
    const tour = { settings: { region: "IN", services: [8], languages: ["hi"], onboarded: true } };
    expect((await call("POST", "/api/me/import", { as: U, body: tour })).json.profileApplied).toBe(true);
    expect((await get("/api/me", U)).json).toMatchObject({ displayName: "Kanwal", region: "IN", services: [8], onboarded: true });

    // now answered: another browser's answers do not replace them
    await call("POST", "/api/me/import", { as: U, body: { settings: { region: "US", services: [9], onboarded: true } } });
    expect((await get("/api/me", U)).json).toMatchObject({ region: "IN", services: [8] });
  });

  it("a visitor who never did the tour does not mark the account as onboarded", async () => {
    await call("POST", "/api/me/import", { as: U, body: { settings: { region: "IN", onboarded: false } } });
    expect((await get("/api/me", U)).json).toMatchObject({ onboarded: false, region: "CA" });
  });

  it("export, reset and delete account work", async () => {
    await call("PUT", "/api/me/titles/movie/1001", { as: U, body: { saved: true } });
    const exported = (await get("/api/me/export", U)).json;
    expect([exported.library.items.length, exported.events.length]).toEqual([1, 1]);

    expect((await call("POST", "/api/me/reset-taste", { as: U })).status).toBe(204);
    expect(await count("interaction")).toBe(0);
    expect(await count("user_title")).toBe(1); // the library stays

    expect((await call("DELETE", "/api/me", { as: U })).status).toBe(204);
    expect(await count("app_user")).toBe(0);
    expect(await count("user_title")).toBe(0);
  });
});
