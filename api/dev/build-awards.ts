import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import postgres from "postgres";
import { byWeight, category, parseOscarList, settle, type AwardEntry } from "../src/catalog/awards.ts";

/**
 * Rebuilds src/catalog/awards.json from Wikipedia (Oscar totals) and Wikidata (category names and other awards). Run it after a ceremony, check the diff,
 * and deploy the api. It takes about half an hour. It only reads the database, to learn which films are in the catalogue (every Oscar winner is included either way):
 *   DATABASE_URL=postgres://… npm run awards
 * Nothing is written unless every request succeeded and Wikipedia's table still reads as expected.
 */
const AGENT = "film-catalogue-awards-builder/1.0";
const OUT = fileURLToPath(new URL("../src/catalog/awards.json", import.meta.url));
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const chunks = <T>(items: T[], size: number): T[][] => Array.from({ length: Math.ceil(items.length / size) }, (_, i) => items.slice(i * size, (i + 1) * size));

async function json(url: string, init: RequestInit = {}): Promise<any> {
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(url, { ...init, headers: { "user-agent": AGENT, accept: "application/json, application/sparql-results+json", ...init.headers }, signal: AbortSignal.timeout(90_000) });
      if (!res.ok) throw new Error(`${res.status} from ${new URL(url).host}`);
      return await res.json();
    } catch (e) {
      if (attempt >= 6) throw e;
      await sleep(attempt * 5_000);
    }
  }
}
const wikipedia = (params: Record<string, string>) => json(`https://en.wikipedia.org/w/api.php?${new URLSearchParams({ format: "json", formatversion: "2", ...params })}`);
async function sparql(query: string): Promise<Record<string, string>[]> {
  const res = await json("https://query.wikidata.org/sparql", { method: "POST", body: new URLSearchParams({ query }), headers: { "content-type": "application/x-www-form-urlencoded" } });
  return res.results.bindings.map((b: Record<string, { value: string }>) => Object.fromEntries(Object.entries(b).map(([k, v]) => [k, v.value])));
}

if (!process.env.DATABASE_URL) throw new Error("Set DATABASE_URL to the catalogue to build awards for. It is only read.");
const sql = postgres(process.env.DATABASE_URL, { max: 1, onnotice: () => {} });
const catalogue = new Set((await sql`select id from movie`).map((r) => Number(r.id)));
await sql.end();

// 1. Oscar totals, and which TMDB film each Wikipedia article is about.
const page = await wikipedia({ action: "parse", page: "List of Academy Award–winning films", prop: "text", redirects: "1" });
const { rows, skipped } = parseOscarList(page.parse.text);
if (rows.length < 1100 || skipped > 20) throw new Error(`Wikipedia's table did not read as expected: ${rows.length} winners, ${skipped} rows skipped. Nothing was written.`);

const item = new Map<string, string>(); // article title -> Wikidata item
for (const part of chunks(rows.map((r) => r.article), 50)) {
  const { query } = await wikipedia({ action: "query", prop: "pageprops", ppprop: "wikibase_item", redirects: "1", titles: part.join("|") });
  const moved = new Map<string, string>([...(query.normalized ?? []), ...(query.redirects ?? [])].map((m: { from: string; to: string }) => [m.from, m.to]));
  const found = new Map<string, string>(query.pages.filter((p: any) => p.pageprops?.wikibase_item).map((p: any) => [p.title, p.pageprops.wikibase_item]));
  for (const title of part) {
    let t = title;
    for (let hop = 0; hop < 3 && moved.has(t); hop++) t = moved.get(t)!;
    if (found.has(t)) item.set(title, found.get(t)!);
  }
  await sleep(200);
}
const tmdbOf = new Map<string, number[]>(); // Wikidata item -> TMDB film ids
for (const part of chunks([...new Set(item.values())], 200)) {
  for (const r of await sparql(`SELECT ?film ?tmdb WHERE { VALUES ?film { ${part.map((q) => `wd:${q}`).join(" ")} } ?film wdt:P4947 ?tmdb. }`)) {
    const q = r.film.slice(r.film.lastIndexOf("/") + 1);
    tmdbOf.set(q, [...(tmdbOf.get(q) ?? []), Number(r.tmdb)]);
  }
}
const films: Record<string, AwardEntry> = {};
let unmatched = 0;
for (const r of rows) {
  const ids = tmdbOf.get(item.get(r.article) ?? "") ?? [];
  const id = ids.find((i) => catalogue.has(i)) ?? ids[0]; // kept even when the catalogue lacks it, as it may gain it later
  if (id === undefined) unmatched++;
  else films[id] = { o: [r.wins, r.nominations], y: r.year, ...(r.bestPicture && { best: true }) };
}

