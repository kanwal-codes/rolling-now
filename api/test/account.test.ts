import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { supabaseLoginRemover } from "../src/auth.ts";
import { movie, put, resetDb, sqlForTests, testApp } from "./fixtures.ts";

const sql = sqlForTests();
const U = "11111111-1111-4111-8111-111111111111";

// A stand-in for Supabase's admin address: it notes what it was asked and answers as the test says.
let asked: { line: string; apikey?: string; authorization?: string }[] = [];
let answer = { status: 200, body: {} as object };
const supabase = createServer((req, res) => {
  asked.push({ line: `${req.method} ${req.url}`, apikey: req.headers.apikey as string, authorization: req.headers.authorization });
  res.writeHead(answer.status, { "content-type": "application/json" }).end(JSON.stringify(answer.body));
});
let url = "";
const app = (key: string) => testApp(sql, { removeLogin: supabaseLoginRemover(url, key) });

beforeAll(async () => {
  await new Promise<void>((done) => supabase.listen(0, "127.0.0.1", done));
  url = `http://127.0.0.1:${(supabase.address() as AddressInfo).port}`;
});
afterAll(async () => {
  supabase.close();
  await sql.end();
});
beforeEach(async () => {
  asked = [];
  answer = { status: 200, body: {} };
  await resetDb(sql);
  const t = testApp(sql);
  await put(t.services, movie(1001, "Rainy Sunday", "en", "2024-01-01", 100, "35:Comedy", 10, 800, 7.5));
  await t.call("PUT", "/api/me/titles/movie/1001", { as: U, body: { saved: true } });
  await sql`insert into chat_log (user_id, message, criteria, result_ids) values (${U}, 'something quiet', '{}', '{}')`;
});

const left = async () => (await sql`select (select count(*)::int from app_user) as users, (select count(*)::int from user_title) as titles, (select count(*)::int from chat_log) as chats`)[0];
const everything = { users: 1, titles: 1, chats: 1 };
const nothing = { users: 0, titles: 0, chats: 0 };

describe("deleting an account", () => {
  it("removes the sign-in and the data, and an old token cannot bring either back", async () => {
    const t = app("sb_secret_test");
    expect((await t.get("/api/me/export", U)).json.chats).toMatchObject([{ message: "something quiet" }]);
    expect((await t.call("DELETE", "/api/me", { as: U })).status).toBe(204);
    expect(asked).toEqual([{ line: `DELETE /auth/v1/admin/users/${U}`, apikey: "sb_secret_test", authorization: undefined }]);
    expect(await left()).toEqual(nothing);
    expect((await t.get("/api/me/session", U)).status).toBe(401);
    expect((await t.call("POST", "/api/me/import", { as: U, body: {} })).status).toBe(401);
    expect(await left()).toEqual(nothing);
  });

  it("keeps everything when the sign-in cannot be removed", async () => {
    for (const refusal of [{ status: 500, body: {} }, { status: 401, body: {} }, { status: 404, body: { message: "no such page" } }]) {
      answer = refusal;
      expect((await app("sb_secret_test").call("DELETE", "/api/me", { as: U })).status).toBe(503);
      expect(await left()).toEqual(everything);
    }
    expect((await app("sb_secret_test").get("/api/me/session", U)).status).toBe(200);
  });

  it("finishes when the sign-in is already gone", async () => {
    answer = { status: 404, body: { error_code: "user_not_found" } };
    expect((await app("sb_secret_test").call("DELETE", "/api/me", { as: U })).status).toBe(204);
    expect(await left()).toEqual(nothing);
  });

  it("refuses when accounts are on but the secret key is missing", async () => {
    expect((await app(" ").call("DELETE", "/api/me", { as: U })).status).toBe(503);
    expect(asked).toEqual([]);
    expect(await left()).toEqual(everything);
  });

  it("sends an older service_role key as the bearer too", async () => {
    await app("header.payload.signature").call("DELETE", "/api/me", { as: U });
    expect(asked[0]).toMatchObject({ apikey: "header.payload.signature", authorization: "Bearer header.payload.signature" });
  });
});
