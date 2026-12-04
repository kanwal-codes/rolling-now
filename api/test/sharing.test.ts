import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { TasteStore } from "../src/personalize/store.ts";
import { movie, put, resetDb, sqlForTests, testApp } from "./fixtures.ts";

const sql = sqlForTests();
const t = testApp(sql);
const { call, get } = t;
const OWNER = "11111111-1111-4111-8111-111111111111";
const FOLLOWER = "44444444-4444-4444-8444-444444444444";
const OTHER = "66666666-6666-4666-8666-666666666666";
const STRANGER = "22222222-2222-4222-8222-222222222222";
const PEOPLE = { owner: OWNER, follower: FOLLOWER, other: OTHER, stranger: STRANGER };

const patch = (as: string, body: unknown) => call("PATCH", "/api/me", { as, body });
const mark = (as: string, film: number, body: unknown, source?: string) => call("PUT", `/api/me/titles/movie/${film}${source ? `?source=${source}` : ""}`, { as, body });
const feed = async () => (await get("/api/me/friends/activity", FOLLOWER)).json.map((a: any) => a.film.title);
const diary = async () => (await get("/api/me/diary", OWNER)).json;
const crowd = () => new TasteStore(sql).crowdFavourites(10);
const entries = (film: number) => sql`select finished_at from watch_entry where user_id = ${OWNER} and tmdb_id = ${film}`;

afterAll(() => sql.end());
beforeEach(async () => {
  await resetDb(sql);
  await put(t.services, movie(1001, "Rainy Sunday", "en", "2024-01-01", 100, "35:Comedy", 10, 800, 7.5));
  await put(t.services, movie(1002, "Quiet Secret", "en", "2024-01-01", 100, "18:Drama", 10, 800, 7.5));
  for (const [handle, id] of Object.entries(PEOPLE)) expect((await patch(id, { handle })).status).toBe(200);
  for (const who of [FOLLOWER, OTHER]) {
    await call("POST", "/api/users/owner/follow", { as: who });
    await call("POST", `/api/me/follow-requests/${who === FOLLOWER ? "follower" : "other"}/accept`, { as: OWNER });
  }
  // the follower follows a second person too, so a row that should stay can be told from one that should go
  await call("POST", "/api/users/other/follow", { as: FOLLOWER });
  await call("POST", "/api/me/follow-requests/follower/accept", { as: OTHER });
});

describe("a private title shows nowhere to others", () => {
  it("not in the feed, on the film, on the profile, in lists, through a share link or in crowd favourites", async () => {
    for (const film of [1001, 1002]) {
      await mark(OWNER, film, { rating: "love", watched: true });
      await mark(OTHER, film, { rating: "love", watched: true });
    }
    const list = (await call("POST", "/api/me/lists", { as: OWNER, body: { name: "Both", filmId: 1001, visibility: "followers" } })).json;
    await call("PUT", `/api/me/lists/${list.id}/items/1002`, { as: OWNER });
    const token = (await call("PUT", `/api/me/lists/${list.id}/share`, { as: OWNER })).json.token;

    const seen = async () => ({
      feed: (await get("/api/me/friends/activity", FOLLOWER)).json.filter((a: any) => a.handle === "owner").map((a: any) => a.film.title).sort(),
      onFilm: (await get("/api/me/friends/titles/movie/1002", FOLLOWER)).json.map((f: any) => f.handle).sort(),
      diary: (await get("/api/users/owner", FOLLOWER)).json.diary.map((d: any) => d.film.title).sort(),
      list: (await get("/api/users/owner", FOLLOWER)).json.lists[0].films.map((f: any) => f.title).sort(),
      link: (await get(`/api/lists/shared/${token}`)).json.films.map((f: any) => f.title).sort(),
      crowd: (await crowd()).sort(),
    });
    const both = ["Quiet Secret", "Rainy Sunday"];
    expect(await seen()).toEqual({ feed: both, onFilm: ["other", "owner"], diary: both, list: both, link: both, crowd: [1001, 1002] });

    expect((await mark(OWNER, 1002, { private: true })).json.private).toBe(true);
    const one = ["Rainy Sunday"];
    expect(await seen()).toEqual({ feed: one, onFilm: ["other"], diary: one, list: one, link: one, crowd: [1001] });

    // their own view keeps it, marked
    expect((await diary()).map((d: any) => [d.film.title, d.private]).sort()).toEqual([["Quiet Secret", true], ["Rainy Sunday", false]]);
    expect((await get("/api/me/library", OWNER)).json.lists[0].films).toHaveLength(2);
  });

  it("stays private when nothing else about the title is left", async () => {
    await mark(OWNER, 1002, { private: true });
    await mark(OWNER, 1002, { watched: true });
    await mark(OWNER, 1002, { watched: false });
    expect((await get("/api/me/library", OWNER)).json.items).toMatchObject([{ private: true, watched: false }]);
    await mark(OWNER, 1002, { private: false });
    expect((await get("/api/me/library", OWNER)).json.items).toEqual([]);
  });

  it("hides a single private viewing too", async () => {
    await mark(OWNER, 1001, { watched: true });
    await sql`update watch_entry set private = true where user_id = ${OWNER}`;
    expect(await feed()).toEqual([]);
    expect((await get("/api/users/owner", FOLLOWER)).json.diary).toBeUndefined();
  });
});

