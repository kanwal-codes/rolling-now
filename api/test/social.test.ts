import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { movie, put, resetDb, sqlForTests, testApp } from "./fixtures.ts";

const sql = sqlForTests();
const t = testApp(sql);
const { call, get } = t;
const OWNER = "11111111-1111-4111-8111-111111111111";
const STRANGER = "22222222-2222-4222-8222-222222222222";
const PENDING = "33333333-3333-4333-8333-333333333333";
const FOLLOWER = "44444444-4444-4444-8444-444444444444";
const BLOCKED = "55555555-5555-4555-8555-555555555555";
const PEOPLE = { owner: OWNER, stranger: STRANGER, pending: PENDING, follower: FOLLOWER, blocked: BLOCKED };

const patch = (as: string, body: unknown) => call("PATCH", "/api/me", { as, body });
const post = (as: string, path: string, body?: unknown) => call("POST", path, { as, body });

afterAll(() => sql.end());
beforeEach(async () => {
  await resetDb(sql);
  await put(t.services, movie(1001, "Rainy Sunday", "en", "2024-01-01", 100, "35:Comedy", 10, 800, 7.5));
  for (const [handle, id] of Object.entries(PEOPLE)) expect((await patch(id, { handle })).status).toBe(200);
});

/** The owner with one accepted follower, one waiting and one blocked. */
async function circle() {
  expect((await post(FOLLOWER, "/api/users/owner/follow")).json).toEqual({ relation: "requested" });
  expect((await post(OWNER, "/api/me/follow-requests/follower/accept")).status).toBe(204);
  await post(PENDING, "/api/users/owner/follow");
  await post(BLOCKED, "/api/users/owner/follow");
  expect((await post(OWNER, "/api/users/blocked/block")).status).toBe(204);
}

describe("the one viewing rule", () => {
  // who may see behind the owner's name, with approval needed and with it turned off; and whether their activity shows, with sharing on and off
  const table = [
    { who: "owner", approval: true, no: false },
    { who: "stranger", approval: false, no: true },
    { who: "pending", approval: false, no: true },
    { who: "follower", approval: true, no: true },
  ] as const;

  it("covers owner, stranger, pending, follower and blocked against both switches", async () => {
    for (const approvalNeeded of [true, false]) {
      for (const sharing of [true, false]) {
        await resetDb(sql);
        for (const [handle, id] of Object.entries(PEOPLE)) await patch(id, { handle });
        await circle();
        await patch(OWNER, { requiresApproval: approvalNeeded, shareActivity: sharing });
        for (const row of table) {
          const viewer = PEOPLE[row.who];
          const [r] = await sql`select can_view(${viewer}, ${OWNER}) as view, can_view(${viewer}, ${OWNER}) and (${viewer}::uuid = ${OWNER}::uuid or (select share_activity from app_user where id = ${OWNER})) as activity`;
          const view = approvalNeeded ? row.approval : true;
          expect({ approvalNeeded, sharing, who: row.who, ...r }).toEqual({ approvalNeeded, sharing, who: row.who, view, activity: row.who === "owner" || (view && sharing) });
        }
        const [b] = await sql`select can_view(${BLOCKED}, ${OWNER}) as theirs, can_view(${OWNER}, ${BLOCKED}) as mine`;
        expect(b).toEqual({ theirs: false, mine: false });
        expect((await get("/api/users/owner", BLOCKED)).status).toBe(404);
      }
    }
  });
});

describe("handles and profiles", () => {
  it("a handle is checked, unique whatever its case, and never reserved", async () => {
    for (const bad of ["ab", "a".repeat(21), "no spaces", "dash-ed", "search", "Me", ""]) expect((await patch(STRANGER, { handle: bad })).status).toBe(400);
    expect((await patch(STRANGER, { handle: "OWNER" })).status).toBe(409);
    expect((await get("/api/me/handle?handle=Owner", STRANGER)).json.available).toBe(false);
    expect((await get("/api/me/handle?handle=owner", OWNER)).json.available).toBe(true); // your own
    expect((await patch(STRANGER, { handle: "@New_Name" })).json.handle).toBe("New_Name");
    expect((await patch(STRANGER, { bio: "x".repeat(161) })).status).toBe(400);
    expect((await patch(STRANGER, { requiresApproval: "no" })).status).toBe(400);
  });

  it("a new account starts private: approval on, sharing on, watching now off", async () => {
    expect((await get("/api/me", OWNER)).json).toMatchObject({ requiresApproval: true, shareActivity: true, showWatchingNow: false });
  });

  it("other people need a sign-in, never see an email, and a stranger sees only the name card", async () => {
    expect((await get("/api/users/owner")).status).toBe(401);
    expect((await get("/api/users/search?q=own")).status).toBe(401);
    expect((await call("POST", "/api/reports", { body: {} })).status).toBe(401);
    await patch(OWNER, { displayName: "Olive Owner", bio: "Films on Fridays." });
    await sql`update app_user set email = 'secret@example.com' where id = ${OWNER}`;
    const seen = (await get("/api/users/OWNER", STRANGER)).json;
    expect(seen).toEqual({ handle: "owner", name: "Olive Owner", bio: "Films on Fridays.", relation: "none", visible: false });
    const found = (await get("/api/users/search?q=oliv", STRANGER)).json;
    expect(found).toEqual([{ handle: "owner", name: "Olive Owner", relation: "none" }]);
    expect(JSON.stringify([seen, found])).not.toContain("secret@");
    expect((await get("/api/users/nobody_here", STRANGER)).status).toBe(404);
  });
});

