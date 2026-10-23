import { writeFile } from "node:fs/promises";
import { configured, type Config } from "../config.ts";
import type { EmbeddingClient } from "./embeddings.ts";
import type { EnrichmentStore } from "./store.ts";
import { AnthropicTagger, OpenAiCompatTagger, type TagInput, type Tagger } from "./tagger.ts";

const EMBED_BATCH = 100;

export interface Stats {
  done: number;
  failed: number;
  inputTokens: number;
  outputTokens: number;
  millis: number;
}

/** Runs the task for every item, at most `concurrency` at a time. */
async function each<T>(items: T[], concurrency: number, task: (item: T) => Promise<void>) {
  let next = 0;
  const worker = async () => {
    while (next < items.length) await task(items[next++]);
  };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(concurrency, items.length)) }, worker));
}

export class EnrichJobs {
  private readonly store: EnrichmentStore;
  private readonly cfg: Pick<Config, "anthropic" | "cerebras">;
  private readonly embeddings: EmbeddingClient;

  constructor(store: EnrichmentStore, cfg: Pick<Config, "anthropic" | "cerebras">, embeddings: EmbeddingClient) {
    this.store = store;
    this.cfg = cfg;
    this.embeddings = embeddings;
  }

  tagger(provider: string): Tagger {
    if (provider === "anthropic") {
      if (!configured(this.cfg.anthropic)) throw new Error("No API key for anthropic (set ANTHROPIC_API_KEY)");
      return new AnthropicTagger(this.cfg.anthropic);
    }
    if (provider === "cerebras") {
      if (!configured(this.cfg.cerebras)) throw new Error("No API key for cerebras (set CEREBRAS_API_KEY)");
      return new OpenAiCompatTagger(this.cfg.cerebras);
    }
    throw new Error(`Unknown provider '${provider}'. Use anthropic or cerebras.`);
  }

  /** Tags films and stores the result. Failures are counted and logged per film; they do not stop the run. */
  async tagMovies(tagger: Tagger, limit: number, concurrency: number, force: boolean): Promise<Stats> {
    const films = await this.store.pending(limit, force);
    console.log(`Tagging ${films.length} films with ${tagger.model} (concurrency ${concurrency})`);
    const stats: Stats = { done: 0, failed: 0, inputTokens: 0, outputTokens: 0, millis: 0 };
    const start = Date.now();
    await each(films, concurrency, async (film) => {
      try {
        const r = await tagger.tag(film);
        await this.store.saveTags(film.id, r.tags, tagger.model);
        stats.inputTokens += r.inputTokens;
        stats.outputTokens += r.outputTokens;
        if (++stats.done % 200 === 0) console.log(`${stats.done} / ${films.length} tagged (${stats.failed} failed)`);
      } catch (e) {
        stats.failed++;
        console.warn(`Film ${film.id} not tagged: ${(e as Error).message}`);
      }
    });
    stats.millis = Date.now() - start;
    return stats;
  }

  /** Runs every provider over the same stratified sample and writes the answers to a file. Nothing is stored in the database. */
  async pilot(taggers: Tagger[], n: number, concurrency: number, file: string): Promise<Record<string, Stats>> {
    const sample = await this.store.pilotSample(n);
    const rows = new Map(sample.map((f) => [f.id, { id: f.id, title: f.title, year: f.year, language: f.language, genres: f.genres, keywords: f.keywords, overview: f.overview, results: {} as Record<string, unknown> }]));
    const stats: Record<string, Stats> = {};
    for (const tagger of taggers) {
      const s: Stats = { done: 0, failed: 0, inputTokens: 0, outputTokens: 0, millis: 0 };
      const start = Date.now();
      await each(sample, concurrency, async (film: TagInput) => {
        const results = rows.get(film.id)!.results;
        try {
          const r = await tagger.tag(film);
          results[tagger.model] = { tags: r.tags, inputTokens: r.inputTokens, outputTokens: r.outputTokens };
          s.inputTokens += r.inputTokens;
          s.outputTokens += r.outputTokens;
          s.done++;
        } catch (e) {
          results[tagger.model] = { error: (e as Error).message };
          s.failed++;
        }
      });
      s.millis = Date.now() - start;
      stats[tagger.model] = s;
    }
    await writeFile(file, JSON.stringify([...rows.values()], null, 2));
    return stats;
  }

  /** Embeds films whose embedding is missing or stale. */
  async embedMovies(limit: number): Promise<number> {
    if (!this.embeddings.enabled) throw new Error("No OPENAI_API_KEY set");
    const rows = await this.store.needingEmbedding(limit);
    console.log(`Embedding ${rows.length} films`);
    let done = 0;
    for (let i = 0; i < rows.length; i += EMBED_BATCH) {
      const batch = rows.slice(i, i + EMBED_BATCH);
      const vectors = await this.embeddings.embed(batch.map((r) => r.text));
      for (let j = 0; j < batch.length; j++) await this.store.saveEmbedding(batch[j].id, vectors[j], batch[j].hash);
      done += batch.length;
      console.log(`${done} / ${rows.length} embedded`);
    }
    return done;
  }
}
