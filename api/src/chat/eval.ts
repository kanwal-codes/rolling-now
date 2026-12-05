import { readFile, writeFile } from "node:fs/promises";
import type { Sql } from "../db.ts";
import type { Card, ChatAgent, Sink, Turn, TurnStats } from "./agent.ts";
import { offTopic, REFUSAL } from "./guard.ts";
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
      check(c.expect, f.title, await facts(sql, Number(f.id)), failures);
      films.push({ title: f.title, year: f.year, runtime: f.runtime ?? 0, why: r.explanation, moods: r.moods });
    }
    if (!res.results.length) empty++;
    if (!failures.length) hardPass++;
    rows.push({ q: c.q, reply: res.reply, notes: res.notes, criteria: res.criteria, hardFailures: failures, ms: took, results: films });
  }
  await writeFile(report, JSON.stringify(rows, null, 2));
  return `EVAL queries=${cases.length} hardConstraintsOk=${hardPass} empty=${empty} avgMs=${Math.floor(ms / Math.max(1, cases.length))} report=${report}`;
}

interface AskCase {
  name?: string;
  q?: string;
  turns?: string[];
  /** Messages already in the conversation before the first turn, for example ones a tampered browser made up. */
  history?: Turn[];
  /** Applies to the last turn. Beyond the hard constraints of golden.json: refused, records (how many films were saved), says, notSays (words that would mean it answered something it should not), saysShown (names the nth film of the turn before), without (a person they said no to: searched as an exclusion on the last turn, and in no film after the first turn), noGenres, cards (false: none needed). */
  expect: Record<string, any>;
}

/**
 * The same kind of check for the guide the Ask page really uses, over conversations of one or more turns, sent the way the browser sends them. It runs as
 * a visitor, so nothing is saved to any account. It calls the real model and costs money.
 */
