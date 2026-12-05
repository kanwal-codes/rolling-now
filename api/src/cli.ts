import { parseArgs } from "node:util";
import { runAskEval, runEval } from "./chat/eval.ts";
import { loadConfig } from "./config.ts";
import { connect, migrate } from "./db.ts";
import { defaultOptions } from "./ingest/sync.ts";
import { refresh } from "./refresh.ts";
import { buildServices } from "./services.ts";

/**
 * Runs a job from the command line, then exits:  npm run job -- sync-catalogue --limit=2000 --min-year=2015
 * Ingest jobs (need TMDB_READ_TOKEN): sync-catalogue, sync-new, sync-providers. refresh: the nightly run (providers, new releases, then tags and embeddings for what arrived).
 * Enrichment jobs (need LLM keys): pilot-tags, tag-movies, embed-movies. Quality checks: eval-ask (the guide the Ask page uses), eval-chat (the one-shot backup). migrate: just apply any new migrations (what a deploy runs).
 */
const { positionals, values } = parseArgs({ allowPositionals: true, strict: false });
const [job] = positionals;
const str = (name: string, fallback: string) => (typeof values[name] === "string" ? (values[name] as string) : fallback);
const num = (name: string, fallback: number) => (typeof values[name] === "string" ? Number(values[name]) : fallback);

const cfg = loadConfig();
const sql = connect(cfg.databaseUrl, { max: 8 });
let code = 0;
try {
  const applied = await migrate(sql);
  if (applied.length) console.log(`Applied migrations: ${applied.join(", ")}`);
  const s = buildServices(cfg, sql);
  if (job?.startsWith("sync-") && !s.tmdb.enabled) {
    console.error("TMDB_READ_TOKEN is not set. Export it or add it to your environment, then run the job again.");
    code = 2;
  } else {
    switch (job) {
      case "sync-catalogue": {
        const d = defaultOptions();
        await s.sync.syncCatalogue({
          limit: num("limit", d.limit),
          minYear: num("min-year", d.minYear),
          perSlice: num("per-slice", d.perSlice),
          minVotesEn: num("min-votes-en", d.minVotesEn),
          minVotesHi: num("min-votes-hi", d.minVotesHi),
          force: "force" in values,
        });
        break;
      }
      case "migrate": console.log(applied.length ? "Migrated." : "Already up to date."); break;
      case "refresh": console.log(JSON.stringify(await refresh(s, 20 * 60_000))); break;
      case "sync-new": await s.sync.syncNew(); break;
      case "sync-providers": await s.sync.syncProviders(); break;
      case "pilot-tags": {
        const file = str("out", "/tmp/pilot-tags.json");
        const taggers = str("providers", "anthropic,cerebras").split(",").map((p) => s.enrich.tagger(p));
        for (const [model, st] of Object.entries(await s.enrich.pilot(taggers, num("n", 100), num("concurrency", 6), file))) console.log(`PILOT ${model} ${JSON.stringify(st)}`);
        console.log(`PILOT wrote ${file}`);
        break;
      }
      case "tag-movies":
        console.log("TAGGED", JSON.stringify(await s.enrich.tagMovies(s.enrich.tagger(str("provider", "anthropic")), num("limit", Number.MAX_SAFE_INTEGER), num("concurrency", 8), "force" in values)));
        break;
      case "embed-movies": console.log("EMBEDDED", await s.enrich.embedMovies(num("limit", Number.MAX_SAFE_INTEGER))); break;
      case "eval-chat": console.log(await runEval(s.chat, sql, str("golden", "eval/golden.json"), str("out", "/tmp/eval-chat.json"))); break;
      case "eval-ask": console.log(await runAskEval(s.agent, sql, str("cases", "eval/golden.json,eval/ask.json,eval/scope.json").split(","), str("out", "/tmp/eval-ask.json"))); break;
      default:
        console.error(`Unknown job '${job ?? ""}'. Use sync-catalogue, refresh, sync-new, sync-providers, pilot-tags, tag-movies, embed-movies, eval-ask or eval-chat.`);
        code = 2;
    }
  }
} catch (e) {
  console.error(e);
  code = 1;
} finally {
  await sql.end({ timeout: 5 });
}
process.exit(code);
