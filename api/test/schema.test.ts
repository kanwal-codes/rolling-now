import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { migrate } from "../src/db.ts";
import { resetDb, sqlForTests, testApp } from "./fixtures.ts";

const sql = sqlForTests();
afterAll(() => sql.end());
beforeEach(() => resetDb(sql));

/** The app boots against real Postgres (pgvector image), the migrations apply, and the extensions work. */
describe("schema", () => {
  it("the migrations create the schema, and running them again does nothing", async () => {
    const tables = (await sql`select table_name from information_schema.tables where table_schema = 'public'`).map((r) => r.table_name);
    expect(tables).toEqual(expect.arrayContaining(["movie", "person", "movie_person", "movie_tag", "movie_embedding", "provider", "movie_provider", "movie_release", "provider_region", "app_user", "interaction", "user_taste", "chat_log"]));
    expect(await migrate(sql)).toEqual([]);
  });

  it("trigram search finds a misspelled title", async () => {
    await sql`insert into movie (id, title, original_language) values (1, 'The Cabinet of Dr. Caligari', 'en')`;
    const hits = await sql`select id from movie where title % ${"cabinet of dr caligary"}`;
    expect(hits.map((r) => r.id)).toEqual([1]);
  });

  it("vector nearest neighbour returns the closest movie", async () => {
    await sql`insert into movie (id, title, original_language) values (10, 'A', 'en'), (11, 'B', 'en')`;
    await sql`insert into movie_embedding (movie_id, embedding, input_hash) values
      (10, (select array_agg(case when i = 1 then 1.0 else 0.0 end)::vector from generate_series(1, 1536) i), 'a'),
      (11, (select array_agg(case when i = 2 then 1.0 else 0.0 end)::vector from generate_series(1, 1536) i), 'b')`;
    const [r] = await sql`select movie_id from movie_embedding order by embedding <=> (select array_agg(case when i = 2 then 1.0 else 0.0 end)::vector from generate_series(1, 1536) i) limit 1`;
    expect(r.movie_id).toBe(11);
  });

  it("health is up and checks the database", async () => {
    const { call } = testApp(sql);
    expect(await call("GET", "/actuator/health")).toEqual({ status: 200, json: { status: "UP" } });
  });

  it("a database that Flyway already migrated is understood", async () => {
    await sql`create table if not exists flyway_schema_history (version text, success boolean)`;
    await sql`delete from schema_migrations where version = 9`;
    await sql`insert into flyway_schema_history values ('9', true)`;
    expect(await migrate(sql)).toEqual([]); // V9 is in Flyway's history, so it is not applied a second time
    await sql`drop table flyway_schema_history`;
    await sql`insert into schema_migrations (version, name) values (9, 'V9__preferences.sql') on conflict do nothing`;
  });
});
