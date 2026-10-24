import type { Services } from "./services.ts";

/**
 * The nightly refresh: streaming services, new and upcoming releases, then tags and embeddings for the films that arrived without them.
 * Each step is skipped once the time budget is spent, so a slow night finishes the rest the next night. Returns what it did, for the log.
 */
export async function refresh(s: Services, budgetMs: number): Promise<Record<string, unknown>> {
  const out: Record<string, unknown> = {};
  if (!s.tmdb.enabled) return { skipped: "TMDB_READ_TOKEN is not set" };
  const start = Date.now();
  const step = async (name: string, run: () => Promise<unknown>) => {
    if (Date.now() - start > budgetMs) return void (out[name] = "skipped, out of time");
    try {
      out[name] = (await run()) ?? "done";
    } catch (e) {
      out[name] = `failed: ${(e as Error).message}`;
    }
  };
  await step("providers", () => s.sync.syncProviders());
  await step("newReleases", () => s.sync.syncNew());
  await step("tags", () => s.enrich.tagMovies(s.enrich.tagger("anthropic"), 40, 8, false));
  await step("embeddings", () => s.enrich.embedMovies(100));
  out.seconds = Math.round((Date.now() - start) / 1000);
  return out;
}
