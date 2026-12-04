import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { movie, put, resetDb, sqlForTests, testApp } from "./fixtures.ts";

const sql = sqlForTests();
const t = testApp(sql);
const { call, get } = t;
const OWNER = "11111111-1111-4111-8111-111111111111";
const FOLLOWER = "44444444-4444-4444-8444-444444444444";
const PEOPLE = { owner: OWNER, follower: FOLLOWER };

const patch = (as: string, body: unknown) => call("PATCH", "/api/me", { as, body });
const mark = (body: unknown, film = 1001) => call("PUT", `/api/me/titles/movie/${film}`, { as: OWNER, body });
const row = async (film = 1001) => (await sql`select status, status_expires_at as until, watched from user_title where user_id = ${OWNER} and tmdb_id = ${film}`)[0];
const entries = async () => (await sql`select count(*)::int as n from watch_entry where user_id = ${OWNER}`)[0].n;
/** What the follower sees: the strip and the owner's profile card, which must always agree. */
const seen = async () => [
  (await get("/api/me/friends/now", FOLLOWER)).json.map((w: any) => w.film.title),
  (await get("/api/users/owner", FOLLOWER)).json.watching?.film.title ?? null,
];
const live = [["Rainy Sunday"], "Rainy Sunday"];
const gone = [[], null];

afterAll(() => sql.end());
beforeEach(async () => {
  await resetDb(sql);
  await put(t.services, movie(1001, "Rainy Sunday", "en", "2024-01-01", 100, "35:Comedy", 10, 800, 7.5));
  for (const [handle, id] of Object.entries(PEOPLE)) expect((await patch(id, { handle })).status).toBe(200);
  await call("POST", "/api/users/owner/follow", { as: FOLLOWER });
  await call("POST", "/api/me/follow-requests/follower/accept", { as: OWNER });
  await patch(OWNER, { showWatchingNow: true });
});

describe("watching now", () => {
  it("shows to followers only while every switch allows it", async () => {
    expect((await mark({ status: "watching" })).json.status).toBe("watching");
    expect(await seen()).toEqual(live);
    for (const [off, on] of [[{ showWatchingNow: false }, { showWatchingNow: true }], [{ shareActivity: false }, { shareActivity: true }]]) {
      await patch(OWNER, off);
      expect(await seen()).toEqual(gone);
      await patch(OWNER, on);
    }
    await mark({ private: true });
    expect(await seen()).toEqual(gone);
    await mark({ private: false });
    expect(await seen()).toEqual(live);
    await call("POST", "/api/users/follower/block", { as: OWNER });
    expect((await get("/api/me/friends/now", FOLLOWER)).json).toEqual([]);
    expect((await get("/api/users/owner", FOLLOWER)).status).toBe(404);
  });

  it("an expired status leaves the strip but stays in the person's own library", async () => {
    await mark({ status: "watching" });
    const until = (await row()).until.getTime();
    expect(Math.abs(until - Date.now() - 280 * 60_000)).toBeLessThan(60_000); // 100 minutes and three hours
    await sql`update user_title set status_expires_at = now() - interval '1 minute' where user_id = ${OWNER}`;
    expect(await seen()).toEqual(gone);
    expect((await get("/api/me/library", OWNER)).json.items).toMatchObject([{ status: "watching" }]);
  });

  it("is not extended by sending the same state again, only by starting again", async () => {
    const start = Date.now() - 4 * 3_600_000;
    await mark({ status: "watching", statusAt: start });
    const until = (await row()).until.getTime();
    await mark({ status: "watching", statusAt: start, saved: true });
    await mark({ saved: false });
    expect((await row()).until.getTime()).toBe(until);
    await mark({ status: "watching", statusAt: Date.now() });
    expect((await row()).until.getTime()).toBeGreaterThan(until + 3 * 3_600_000);
    const fast = Date.now() + 10 * 60_000; // a browser clock running ahead
    await mark({ status: "watching", statusAt: fast });
    const capped = (await row()).until.getTime();
    await new Promise((r) => setTimeout(r, 20));
    await mark({ status: "watching", statusAt: fast, saved: true });
    expect((await row()).until.getTime()).toBe(capped);
  });

  it("ends when the film is marked watched, and a row that only says watching or paused is kept", async () => {
    await mark({ status: "watching" });
    await mark({ status: "paused" });
    expect(await row()).toMatchObject({ status: "paused", until: null });
    await mark({ watched: true });
    expect(await row()).toMatchObject({ status: null, watched: true });
    expect((await mark({ status: "finished" })).status).toBe(400);
    expect((await mark({ status: "watching", statusAt: "now" })).status).toBe(400);
  });

  it("finishing a rewatch adds a viewing, stopping one does not, and unmarking clears them all", async () => {
    const day = 86_400_000;
    const first = Date.now() - 30 * day;
    await mark({ watched: true, watchedAt: first });
    await mark({ status: "watching", watched: true, watchedAt: first });
    await mark({ status: null, watched: true, watchedAt: first });
    expect(await entries()).toBe(1);
    const again = Date.now() - day;
    await mark({ status: "watching", statusAt: again, watched: true, watchedAt: first });
    await mark({ status: null, watched: true, watchedAt: again });
    expect(await entries()).toBe(2);
    expect((await get("/api/me/library", OWNER)).json.items).toMatchObject([{ viewings: 2, watchedAt: again, status: null }]);
    await mark({ watched: false });
    expect(await entries()).toBe(0);
  });

  it("does not come in with an import", async () => {
    await call("POST", "/api/me/import", { as: OWNER, body: { library: { "1001": { saved: true, status: "watching" } } } });
    expect(await row()).toMatchObject({ status: null });
  });
});
