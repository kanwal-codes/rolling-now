import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import postgres from "postgres";

export type Sql = postgres.Sql;
export type Row = Record<string, any>;

/**
 * A pool. Dates come back as "YYYY-MM-DD" text rather than Date objects (the catalogue only ever needs the day), and bigint as a number.
 * A pooled Supabase address (transaction mode, port 6543) cannot keep prepared statements, so those are switched off for it.
 */
export function connect(url: string, options: postgres.Options<{}> = {}): Sql {
  return postgres(url, {
    max: 10,
    prepare: !/:6543\b/.test(url),
    onnotice: () => {},
    types: {
      date: { to: 1082, from: [1082], serialize: (x: unknown) => String(x), parse: (x: string) => x },
      bigint: { to: 20, from: [20], serialize: (x: unknown) => String(x), parse: (x: string) => Number(x) },
    },
    ...options,
  });
}

/**
 * With filters (vote floors, language, genres) an HNSW scan would stop early and return too few rows. Iterative scans keep going until the LIMIT is met.
 * Set per transaction, so it also works through a transaction pooler.
 */
export function nearest<T>(sql: Sql, run: (q: Sql) => Promise<T>): Promise<T> {
  return sql.begin(async (tx) => {
    await tx`set local hnsw.iterative_scan = strict_order`;
    return run(tx as unknown as Sql);
  }) as Promise<T>;
}

/** SQL with "?" placeholders, for the queries whose filters are decided at run time. Arrays are passed as one parameter, so cast them: "= any(?::int[])". */
export class Builder {
  private text = "";
  private params: unknown[] = [];

  add(text: string, ...values: unknown[]): this {
    let i = 0;
    this.text += text.replace(/\?/g, () => {
      this.params.push(values[i++]);
      return `$${this.params.length}`;
    });
    if (i !== values.length) throw new Error(`Builder: ${values.length} values for ${i} placeholders in: ${text}`);
    return this;
  }

  run<T = Row>(sql: Sql): Promise<T[]> {
    return sql.unsafe(this.text, this.params as any[]) as unknown as Promise<T[]>;
  }
}

/** "[0.1,0.2]", the text form pgvector reads and writes. */
export const vectorLiteral = (v: ArrayLike<number>): string => `[${Array.prototype.join.call(v, ",")}]`;
export const parseVector = (text: string): number[] => text.slice(1, -1).split(",").map(Number);

const MIGRATIONS = fileURLToPath(new URL("../migrations/", import.meta.url));

/**
 * Applies the numbered SQL files in migrations/ that this database has not seen. A database that Flyway (the Java api) already migrated is
 * understood: its flyway_schema_history says which versions are in, so nothing is applied twice.
 */
export async function migrate(sql: Sql): Promise<string[]> {
  await sql`create table if not exists schema_migrations (version int primary key, name text not null, applied_at timestamptz not null default now())`;
  // On Supabase every table in "public" is served by its automatic REST API unless row level security is on (see migration V7), so lock this one too.
  await sql`do $$ begin if exists (select 1 from pg_roles where rolname = 'anon') then alter table schema_migrations enable row level security; revoke all on schema_migrations from anon, authenticated; end if; end $$`;
  const done = new Set<number>((await sql`select version from schema_migrations`).map((r) => Number(r.version)));
  const flyway = await sql`select to_regclass('flyway_schema_history') as t`;
  if (flyway[0].t) {
    for (const r of await sql`select version from flyway_schema_history where success`) done.add(Number(r.version));
  }
  const applied: string[] = [];
  const files = readdirSync(MIGRATIONS).filter((f) => /^V\d+__.+\.sql$/.test(f)).sort((a, b) => version(a) - version(b));
  for (const file of files) {
    const v = version(file);
    if (done.has(v)) continue;
    await sql.begin(async (tx) => {
      await tx.unsafe(readFileSync(MIGRATIONS + file, "utf8"));
      await tx`insert into schema_migrations (version, name) values (${v}, ${file})`;
    });
    applied.push(file);
  }
  return applied;
}

const version = (file: string) => Number(file.slice(1, file.indexOf("__")));