describe("following", () => {
  it("asks, accepts, declines, cancels and removes", async () => {
    await circle();
    expect((await get("/api/me/follow-requests", OWNER)).json.map((p: { handle: string }) => p.handle)).toEqual(["pending"]);
    expect((await get("/api/users/owner", FOLLOWER)).json).toMatchObject({ relation: "following", visible: true, followers: 1, following: 0 });
    expect((await post(OWNER, "/api/me/follow-requests/pending/decline")).status).toBe(204);
    expect((await post(OWNER, "/api/me/follow-requests/pending/accept")).status).toBe(404);
    await post(STRANGER, "/api/users/owner/follow");
    expect((await call("DELETE", "/api/users/owner/follow", { as: STRANGER })).status).toBe(204);
    expect((await get("/api/me/follow-requests", OWNER)).json).toEqual([]);
    expect((await call("DELETE", "/api/me/followers/follower", { as: OWNER })).status).toBe(204);
    expect((await get("/api/me/followers", OWNER)).json).toEqual([]);
  });

  it("turning approval off accepts those waiting; turning it back on keeps them", async () => {
    await post(PENDING, "/api/users/owner/follow");
    await patch(OWNER, { requiresApproval: false });
    expect((await post(STRANGER, "/api/users/owner/follow")).json).toEqual({ relation: "following" });
    await patch(OWNER, { requiresApproval: true });
    expect((await get("/api/me/followers", OWNER)).json.map((p: { handle: string }) => p.handle).sort()).toEqual(["pending", "stranger"]);
  });

  it("needs a handle of your own, and you cannot follow yourself", async () => {
    const nameless = "66666666-6666-4666-8666-666666666666";
    expect((await post(nameless, "/api/users/owner/follow")).status).toBe(409);
    expect((await post(OWNER, "/api/users/owner/follow")).status).toBe(400);
  });
});

describe("block and report", () => {
  it("a block ends following both ways, refuses new requests and hides each from the other", async () => {
    await post(FOLLOWER, "/api/users/owner/follow");
    await post(OWNER, "/api/me/follow-requests/follower/accept");
    await post(OWNER, "/api/users/follower/follow");
    await post(OWNER, "/api/users/follower/block");
    expect(await sql`select 1 from user_follow`).toHaveLength(0);
    expect((await post(FOLLOWER, "/api/users/owner/follow")).status).toBe(404);
    expect((await post(FOLLOWER, "/api/users/owner/block")).status).toBe(404); // cannot tell it from a handle nobody has
    expect((await get("/api/users/follower", OWNER)).status).toBe(404);
    expect((await get("/api/users/search?q=own", FOLLOWER)).json).toEqual([]);
    expect((await get("/api/me/blocks", OWNER)).json).toEqual([{ handle: "follower", name: null }]);
    expect((await call("DELETE", "/api/users/follower/block", { as: OWNER })).status).toBe(204);
    expect((await get("/api/users/owner", FOLLOWER)).status).toBe(200);
  });

  it("a report is kept, even after blocking, and the export and account deletion cover everything social", async () => {
    await circle();
    expect((await post(OWNER, "/api/reports", { handle: "blocked", reason: "nonsense" })).status).toBe(400);
    expect((await post(OWNER, "/api/reports", { handle: "blocked", reason: "spam" })).status).toBe(204);
    expect((await post(BLOCKED, "/api/reports", { handle: "owner", reason: "spam" })).status).toBe(404);
    const mine = (await get("/api/me/export", OWNER)).json.social;
    expect(mine.followers.map((p: { handle: string }) => p.handle)).toEqual(["follower"]);
    expect(mine.blocked).toEqual([{ handle: "blocked", name: null }]);
    expect(mine.reports).toMatchObject([{ handle: "blocked", reason: "spam" }]);
    expect((await call("DELETE", "/api/me", { as: OWNER })).status).toBe(204);
    expect(await sql`select 1 from user_follow`).toHaveLength(0);
    expect(await sql`select 1 from user_block`).toHaveLength(0);
    expect(await sql`select reporter_id from report`).toEqual([{ reporter_id: null }]); // a report outlives the person who made it, without their name
    await call("DELETE", "/api/me", { as: BLOCKED });
    expect(await sql`select 1 from report`).toHaveLength(0); // and goes with the account it was about
  });
});
