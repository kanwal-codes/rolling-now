import { serve } from "@hono/node-server";
import { createApp } from "./app.ts";
import { supabaseConfigured, supabaseVerifier } from "./auth.ts";
import { loadConfig } from "./config.ts";
import { connect, migrate } from "./db.ts";
import { buildServices } from "./services.ts";

const cfg = loadConfig();
const sql = connect(cfg.databaseUrl);
const applied = await migrate(sql);
if (applied.length) console.log(`Applied migrations: ${applied.join(", ")}`);

const services = buildServices(cfg, sql);
const app = createApp(services, supabaseVerifier(cfg.supabaseUrl));
if (!supabaseConfigured(cfg.supabaseUrl)) console.log("SUPABASE_URL is not set, so sign-in is off and /api/me answers 401");

const server = serve({ fetch: app.fetch, port: cfg.port }, (info) => console.log(`api listening on http://localhost:${info.port}`));

/** Off by default. Enable with INGEST_SCHEDULE=true on the one instance that should run it: providers and new releases refresh at 03:00 every night. */
if (cfg.scheduleEnabled) {
  const nightly = () => {
    const next = new Date();
    next.setHours(3, 0, 0, 0);
    if (next.getTime() <= Date.now()) next.setDate(next.getDate() + 1);
    setTimeout(async () => {
      if (services.tmdb.enabled) {
        try {
          await services.sync.syncProviders();
          await services.sync.syncNew();
        } catch (e) {
          console.warn(`Nightly refresh failed: ${(e as Error).message}`);
        }
      }
      nightly();
    }, next.getTime() - Date.now()).unref();
  };
  nightly();
}

const stop = () => {
  server.close(() => sql.end({ timeout: 5 }).finally(() => process.exit(0)));
  setTimeout(() => process.exit(0), 10_000).unref();
};
process.on("SIGTERM", stop);
process.on("SIGINT", stop);
