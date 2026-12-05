import { createHmac, timingSafeEqual } from "node:crypto";
import { Hono, type Context } from "hono";
import { streamSSE } from "hono/streaming";
import { getConnInfo } from "@hono/node-server/conninfo";
import type { Verify } from "./auth.ts";
import { likeEscape } from "./catalog/catalog.ts";
import { GENRES } from "./chat/criteria.ts";
import { history, type AgentRequest, type Card, type Sink } from "./chat/agent.ts";
import { crisisReply, inDistress, offTopic, REFUSAL_CHIPS } from "./chat/guard.ts";
import type { Client } from "./chat/limits.ts";
import { emptyCriteria } from "./chat/criteria.ts";
import { HttpError, badRequest, notFound } from "./http.ts";
import { refresh } from "./refresh.ts";
import { preferencesOf } from "./personalize/preferences.ts";
import type { Services } from "./services.ts";
import type { Claims } from "./user/service.ts";

type Env = { Variables: { claims?: Claims } };

const isObject = (v: unknown): v is Record<string, any> => !!v && typeof v === "object" && !Array.isArray(v);

/** A request body that must be a JSON object. */
async function body(c: Context): Promise<Record<string, any>> {
  let v: unknown;
  try {
    v = await c.req.json();
  } catch {
    throw badRequest("The request body must be JSON");
  }
  if (!isObject(v)) throw badRequest("The request body must be a JSON object");
  return v;
}

const same = (given: string, want: string) => Buffer.byteLength(given) === Buffer.byteLength(want) && timingSafeEqual(Buffer.from(given), Buffer.from(want));

/** An optional whole-number parameter; anything else is a 400. */
function int(v: string | undefined, name: string): number | null {
  if (v === undefined || v === "") return null;
  if (!/^-?\d+$/.test(v)) throw badRequest(`${name} must be a number`);
  return Number(v);
}

