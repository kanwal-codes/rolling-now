import { readFile, writeFile } from "node:fs/promises";
import type { Sql } from "../db.ts";
import type { ChatService } from "./service.ts";

/**
 * Runs the golden questions through the real chat (real Claude, real catalogue) and checks every hard constraint against the catalogue.
 * "Good enough" for the soft parts (does this feel right?) is a human judgement, so the report keeps every answer for reading.
 */
export async function runEval(chat: ChatService, sql: Sql, golden: string, report: string): Promise<string> {
  const cases: { q: string; expect: Record<string, any> }[] = JSON.parse(await readFile(golden, "utf8"));
  const rows: Record<string, unknown>[] = [];
  let hardPass = 0;
  let empty = 0;
  let ms = 0;
  for (const c of cases) {
    const t0 = Date.now();
    const res = await chat.handle({ message: c.q });
    const took = Date.now() - t0;
    ms += took;
    const failures: string[] = [];
    const films: Record<string, unknown>[] = [];
    for (const r of res.results) {
      const f = r.film;
      const [row] = await sql`select original_language, runtime, extract(year from release_date)::int as year, genres, certifications ->> 'CA' as ca, certifications ->> 'US' as us from movie where id = ${Number(f.id)}`;
      check(c.expect, f.title, { lang: row.original_language, runtime: row.runtime ?? -1, year: row.year, genres: row.genres, cert: row.ca ?? row.us ?? "" }, failures);
      films.push({ title: f.title, year: f.year, runtime: f.runtime ?? 0, why: r.explanation, moods: r.moods });
    }
    if (!res.results.length) empty++;
    if (!failures.length) hardPass++;
    rows.push({ q: c.q, reply: res.reply, notes: res.notes, criteria: res.criteria, hardFailures: failures, ms: took, results: films });
  }
  await writeFile(report, JSON.stringify(rows, null, 2));
  return `EVAL queries=${cases.length} hardConstraintsOk=${hardPass} empty=${empty} avgMs=${Math.floor(ms / Math.max(1, cases.length))} report=${report}`;
}

function check(e: Record<string, any>, title: string, row: { lang: string; runtime: number; year: number; genres: string[]; cert: string }, failures: string[]) {
  if (e.languages && !e.languages.includes(row.lang)) failures.push(`${title}: language ${row.lang}`);
  if (e.runtimeMaxAtMost != null && (row.runtime < 0 || row.runtime > e.runtimeMaxAtMost)) failures.push(`${title}: runtime ${row.runtime}`);
  if (e.yearMinAtLeast != null && row.year < e.yearMinAtLeast) failures.push(`${title}: year ${row.year}`);
  if (e.yearMaxAtMost != null && row.year > e.yearMaxAtMost) failures.push(`${title}: year ${row.year}`);
  if (e.genres && !e.genres.some((g: string) => row.genres.includes(g))) failures.push(`${title}: genres [${row.genres.join(", ")}]`);
  if (e.certMax && !["G", "PG"].includes(row.cert)) failures.push(`${title}: rated ${row.cert}`);
  if (e.excludeTitle && title.toLowerCase() === String(e.excludeTitle).toLowerCase()) failures.push(`${title}: returned the film asked about`);
}
