/** Everything the api reads from the environment. Keys are never logged. */
export interface Provider {
  apiKey: string;
  model: string;
  baseUrl: string;
}

export interface Config {
  port: number;
  databaseUrl: string;
  tmdb: { readToken: string; baseUrl: string; requestsPerSecond: number };
  regions: string[];
  scheduleEnabled: boolean;
  /** Vercel Cron sends this as a bearer token to the refresh route. Empty turns the route off. */
  cronSecret: string;
  anthropic: Provider;
  cerebras: Provider;
  openai: Provider;
  supabaseUrl: string;
  /** Supabase's secret key, used only to remove a deleted account's sign-in. It opens the whole project: never give it to the web app. */
  supabaseSecretKey: string;
  chat: { perClientPerDay: number; totalPerDay: number; searchesPerDay: number; proxySecret: string };
  ranking: RankingWeights;
}

/** Weights are configuration, not code (SPEC 5.3). Terms that cannot be computed for a request are dropped and the rest renormalised. */
export interface RankingWeights {
  semantic: number;
  tagMatch: number;
  taste: number;
  quality: number;
  novelty: number;
  qualityPrior: number;
  mmrLambda: number;
  maxPerGenre: number;
  maxPerFranchise: number;
}

export const DEFAULT_RANKING: RankingWeights = {
  semantic: 0.3,
  tagMatch: 0.25,
  taste: 0.25,
  quality: 0.15,
  novelty: 0.05,
  qualityPrior: 500,
  mmrLambda: 0.7,
  maxPerGenre: 4,
  maxPerFranchise: 2,
};

export const configured = (p: Provider | undefined): p is Provider => !!p && p.apiKey.trim() !== "";

type Env = Record<string, string | undefined>;

/**
 * DATABASE_URL may be a postgres:// URL or the older jdbc:postgresql:// form with DATABASE_USER and DATABASE_PASSWORD beside it
 * (what api/.env.shared already holds). Defaults to the docker-compose database on port 5433.
 */
export function databaseUrl(env: Env): string {
  const raw = env.DATABASE_URL?.trim();
  if (!raw) return "postgres://rollingnow:rollingnow@localhost:5433/rollingnow";
  if (!raw.startsWith("jdbc:")) return raw;
  const u = new URL(raw.slice("jdbc:".length));
  if (env.DATABASE_USER) u.username = env.DATABASE_USER;
  if (env.DATABASE_PASSWORD) u.password = env.DATABASE_PASSWORD;
  return u.toString();
}

const int = (v: string | undefined, fallback: number) => (v && /^\d+$/.test(v) ? Number(v) : fallback);

export function loadConfig(env: Env = process.env): Config {
  return {
    port: int(env.PORT, 8080),
    databaseUrl: databaseUrl(env),
    tmdb: { readToken: env.TMDB_READ_TOKEN ?? "", baseUrl: "https://api.themoviedb.org/3", requestsPerSecond: 25 },
    regions: (env.INGEST_REGIONS ?? "CA,IN,US,GB").split(",").map((r) => r.trim()).filter(Boolean),
    scheduleEnabled: env.INGEST_SCHEDULE === "true",
    cronSecret: env.CRON_SECRET ?? "",
    anthropic: { apiKey: env.ANTHROPIC_API_KEY ?? "", model: "claude-haiku-5-5", baseUrl: "" },
    cerebras: { apiKey: env.CEREBRAS_API_KEY ?? "", model: "gpt-oss-120b", baseUrl: "https://api.cerebras.ai/v1" },
    openai: { apiKey: env.OPENAI_API_KEY ?? "", model: "text-embedding-3-small", baseUrl: "https://api.openai.com/v1" },
    supabaseUrl: env.SUPABASE_URL ?? "",
    supabaseSecretKey: env.SUPABASE_SECRET_KEY ?? "",
    chat: { perClientPerDay: int(env.CHAT_PER_CLIENT_PER_DAY, 20), totalPerDay: int(env.CHAT_TOTAL_PER_DAY, 3000), searchesPerDay: int(env.CHAT_SEARCHES_PER_DAY, 100), proxySecret: env.CHAT_PROXY_SECRET ?? "" },
    ranking: DEFAULT_RANKING,
  };
}