function pathInt(v: string, name: string): number {
  const n = int(v, name);
  if (n === null) throw badRequest(`${name} must be a number`);
  return n;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function pathUuid(v: string): string {
  if (!UUID.test(v)) throw badRequest("id must be a UUID");
  return v;
}

/** "8|9|230" (or commas) to ids. Anything that is not a number is a 400. */
function ids(s: string | undefined): number[] {
  if (!s || s.trim() === "") return [];
  const parts = s.split(/[|,]/).map((x) => x.trim()).filter(Boolean);
  if (!parts.every((p) => /^-?\d+$/.test(p))) throw badRequest("providers must be numbers separated by |");
  return parts.map(Number);
}

/** The routes. Everything is public except /api/me, /api/users and /api/reports, which need a valid login token. */
export function createApp(s: Services, verify: Verify, cronSecret = "") {
  const app = new Hono<Env>();

  app.onError((err, c) => {
    if (err instanceof HttpError) return c.json({ status: err.status, message: err.message }, err.status as 400);
    console.error(err);
    return c.json({ status: 500, message: "Something went wrong" }, 500);
  });
  app.notFound((c) => c.json({ status: 404, message: "Not found" }, 404));

  // The nightly refresh, called by Vercel Cron with "Authorization: Bearer $CRON_SECRET". Off when CRON_SECRET is not set. It sits before the sign-in check below, which would take that bearer for a login token.
  app.get("/api/jobs/refresh", async (c) => {
    if (!cronSecret || !same(c.req.header("authorization") ?? "", `Bearer ${cronSecret}`)) return c.json({ status: 401, message: "Not allowed." }, 401);
    return c.json(await refresh(s, 200_000));
  });

  // A login token is checked wherever one is sent; a bad one is a 401, not a quiet fall-back to a visitor.
  app.use("/api/*", async (c, next) => {
    const header = c.req.header("authorization");
    if (header && /^bearer /i.test(header)) {
      try {
        c.set("claims", await verify(header.slice(7).trim()));
      } catch {
        return c.json({ status: 401, message: "Sign in again." }, 401);
      }
    }
    await next();
  });
  const signedIn = async (c: Context<Env>, next: () => Promise<void>) => {
    if (!c.get("claims")) return c.json({ status: 401, message: "Sign in to do that." }, 401);
    await next();
  };
  app.use("/api/me", signedIn);
  app.use("/api/me/*", signedIn);
  // Anything that names another person is for signed-in people only.
  app.use("/api/users/*", signedIn);
  app.use("/api/reports", signedIn);

  const health = async (c: Context<Env>) => {
    await s.sql`select 1`;
    return c.json({ status: "UP" });
  };
  app.get("/health", health);
  app.get("/actuator/health", health);

  // ---- catalogue

  app.get("/api/feed", async (c) => {
    const langs = (c.req.query("languages") ?? "").split(",").map((l) => l.trim()).filter((l) => l === "hi" || l === "en");
    return c.json(await s.feed.feed(null, langs));
  });

  /** For a visitor who set preferences in their browser: rows built from them (and the films they have already seen are left out). */
  app.post("/api/feed", async (c) => {
    const b = await body(c);
    const langs = Array.isArray(b.languages) ? b.languages.filter((x) => x === "hi" || x === "en").map(String) : [];
    const seen = Array.isArray(b.seen) ? b.seen.filter((x) => typeof x === "number").slice(0, 2000) : [];
    return c.json(await s.feed.forVisitor(preferencesOf(b.preferences), langs, seen));
  });

  app.get("/api/home", async (c) => c.json(await s.catalog.home()));

  app.get("/api/movies/search", async (c) => {
    const q = c.req.query();
    const found = await s.catalog.search({
      q: q.q,
      mood: q.mood,
      runtimeMax: int(q.runtimeMax, "runtimeMax"),
      decade: int(q.decade, "decade"),
      language: q.language,
      sort: q.sort,
      region: q.region,
      providers: ids(q.providers),
      page: int(q.page, "page") ?? 0,
    });
    // The body stays a plain list of films; the number that matched in all travels beside it.
    c.header("x-total-count", String(found.total));
    return c.json(found.films);
  });

  /** Describe a feeling, get films that feel like it. ponytail: no rate limit yet (SPEC 8.3 adds one with the chat in M3); each call costs one embedding. */
  app.get("/api/movies/vibe", async (c) => {
    const q = c.req.query("q");
    if (q === undefined) throw badRequest("q is required");
    if (q.trim() === "" || q.length > 300) throw new HttpError(400, "q must be 1 to 300 characters");
    if (!s.embeddings.enabled) throw new HttpError(503, "Vibe search is not configured");
    const limit = int(c.req.query("limit"), "limit") ?? 24;
    return c.json(await s.catalog.vibe((await s.embeddings.embed([q.trim()]))[0], Math.max(1, Math.min(limit, 60))));
  });

  app.get("/api/movies/:id", async (c) => {
    const film = await s.catalog.detail(pathInt(c.req.param("id"), "id"));
    if (!film) throw notFound("No such film");
    return c.json(film);
  });

  /** A list opened through its public link. */
  app.get("/api/lists/shared/:token", async (c) => {
    const token = c.req.param("token");
    const list = /^[\w-]{6,40}$/.test(token) ? await s.users.sharedList(token) : null;
    if (!list) throw notFound("No such list");
    return c.json(list);
  });

  app.get("/api/new", async (c) => c.json(await s.catalog.news(c.req.query("region") ?? "CA", ids(c.req.query("providers")), c.req.query("order") === "popular")));

  /** Up to 8 people with a name or a word of one starting with what was typed ("nolan" finds Christopher Nolan), the most credited first. */
  app.get("/api/people/search", async (c) => {
    const q = c.req.query("q");
    if (q === undefined) throw badRequest("q is required");
    const text = q.trim();
    if (text.length < 2 || text.length > 60) return c.json([]);
    const rows = await s.sql`
      select p.id, p.name, p.known_for, p.profile_path from person p
      where lower(p.name) like ${likeEscape(text.toLowerCase()) + "%"} escape '\\' or lower(p.name) like ${"% " + likeEscape(text.toLowerCase()) + "%"} escape '\\' or similarity(p.name, ${text}) > 0.35
      order by (select count(*) from movie_person mp where mp.person_id = p.id) desc limit 8`;
    return c.json(rows.map((r) => ({ id: r.id, name: r.name, known: r.known_for, photo: r.profile_path ? `https://image.tmdb.org/t/p/w185${r.profile_path}` : null })));
  });

  app.get("/api/people/:id", async (c) => {
    const p = await s.catalog.person(pathInt(c.req.param("id"), "id"));
    if (!p) throw notFound("No such person");
    return c.json(p);
  });

  app.get("/api/providers", async (c) => c.json(await s.catalog.providers(c.req.query("region") ?? "CA")));

  /** What the preferences screen needs to offer choices: the genres and the countries films come from. */
  app.get("/api/preferences/options", async (c) => {
    const countries = await s.sql`select c as name, count(*)::int as films from (select unnest(countries) c from movie where poster_path is not null) x group by c having count(*) >= 40 order by count(*) desc limit 20`;
    return c.json({ genres: GENRES.filter((g) => g !== "TV Movie"), countries: countries.map((r) => ({ name: r.name, films: r.films })) });
  });

  // ---- chat

  /** The signed-in person's id, or null: also for a token that is valid but not one of our accounts. */
  const userOf = (c: Context<Env>) => {
    const sub = c.get("claims")?.sub;
    return sub && UUID.test(sub) ? sub : null;
  };

  const address = (c: Context<Env>) => {
    const forwarded = c.req.header("x-forwarded-for");
    // ponytail: trusts X-Forwarded-For, which Vercel overwrites with the real caller. Elsewhere a spoofed header buys more free messages; the total cap still holds.
    if (forwarded && forwarded.trim() !== "") return forwarded.split(",")[0].trim();
    try {
      return getConnInfo(c).remote.address ?? "unknown";
    } catch {
      return "unknown"; // not running under the Node server (tests, Vercel): everyone without the header shares one allowance
    }
  };

  /**
   * Who to count a message against: the account when signed in; else a visitor the web app vouches for (it holds CHAT_PROXY_SECRET), by their address,
   * scrambled before it is stored. Otherwise only the address that reached us is known, and for visitors coming through the web app that is the web app's own.
   */
  const clientOf = (c: Context<Env>): Client => {
    const user = userOf(c);
    if (user) return { key: `user:${user}` };
    const secret = s.cfg.chat.proxySecret;
    const visitor = c.req.header("x-visitor-ip")?.trim();
    if (secret && visitor && same(c.req.header("x-proxy-secret") ?? "", secret)) return { key: `visitor:${createHmac("sha256", secret).update(visitor).digest("base64url")}` };
    return { key: `address:${address(c)}`, shared: true };
  };

  /**
   * The conversational guide, streamed. Events: text (a piece of the reply), cards (films with why they fit), criteria (what was searched, for the filter chips),
   * suggestions (next things to say), retract (forget the text so far), error (a message to show), done. A request the agent cannot serve is answered 503
   * so the client can use /api/chat instead.
   */
  app.post("/api/chat/stream", async (c) => {
    const b = (await body(c)) as AgentRequest;
    const last = Array.isArray(b.messages) ? b.messages[b.messages.length - 1] : null;
    if (!last || typeof last.text !== "string" || last.text.trim() === "" || last.text.length > 400) throw new HttpError(400, "the last message must be 1 to 400 characters");
    if (!s.agent.enabled) throw new HttpError(503, "Chat is not configured");
    /** A fixed reply, answered here without the model. */
    const fixed = (text: string, chips: string[]) =>
      streamSSE(c, async (stream) => {
        await stream.writeSSE({ event: "text", data: JSON.stringify({ delta: text }) });
        await stream.writeSSE({ event: "suggestions", data: JSON.stringify(chips) });
        await stream.writeSSE({ event: "done", data: "{}" });
      });
    const refusal = offTopic(last.text);
    if (refusal) return fixed(refusal, REFUSAL_CHIPS); // not about films, and does not use up a message
    history(b.messages); // a conversation that does not end with the person's own message is a 400, not a stream
    try {
      await s.limits.check(clientOf(c));
    } catch (e) {
      if (inDistress(last.text)) return fixed(crisisReply(last.text), []); // never answered with "come back tomorrow"
      throw e;
    }
    // Signed in: the guide reads their saved library and taste from the database. Not one of our tokens: a visitor.
    const user = userOf(c);

    return streamSSE(c, async (stream) => {
      let chain: Promise<unknown> = Promise.resolve();
      const send = (event: string, data: unknown) => {
        chain = chain.then(() => stream.writeSSE({ event, data: JSON.stringify(data) })).catch(() => {});
      };
      const sink: Sink = {
        text: (delta) => send("text", { delta }),
        cards: (cards: Card[]) => send("cards", cards),
        criteria: (criteria) => send("criteria", criteria),
        suggestions: (chips) => send("suggestions", chips),
        retract: () => send("retract", {}),
        feedback: (f) => send("feedback", f),
      };
      const abort = new AbortController();
      stream.onAbort(() => abort.abort());
      const timeout = setTimeout(() => abort.abort(), 120_000);
      try {
        const t = await s.agent.run(b, user, sink, abort.signal);
        console.log(`chat turn: ${t.rounds} rounds, ${t.inputTokens} tokens in, ${t.outputTokens} out, ${t.searches} searches, ${t.ms} ms${t.fellBack ? ", fell back" : ""}`); // never what was typed
        send("done", {});
      } catch (e) {
        if (!abort.signal.aborted) {
          console.warn(`Chat stream failed: ${(e as Error).message}`);
          send("error", { message: "I hit a problem answering that. Try again in a moment." });
        }
      } finally {
        clearTimeout(timeout);
        await chain;
      }
    });
  });

  const chatBody = async (c: Context<Env>) => (await body(c)) as { message: string; criteria?: any; excludeIds?: number[] };

  app.post("/api/chat", async (c) => {
    const b = await chatBody(c);
    if (typeof b.message !== "string" || b.message.trim() === "" || b.message.length > 400) throw new HttpError(400, "message must be 1 to 400 characters");
    if (inDistress(b.message)) return c.json(await s.chat.handle(b)); // the fixed reply, even with no model or no messages left
    if (!s.chat.enabled) throw new HttpError(503, "Chat is not configured");
    const refusal = offTopic(b.message);
    if (refusal) return c.json({ criteria: emptyCriteria(), reply: refusal, results: [], clarification: null, notes: [] });
    await s.limits.check(clientOf(c));
    return c.json(await s.chat.handle(b));
  });

  /** Re-run a search from edited criteria. Costs one explanation call, so it counts against the same limits. */
  app.post("/api/chat/search", async (c) => {
    const b = await chatBody(c);
    if (!isObject(b.criteria)) throw new HttpError(400, "criteria are required");
    if (!s.chat.enabled) throw new HttpError(503, "Chat is not configured");
    await s.limits.check(clientOf(c));
    return c.json(await s.chat.search(b));
  });

  // ---- the signed-in person's own data. Every route is scoped to the user in the token; there is no way to name another user.

  const me = (c: Context<Env>) => s.users.ensureUser(c.get("claims")!);
  const noContent = (c: Context<Env>) => c.body(null, 204);

  // ---- other people. Every answer goes through the social service, where an unknown handle and a block look the same.

  const handleOf = (c: Context<Env>) => c.req.param("handle") ?? "";

  app.get("/api/users/search", async (c) => c.json(await s.social.search(await me(c), c.req.query("q") ?? "")));
  app.get("/api/users/:handle", async (c) => c.json(await s.social.profile(await me(c), handleOf(c))));
  app.post("/api/users/:handle/follow", async (c) => c.json(await s.social.follow(await me(c), handleOf(c))));
  app.delete("/api/users/:handle/follow", async (c) => {
    await s.social.unfollow(await me(c), handleOf(c));
    return noContent(c);
  });
  app.post("/api/users/:handle/block", async (c) => {
    await s.social.block(await me(c), handleOf(c));
    return noContent(c);
  });
  app.delete("/api/users/:handle/block", async (c) => {
    await s.social.unblock(await me(c), handleOf(c));
    return noContent(c);
  });
  app.post("/api/reports", async (c) => {
    const b = await body(c);
    await s.social.report(await me(c), b.handle, b.reason, b.listId);
    return noContent(c);
  });

  app.get("/api/me/handle", async (c) => c.json(await s.social.handleAvailable(await me(c), c.req.query("handle") ?? "")));
  app.get("/api/me/follow-requests", async (c) => c.json(await s.social.requests(await me(c))));
  for (const [verb, accept] of [["accept", true], ["decline", false]] as const) {
    app.post(`/api/me/follow-requests/:handle/${verb}`, async (c) => {
      await s.social.decide(await me(c), c.req.param("handle") ?? "", accept);
      return noContent(c);
    });
  }
  app.get("/api/me/followers", async (c) => c.json(await s.social.followers(await me(c))));
  app.get("/api/me/following", async (c) => c.json(await s.social.following(await me(c))));
  app.delete("/api/me/followers/:handle", async (c) => {
    await s.social.removeFollower(await me(c), handleOf(c));
    return noContent(c);
  });
  app.get("/api/me/blocks", async (c) => c.json(await s.social.blocks(await me(c))));
  app.get("/api/me/diary", async (c) => {
    const user = await me(c);
    return c.json(await s.social.diary(user, user));
  });
  app.get("/api/me/friends/now", async (c) => c.json(await s.social.friendsNow(await me(c))));
  app.get("/api/me/friends/activity", async (c) => c.json(await s.social.activity(await me(c))));
  app.get("/api/me/friends/titles/:mediaType/:id", async (c) => c.json(await s.social.onTitle(await me(c), c.req.param("mediaType"), pathInt(c.req.param("id"), "id"))));

  /** Who the token belongs to: how the web app knows someone is signed in, and shows their name. */
  app.get("/api/me/session", async (c) => c.json(await s.users.account(await me(c))));
  app.get("/api/me", async (c) => c.json(await s.users.profile(await me(c))));
  app.patch("/api/me", async (c) => c.json(await s.users.updateProfile(await me(c), await body(c))));

  /** The personalised homepage: Picked for you and friends once there is enough to go on, editorial sections otherwise. */
  app.get("/api/me/feed", async (c) => {
    const seed = c.req.query("seed")?.slice(0, 40); // varies the rows that reshuffle; the same seed gives the same feed
    return c.json(await s.feed.feed(await me(c), null, seed || undefined));
  });

  /** What we think this person likes, with how sure we are, so they can check it and correct it. */
  app.get("/api/me/taste", async (c) => c.json(await s.feed.summary(await me(c))));

  /** "I don't actually like this": ignore one inferred preference, e.g. key=genres:Horror. */
  app.put("/api/me/taste/muted", async (c) => {
    const key = c.req.query("key");
    if (key === undefined) throw badRequest("key is required");
    if (!/^(languages|genres|moods|decades|people):.{1,80}$/s.test(key)) throw badRequest("key must look like genres:Horror");
    await s.taste.mute(await me(c), key);
    return noContent(c);
  });
  app.delete("/api/me/taste/muted", async (c) => {
    const key = c.req.query("key");
    if (key === undefined) throw badRequest("key is required");
    await s.taste.unmute(await me(c), key);
    return noContent(c);
  });

  app.get("/api/me/library", async (c) => c.json(await s.users.library(await me(c))));

  app.put("/api/me/titles/:mediaType/:id", async (c) => {
    const source = c.req.query("source") ?? "detail";
    const st = await s.users.setTitle(await me(c), c.req.param("mediaType"), pathInt(c.req.param("id"), "id"), await body(c), source.length > 20 ? "detail" : source);
    return c.json({ saved: st.saved, watched: st.watched, verdict: st.verdict ?? "", rating: st.rating ?? "", remind: st.remind, private: st.private, status: st.status ?? "" });
  });

  app.post("/api/me/lists", async (c) => {
    const b = await body(c);
    return c.json(await s.users.createList(await me(c), b.name, typeof b.filmId === "number" ? Math.trunc(b.filmId) : null, b.visibility));
  });
  app.patch("/api/me/lists/:id", async (c) => {
    await s.users.updateList(await me(c), pathUuid(c.req.param("id")), await body(c));
    return noContent(c);
  });
  app.put("/api/me/lists/:id/share", async (c) => c.json({ token: await s.users.shareList(await me(c), pathUuid(c.req.param("id")), true) }));
  app.delete("/api/me/lists/:id/share", async (c) => {
    await s.users.shareList(await me(c), pathUuid(c.req.param("id")), false);
    return noContent(c);
  });
  app.delete("/api/me/lists/:id", async (c) => {
    await s.users.deleteList(await me(c), pathUuid(c.req.param("id")));
    return noContent(c);
  });
  app.put("/api/me/lists/:id/items/:filmId", async (c) => {
    await s.users.addToList(await me(c), pathUuid(c.req.param("id")), pathInt(c.req.param("filmId"), "filmId"));
    return noContent(c);
  });
  app.delete("/api/me/lists/:id/items/:filmId", async (c) => {
    await s.users.removeFromList(await me(c), pathUuid(c.req.param("id")), pathInt(c.req.param("filmId"), "filmId"));
    return noContent(c);
  });

  /** Bring in what the browser already had, on first sign-in. */
  app.post("/api/me/import", async (c) => c.json(await s.users.importLocal(await me(c), await body(c))));
  app.get("/api/me/export", async (c) => {
    const user = await me(c);
    return c.json({ ...(await s.users.export(user)), social: await s.social.export(user) });
  });
  app.post("/api/me/reset-taste", async (c) => {
    await s.users.resetTaste(await me(c));
    return noContent(c);
  });
  app.delete("/api/me", async (c) => {
    await s.users.deleteAccount(await me(c));
    return noContent(c);
  });

  return app;
}