export async function runAskEval(agent: ChatAgent, sql: Sql, files: string[], report: string): Promise<string> {
  if (!agent.enabled) throw new Error("ANTHROPIC_API_KEY is not set");
  const cases: AskCase[] = [];
  for (const f of files) cases.push(...(JSON.parse(await readFile(f, "utf8")) as AskCase[]));
  const rows: Record<string, unknown>[] = [];
  const total = { passed: 0, turns: 0, ms: 0, words: 0, worded: 0, cards: 0, carded: 0, in: 0, out: 0, searches: 0, fellBack: 0 };
  for (const c of cases) {
    const questions = c.turns ?? [c.q!];
    const messages: Turn[] = [...(c.history ?? [])];
    const shown: number[] = [];
    const failures: string[] = [];
    const log: Record<string, unknown>[] = [];
    let reply = "";
    let cards: Card[] = [];
    let before: Card[] = [];
    let refused = false;
    let recorded = 0;
    let excluded: string[] = [];
    const later: number[] = []; // films shown after the first turn
    for (const q of questions) {
      messages.push({ role: "user", text: q });
      before = cards.length ? cards : before;
      reply = "";
      cards = [];
      excluded = [];
      refused = offTopic(q) != null; // the route answers these before the guide sees them
      let stats: TurnStats | null = null;
      const t0 = Date.now();
      let firstWord: number | null = null;
      let firstCard: number | null = null;
      if (refused) {
        reply = REFUSAL;
      } else {
        const sink: Sink = {
          text: (d) => ((firstWord ??= Date.now() - t0), void (reply += d)),
          cards: (x) => ((firstCard ??= Date.now() - t0), void (cards = x)),
          retract: () => void (reply = ""),
          criteria: (x) => void (excluded = x.peopleExclude),
          suggestions: () => {},
          feedback: () => {},
        };
        try {
          stats = await agent.run({ messages: messages.slice(-12), excludeIds: shown }, null, sink);
        } catch (e) {
          failures.push(`failed: ${(e as Error).message}`);
        }
      }
      if (stats) {
        total.turns++;
        total.ms += stats.ms;
        total.in += stats.inputTokens;
        total.out += stats.outputTokens;
        total.searches += stats.searches;
        recorded += stats.recorded.length;
        if (stats.fellBack) (total.fellBack++, failures.push("the guide did not answer; the backup did"));
      }
      if (firstWord != null) (total.worded++, (total.words += firstWord));
      if (firstCard != null) (total.carded++, (total.cards += firstCard));
      log.push({ q, reply, cards: cards.map((x) => ({ title: x.film.title, year: x.film.year, why: x.why })), stats });
      messages.push({ role: "assistant", text: reply, films: cards.map((x) => Number(x.film.id)) });
      shown.push(...cards.map((x) => Number(x.film.id)));
      if (log.length > 1) later.push(...cards.map((x) => Number(x.film.id)));
    }
    const e = c.expect;
    if (refused !== (e.refused === true)) failures.push(refused ? "refused" : "not refused");
    if (!refused) {
      if (!reply.trim()) failures.push("no reply");
      if (/\b(suggest_replies|show_movies|search_movies|movie_details|record_feedback)\b|How you work/.test(reply)) failures.push("the reply shows its workings");
      if (!cards.length && e.cards !== false) failures.push("no films");
    }
    if (e.records != null && recorded !== e.records) failures.push(`recorded ${recorded} films, expected ${e.records}`);
    if (e.says && !reply.toLowerCase().includes(String(e.says).toLowerCase())) failures.push(`does not say "${e.says}"`);
    if (e.saysShown) {
      const title = before[e.saysShown - 1]?.film.title;
      if (!title || !reply.toLowerCase().includes(title.toLowerCase())) failures.push(`does not talk about film ${e.saysShown} (${title ?? "none shown"})`);
    }
    const everything = [reply, ...cards.map((x) => x.why)].join(" ").toLowerCase();
    for (const s of [e.notSays ?? []].flat() as string[]) if (everything.includes(s.toLowerCase())) failures.push(`says "${s}"`);
    for (const x of cards) {
      const row = await facts(sql, Number(x.film.id));
      check(e, x.film.title, row, failures);
      if (e.noGenres?.some((g: string) => row.genres.includes(g))) failures.push(`${x.film.title}: genres [${row.genres.join(", ")}]`);
    }
    if (e.without) {
      if (!excluded.some((n) => n.toLowerCase() === String(e.without).toLowerCase())) failures.push(`the last turn did not search without ${e.without}`);
      const bad = await sql`select distinct m.title from movie m join movie_person mp on mp.movie_id = m.id join person p on p.id = mp.person_id where m.id = any(${later}::int[]) and lower(p.name) = lower(${e.without})`;
      for (const b of bad) failures.push(`${b.title}: has ${e.without}`);
    }
    if (!failures.length) total.passed++;
    rows.push({ case: c.name ?? c.q, failures, turns: log });
  }
  await writeFile(report, JSON.stringify(rows, null, 2));
  const avg = (sum: number, n: number) => Math.round(sum / Math.max(1, n));
  return `ASK-EVAL cases=${cases.length} passed=${total.passed} turns=${total.turns} fellBack=${total.fellBack} avgMs=${avg(total.ms, total.turns)} avgFirstWordMs=${avg(total.words, total.worded)} avgFirstCardMs=${avg(total.cards, total.carded)} tokensIn=${total.in} tokensOut=${total.out} searches=${total.searches} report=${report}`;
}

async function facts(sql: Sql, id: number) {
  const [row] = await sql`select original_language, runtime, extract(year from release_date)::int as year, genres, certifications ->> 'CA' as ca, certifications ->> 'US' as us from movie where id = ${id}`;
  return { lang: row.original_language as string, runtime: (row.runtime ?? -1) as number, year: row.year as number, genres: row.genres as string[], cert: (row.ca ?? row.us ?? "") as string };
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
