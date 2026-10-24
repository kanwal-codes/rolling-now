import { createApp } from "./app.ts";
import { supabaseVerifier } from "./auth.ts";
import { loadConfig } from "./config.ts";
import { connect } from "./db.ts";
import { buildServices } from "./services.ts";

/**
 * The api as a fetch handler: Vercel runs this file directly (the default export), and main.ts wraps it in a Node server for everywhere else.
 * On Vercel many instances can run at once, so each keeps few connections; point DATABASE_URL at Supabase's transaction pooler (port 6543) there.
 */
export const cfg = loadConfig();
export const sql = connect(cfg.databaseUrl, { max: process.env.VERCEL ? 3 : 10 });
export const services = buildServices(cfg, sql);

export default createApp(services, supabaseVerifier(cfg.supabaseUrl), cfg.cronSecret);