describe("the diary", () => {
  it("writes one entry when a film becomes watched, drops it when unmarked, and takes the old date back on undo", async () => {
    await mark(OWNER, 1001, { watched: true });
    await mark(OWNER, 1001, { watched: true, saved: true });
    expect(await entries(1001)).toHaveLength(1);
    await mark(OWNER, 1001, { watched: false });
    expect(await entries(1001)).toHaveLength(0);
    const then = Date.UTC(2025, 4, 1);
    await mark(OWNER, 1001, { watched: true, watchedAt: then });
    expect((await diary())[0].finishedAt).toBe(then);
    expect((await get("/api/me/library", OWNER)).json.items[0].watchedAt).toBe(then);
  });

  it("claims no date for imports or when the browser does not know it, and never one in the future", async () => {
    await call("POST", "/api/me/import", { as: OWNER, body: { library: { "1001": { watched: true } } } });
    await mark(OWNER, 1002, { watched: true, watchedAt: null });
    expect([...(await entries(1001)), ...(await entries(1002))].map((e) => e.finished_at)).toEqual([null, null]);
    expect(await feed()).toEqual([]);
    await mark(OWNER, 1002, { watched: false });
    await mark(OWNER, 1002, { watched: true, watchedAt: Date.now() + 86_400_000 });
    expect((await diary())[0].finishedAt).toBeLessThanOrEqual(Date.now());
    expect((await mark(OWNER, 1001, { watchedAt: "yesterday" })).status).toBe(400);
  });
});

describe("who sees a list", () => {
  it("follows its visibility, whatever the activity switch says", async () => {
    await patch(OWNER, { shareActivity: false });
    for (const visibility of ["private", "followers", "public"]) await call("POST", "/api/me/lists", { as: OWNER, body: { name: visibility, visibility } });
    const names = async (as: string) => ((await get("/api/users/owner", as)).json.lists ?? []).map((l: any) => l.name).sort();
    expect(await names(FOLLOWER)).toEqual(["followers", "public"]);
    expect(await names(STRANGER)).toEqual(["public"]);
    await call("POST", "/api/users/stranger/block", { as: OWNER });
    expect((await get("/api/users/owner", STRANGER)).status).toBe(404);
  });

  it("starts private and can be changed without renaming", async () => {
    const list = (await call("POST", "/api/me/lists", { as: OWNER, body: { name: "Mine" } })).json;
    expect(list.visibility).toBe("private");
    expect((await call("PATCH", `/api/me/lists/${list.id}`, { as: OWNER, body: { visibility: "public" } })).status).toBe(204);
    expect((await get("/api/me/library", OWNER)).json.lists[0]).toMatchObject({ name: "Mine", visibility: "public" });
    for (const body of [{ visibility: "everyone" }, {}, { owner: FOLLOWER }]) expect((await call("PATCH", `/api/me/lists/${list.id}`, { as: OWNER, body })).status).toBe(400);
    expect((await call("PATCH", `/api/me/lists/${list.id}`, { as: FOLLOWER, body: { visibility: "private" } })).status).toBe(404);
  });
});

describe("activity switch", () => {
  it("off means no feed, no diary, nothing on the film and no part in crowd favourites", async () => {
    await mark(OWNER, 1001, { rating: "love", watched: true });
    await mark(OTHER, 1001, { rating: "love", watched: true });
    await patch(OWNER, { shareActivity: false });
    expect((await get("/api/me/friends/activity", FOLLOWER)).json.map((a: any) => a.handle)).toEqual(["other"]);
    expect((await get("/api/me/friends/titles/movie/1001", FOLLOWER)).json.map((f: any) => f.handle)).toEqual(["other"]);
    expect((await get("/api/users/owner", FOLLOWER)).json.diary).toBeUndefined();
    expect(await crowd()).toEqual([]);
  });

  it("shows nothing to someone who does not follow, and needs sign-in", async () => {
    await mark(OWNER, 1001, { watched: true });
    expect((await get("/api/me/friends/activity", STRANGER)).json).toEqual([]);
    expect((await get("/api/me/friends/titles/movie/1001", STRANGER)).json).toEqual([]);
    expect((await get("/api/users/owner", STRANGER)).json.diary).toBeUndefined();
    expect((await get("/api/me/friends/activity")).status).toBe(401);
  });
});