// 2. Category names, for every film in the catalogue and every Oscar winner. Some awards are recorded on the person, "for" the film (P1686).
const won = new Map<number, Map<string, Set<string>>>();
const nominated = new Map<number, Set<string>>();
const batches = chunks([...new Set([...catalogue, ...Object.keys(films).map(Number)])].sort((a, b) => a - b), 150);
for (const [i, part] of batches.entries()) {
  // Two queries in the order written: one query with a UNION, left to Wikidata's planner, takes five times as long.
  const found: Record<string, string>[] = [];
  for (const held of ["?film ?claim ?s.", "?s pq:P1686 ?film. ?who ?claim ?s."]) {
    found.push(
      ...(await sparql(`SELECT DISTINCT ?tmdb ?kind ?label WHERE {
        hint:Query hint:optimizer "None".
        VALUES ?tmdb { ${part.map((id) => `"${id}"`).join(" ")} } ?film wdt:P4947 ?tmdb.
        VALUES (?claim ?value ?kind) { (p:P166 ps:P166 "won") (p:P1411 ps:P1411 "nominated") }
        ${held}
        ?s ?value ?award. ?award rdfs:label ?label. FILTER(LANG(?label) = "en") }`)),
    );
  }
  for (const r of found) {
    const c = category(r.label);
    if (!c) continue;
    const id = Number(r.tmdb);
    if (r.kind === "won") {
      const bodies = won.get(id) ?? new Map<string, Set<string>>();
      bodies.set(c.body, (bodies.get(c.body) ?? new Set()).add(c.category));
      won.set(id, bodies);
    } else if (c.body === "Oscars") nominated.set(id, (nominated.get(id) ?? new Set()).add(c.category));
  }
  if (i % 10 === 9) console.log(`Wikidata: ${i + 1} of ${batches.length} batches`);
  await sleep(400);
}

let disagreed = 0;
for (const id of new Set([...Object.keys(films).map(Number), ...won.keys(), ...nominated.keys()])) {
  const e: AwardEntry = { ...films[id] };
  const bodies = won.get(id);
  if (bodies) e.w = Object.fromEntries([...bodies].sort(([a], [b]) => a.localeCompare(b)).map(([body, list]) => [body, [...list].sort(byWeight)]));
  const named = e.w?.["Oscars"];
  if (named && (!e.o || named.length > e.o[0])) disagreed++;
  const done = settle(e, [...(nominated.get(id) ?? [])]);
  if (done) films[id] = done;
  else delete films[id];
}

const sorted = Object.fromEntries(Object.entries(films).sort(([a], [b]) => Number(a) - Number(b)));
writeFileSync(OUT, `{"built":"${new Date().toISOString().slice(0, 10)}","films":{\n${Object.entries(sorted).map(([id, e]) => `"${id}":${JSON.stringify(e)}`).join(",\n")}\n}}\n`);
console.log(`Wikipedia: ${rows.length} Oscar-winning films, ${skipped} rows skipped, ${unmatched} with no TMDB id, ${disagreed} films where Wikidata's Oscar names disagreed and were dropped.`);
console.log(`Wrote ${Object.keys(sorted).length} films with awards to ${OUT}`);
