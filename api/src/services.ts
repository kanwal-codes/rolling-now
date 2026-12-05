import { supabaseLoginRemover, type RemoveLogin } from "./auth.ts";
import type { Awards } from "./catalog/awards.ts";
import { Catalog } from "./catalog/catalog.ts";
import type Anthropic from "@anthropic-ai/sdk";
import { ChatAgent } from "./chat/agent.ts";
import { Explainer } from "./chat/explainer.ts";
import { IntentParser } from "./chat/intent.ts";
import { ChatLimits } from "./chat/limits.ts";
import { LlmJson } from "./chat/llm-json.ts";
import { PersonContexts } from "./chat/person.ts";
import { Retrieval } from "./chat/retrieval.ts";
import { ChatService } from "./chat/service.ts";
import type { Config } from "./config.ts";
import type { Sql } from "./db.ts";
import { EmbeddingClient } from "./enrich/embeddings.ts";
import { EnrichJobs } from "./enrich/jobs.ts";
import { EnrichmentStore } from "./enrich/store.ts";
import { CatalogueSync } from "./ingest/sync.ts";
import { TmdbClient } from "./ingest/tmdb.ts";
import { CatalogueWriter } from "./ingest/writer.ts";
import { FeedService } from "./personalize/feed.ts";
import { TasteService, TasteStore } from "./personalize/store.ts";
import { SocialService } from "./social/service.ts";
import { UserService } from "./user/service.ts";

/** Every part of the api, wired together once. The routes and the command-line jobs both start from here. */
export function buildServices(cfg: Config, sql: Sql, overrides: { intent?: IntentParser; embeddings?: EmbeddingClient; llm?: LlmJson; awards?: Awards; removeLogin?: RemoveLogin; anthropic?: Anthropic } = {}) {
  const tmdb = new TmdbClient(cfg.tmdb);
  const catalog = new Catalog(sql, tmdb, overrides.awards);
  const embeddings = overrides.embeddings ?? new EmbeddingClient(cfg.openai);
  const llm = overrides.llm ?? new LlmJson(cfg.anthropic, cfg.cerebras);
  const retrieval = new Retrieval(sql);
  const tasteStore = new TasteStore(sql);
  const taste = new TasteService(tasteStore);
  const feed = new FeedService(sql, tasteStore, taste, catalog);
  const users = new UserService(sql, catalog, taste, overrides.removeLogin ?? supabaseLoginRemover(cfg.supabaseUrl, cfg.supabaseSecretKey));
  const social = new SocialService(sql, catalog);
  const chat = new ChatService(overrides.intent ?? new IntentParser(llm), retrieval, new Explainer(llm), embeddings, catalog, sql, cfg.ranking);
  const people = new PersonContexts(sql, tasteStore, taste);
  const limits = new ChatLimits(sql, cfg.chat.perClientPerDay, cfg.chat.totalPerDay, cfg.chat.searchesPerDay);
  const agent = new ChatAgent(cfg.anthropic, chat, retrieval, catalog, people, sql, users, limits, overrides.anthropic);
  const writer = new CatalogueWriter(sql);
  const sync = new CatalogueSync(tmdb, writer, cfg.regions);
  const enrichStore = new EnrichmentStore(sql);
  const enrich = new EnrichJobs(enrichStore, cfg, embeddings);
  return { sql, cfg, tmdb, catalog, embeddings, feed, users, taste, chat, people, agent, limits, writer, sync, enrichStore, enrich, social };
}

export type Services = ReturnType<typeof buildServices>;
