import { randomBytes } from "node:crypto";
import type { Catalog } from "../catalog/catalog.ts";
import { moodsFromGenres, moodsFromTags } from "../catalog/moods.ts";
import type { Film } from "../catalog/views.ts";
import type { Sql } from "../db.ts";
import { badRequest, HttpError, notFound } from "../http.ts";
import { preferencesOf, type Preferences } from "../personalize/preferences.ts";
import type { TasteService } from "../personalize/store.ts";
import { apply, isEmpty, none, type State } from "./title-rules.ts";

export const REGIONS = ["CA", "IN", "US", "GB"];
export const LANGUAGES = ["hi", "en"];
const MAX_IMPORT_TITLES = 5000;
const MAX_LISTS = 200;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DIGITS = /^\d{1,9}$/;

export interface Profile {
  displayName: string | null;
  region: string;
  languages: string[];
  onboarded: boolean;
  settings: Record<string, unknown>;
  services: number[];
  preferences: Preferences;
}

/** One saved, watched, rated or reminded film. verdict is 0 to 3; rating is "love" or "pass". moods are the six UI moods, directors are names (for the taste summary). */
export interface LibraryItem extends State {
  film: Film;
  moods: string[];
  directors: string[];
  at: number;
  /** When it was marked watched (ms), null if it is not. */
  watchedAt: number | null;
}

export interface LibraryList {
  id: string;
  name: string;
  films: Film[];
  at: number;
  /** The token in the list's public link, or null while it is private. */
  shareToken: string | null;
}

export interface SharedList {
  name: string;
  by: string | null;
  films: Film[];
}

export interface Library {
  items: LibraryItem[];
  lists: LibraryList[];
}

export interface Claims {
  sub: string;
  email?: string;
  name?: string;
}

type Patch = Record<string, unknown>;
const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

/** Everything a signed-in person owns: profile, services, what they have saved, watched and rated, and their lists. */
export class UserService {
  private readonly sql: Sql;
  private readonly catalog: Catalog;
  private readonly taste: TasteService;

  constructor(sql: Sql, catalog: Catalog, taste: TasteService) {
    this.sql = sql;
    this.catalog = catalog;
    this.taste = taste;
  }

  /**
   * The user a Supabase login token names. A person's id here is their Supabase user id; the first time we see them their row is created, with the name they
   * gave when signing up. Later their email is kept in step, but the name they have since chosen here is never overwritten.
   */
  async ensureUser(claims: Claims): Promise<string> {
    if (!UUID.test(claims.sub)) throw new HttpError(401, "Sign in again.");
    const name = claims.name?.trim() ? claims.name.trim().slice(0, 30) : null;
    await this.sql`insert into app_user (id, email, display_name) values (${claims.sub}, ${claims.email ?? null}, ${name}) on conflict (id) do update set email = excluded.email`;
    return claims.sub;
  }

  /** Id, email and name for the web app to show who is signed in. */
  async account(user: string) {
    const [r] = await this.sql`select email, display_name from app_user where id = ${user}`;
    return { id: user, email: r.email, name: r.display_name };
  }

  // ---- profile

  async profile(user: string): Promise<Profile> {
    const services = (await this.sql`select provider_id from user_service where user_id = ${user} order by provider_id`).map((r) => r.provider_id as number);
    const [r] = await this.sql`select display_name, region, languages, onboarded, settings, preferences from app_user where id = ${user}`;
    return {
      displayName: r.display_name,
      region: r.region,
      languages: r.languages ?? [],
      onboarded: r.onboarded,
      settings: isObject(r.settings) ? r.settings : {},
      services,
      preferences: preferencesOf(r.preferences),
    };
  }

  async updateProfile(user: string, patch: Patch): Promise<Profile> {
    const allowed = ["displayName", "region", "languages", "onboarded", "settings", "services", "preferences"];
    for (const key of Object.keys(patch)) if (!allowed.includes(key)) throw badRequest(`Unknown field: ${key}`);
    const has = (k: string) => Object.hasOwn(patch, k);
    await this.sql.begin(async (tx) => {
      if (has("displayName")) {
        const v = patch.displayName;
        const name = v == null ? null : String(v).trim();
        if (name != null && name.length > 30) throw badRequest("displayName is at most 30 characters");
        await tx`update app_user set display_name = ${!name ? null : name}, updated_at = now() where id = ${user}`;
      }
      if (has("region")) {
        const region = String(patch.region);
        if (!REGIONS.includes(region)) throw badRequest(`region must be one of [${REGIONS.join(", ")}]`);
        const [cur] = await tx`select region from app_user where id = ${user}`;
        await tx`update app_user set region = ${region}, updated_at = now() where id = ${user}`;
        if (cur.region !== region && !has("services")) await tx`delete from user_service where user_id = ${user}`; // services differ per country
      }
      if (has("languages")) {
        const langs = strings(patch.languages, "languages");
        if (!langs.every((l) => LANGUAGES.includes(l))) throw badRequest("languages must be hi and/or en");
        await tx`update app_user set languages = ${langs}::text[], updated_at = now() where id = ${user}`;
      }
      if (has("onboarded")) {
        if (typeof patch.onboarded !== "boolean") throw badRequest("onboarded must be true or false");
        await tx`update app_user set onboarded = ${patch.onboarded}, updated_at = now() where id = ${user}`;
      }
      if (has("settings")) {
        if (!isObject(patch.settings) || JSON.stringify(patch.settings).length > 2000) throw badRequest("settings must be a small object");
        await tx`update app_user set settings = ${JSON.stringify(patch.settings)}::text::jsonb, updated_at = now() where id = ${user}`;
      }
      if (has("preferences")) {
        if (!isObject(patch.preferences) || JSON.stringify(patch.preferences).length > 6000) throw badRequest("preferences must be a small object");
        await tx`update app_user set preferences = ${JSON.stringify(preferencesOf(patch.preferences))}::text::jsonb, updated_at = now() where id = ${user}`;
      }
      if (has("services")) {
        const ids = ints(patch.services, "services");
        if (ids.length > 60) throw badRequest("too many services");
        await tx`delete from user_service where user_id = ${user}`;
        for (const id of ids) await tx`insert into user_service (user_id, provider_id) values (${user}, ${id}) on conflict do nothing`;
      }
    });
    return this.profile(user);
  }

  /** Brings what we know about this person up to date, after several reactions at once. */
  async recomputeTaste(user: string) {
    await this.taste.recompute(user);
  }

  // ---- titles

  /** Sets what the person has done with one film. Returns the new state; a state with nothing set is removed. Records an event for each change. */
  async setTitle(user: string, mediaType: string, tmdbId: number, patch: Patch, source: string, recompute = true): Promise<State> {
    await this.requireMovie(mediaType, tmdbId);
    const before = (await this.state(user, mediaType, tmdbId)) ?? none();
    const after = apply(before, patch);
    await this.sql.begin(async (tx) => {
      if (isEmpty(after)) {
        await tx`delete from user_title where user_id = ${user} and media_type = ${mediaType} and tmdb_id = ${tmdbId}`;
      } else {
        await tx`
          insert into user_title (user_id, media_type, tmdb_id, saved, watched, verdict, rating, remind, watched_at)
          values (${user}, ${mediaType}, ${tmdbId}, ${after.saved}, ${after.watched}, ${after.verdict}, ${after.rating}, ${after.remind}, case when ${after.watched} then now() end)
          on conflict (user_id, media_type, tmdb_id) do update set saved = excluded.saved, watched = excluded.watched, verdict = excluded.verdict,
            rating = excluded.rating, remind = excluded.remind, updated_at = now(),
            watched_at = case when not excluded.watched then null when user_title.watched then user_title.watched_at else now() end`;
      }
      for (const [type, value] of events(before, after)) {
        await tx`insert into interaction (user_id, movie_id, type, value, source) values (${user}, ${tmdbId}, ${type}, ${value}, ${source})`;
      }
    });
    if (recompute) await this.taste.recompute(user); // what we know about this person changes with every reaction (SPEC 6.4)
    return after;
  }

  private async state(user: string, mediaType: string, tmdbId: number): Promise<State | null> {
    const [r] = await this.sql`select saved, watched, verdict, rating, remind from user_title where user_id = ${user} and media_type = ${mediaType} and tmdb_id = ${tmdbId}`;
    return r ? { saved: r.saved, watched: r.watched, verdict: r.verdict, rating: r.rating, remind: r.remind } : null;
  }

  private async requireMovie(mediaType: string, tmdbId: number) {
    if (mediaType !== "movie") throw badRequest("Only movies are supported for now");
    const [r] = await this.sql`select count(*)::int as n from movie where id = ${tmdbId}`;
    if (r.n === 0) throw notFound("No such film");
  }

  // ---- library

  async library(user: string): Promise<Library> {
    const rows = await this.sql`
      select tmdb_id, saved, watched, verdict, rating, remind, (extract(epoch from updated_at) * 1000)::bigint as at, (extract(epoch from watched_at) * 1000)::bigint as watched_at
      from user_title where user_id = ${user} and media_type = 'movie' order by updated_at desc`;
    const ids = rows.map((r) => r.tmdb_id as number);
    const films = new Map((await this.catalog.films(ids)).map((f) => [f.id, f]));
    const facts = await this.facts(ids);
    const items: LibraryItem[] = [];
    for (const r of rows) {
      const film = films.get(String(r.tmdb_id));
      if (!film) continue;
      const f = facts.get(r.tmdb_id) ?? { moods: [], directors: [] };
      items.push({ film, saved: r.saved, watched: r.watched, verdict: r.verdict, rating: r.rating, remind: r.remind, moods: f.moods, directors: f.directors, at: r.at, watchedAt: r.watched_at ?? null });
    }
    return { items, lists: await this.lists(user) };
  }

  /** UI moods (from tags, or genres when untagged) and director names for the taste summary. */
  private async facts(ids: number[]): Promise<Map<number, { moods: string[]; directors: string[] }>> {
    const out = new Map<number, { moods: string[]; directors: string[] }>();
    if (!ids.length) return out;
    const directors = new Map<number, string[]>();
    for (const r of await this.sql`select mp.movie_id, p.name from movie_person mp join person p on p.id = mp.person_id where mp.role = 'director' and mp.movie_id = any(${ids}::int[]) order by p.name`) {
      const list = directors.get(r.movie_id) ?? [];
      list.push(r.name);
      directors.set(r.movie_id, list);
    }
    for (const r of await this.sql`select m.id, m.genres, t.moods from movie m left join movie_tag t on t.movie_id = m.id where m.id = any(${ids}::int[])`) {
      out.set(r.id, { moods: r.moods != null ? moodsFromTags(r.moods) : moodsFromGenres(r.genres ?? []), directors: directors.get(r.id) ?? [] });
    }
    return out;
  }

  // ---- lists

  async lists(user: string): Promise<LibraryList[]> {
    const heads = await this.sql`select id, name, share_token, (extract(epoch from created_at) * 1000)::bigint as at from user_list where user_id = ${user} order by created_at desc`;
    const out: LibraryList[] = [];
    for (const h of heads) {
      const ids = (await this.sql`select tmdb_id from user_list_item where list_id = ${h.id} and media_type = 'movie' order by added_at desc`).map((r) => r.tmdb_id as number);
      out.push({ id: h.id, name: h.name, films: await this.catalog.films(ids), at: h.at, shareToken: h.share_token });
    }
    return out;
  }

  async createList(user: string, name: unknown, firstFilm: number | null): Promise<LibraryList> {
    const clean = cleanName(name);
    const [count] = await this.sql`select count(*)::int as n from user_list where user_id = ${user}`;
    if (count.n >= MAX_LISTS) throw badRequest("Too many lists");
    const [row] = await this.sql`insert into user_list (user_id, name) values (${user}, ${clean}) returning id`;
    if (firstFilm != null) await this.addToList(user, row.id, firstFilm);
    return (await this.lists(user)).find((l) => l.id === row.id)!;
  }

  async renameList(user: string, list: string, name: unknown) {
    const r = await this.sql`update user_list set name = ${cleanName(name)} where id = ${list} and user_id = ${user}`;
    if (r.count === 0) throw notFound("No such list");
  }

  /** Turns the public link on (a new token if there was none) or off. Returns the token, or null once it is off. */
  async shareList(user: string, list: string, on: boolean): Promise<string | null> {
    const token = on ? randomBytes(9).toString("base64url") : null;
    const r = on
      ? await this.sql`update user_list set share_token = coalesce(share_token, ${token}) where id = ${list} and user_id = ${user} returning share_token`
      : await this.sql`update user_list set share_token = null where id = ${list} and user_id = ${user} returning share_token`;
    if (r.length === 0) throw notFound("No such list");
    return r[0].share_token ?? null;
  }

  /** A list opened through its public link: its name, the first name of whoever made it (if they have one), and its films. */
  async sharedList(token: string): Promise<SharedList | null> {
    const [l] = await this.sql`select l.id, l.name, u.display_name from user_list l join app_user u on u.id = l.user_id where l.share_token = ${token}`;
    if (!l) return null;
    const ids = (await this.sql`select tmdb_id from user_list_item where list_id = ${l.id} and media_type = 'movie' order by added_at desc`).map((r) => r.tmdb_id as number);
    const first = typeof l.display_name === "string" ? l.display_name.trim().split(/\s+/)[0] : "";
    return { name: l.name, by: first || null, films: await this.catalog.films(ids) };
  }

  async deleteList(user: string, list: string) {
    const r = await this.sql`delete from user_list where id = ${list} and user_id = ${user}`;
    if (r.count === 0) throw notFound("No such list");
  }

  async addToList(user: string, list: string, movieId: number) {
    await this.owned(user, list);
    await this.requireMovie("movie", movieId);
    await this.sql`insert into user_list_item (list_id, media_type, tmdb_id) values (${list}, 'movie', ${movieId}) on conflict do nothing`;
  }

  async removeFromList(user: string, list: string, movieId: number) {
    await this.owned(user, list);
    await this.sql`delete from user_list_item where list_id = ${list} and media_type = 'movie' and tmdb_id = ${movieId}`;
  }

  private async owned(user: string, list: string) {
    const [r] = await this.sql`select count(*)::int as n from user_list where id = ${list} and user_id = ${user}`;
    if (r.n === 0) throw notFound("No such list");
  }

  // ---- moving in what the browser already has

  /**
   * First sign-in: bring the library, lists and settings that live in this browser. Never overwrites: a title the server already knows is
   * kept as it is, a list with the same name is skipped, and the profile is only filled when it is still empty. Safe to call twice.
   */
  async importLocal(user: string, body: Patch): Promise<{ titles: number; lists: number; profileApplied: boolean }> {
    let titles = 0;
    let listCount = 0;
    const library = isObject(body.library) ? body.library : {};
    if (Object.keys(library).length > MAX_IMPORT_TITLES) throw badRequest("Too many titles to import");
    for (const [key, raw] of Object.entries(library)) {
      if (!isObject(raw) || !DIGITS.test(key)) continue; // sample-data ids and anything unrecognised are skipped
      const id = Number(key);
      const [exists] = await this.sql`select count(*)::int as n from movie where id = ${id}`;
      if ((await this.state(user, "movie", id)) || exists.n === 0) continue;
      const patch: Patch = {};
      for (const k of ["saved", "watched", "verdict", "rating", "remind"]) if (Object.hasOwn(raw, k)) patch[k] = raw[k];
      try {
        if (!isEmpty(apply(none(), patch))) {
          await this.setTitle(user, "movie", id, patch, "import", false);
          titles++;
        }
      } catch (e) {
        if (!(e instanceof HttpError)) throw e; // one bad record does not stop the rest
      }
    }
    if (titles) await this.taste.recompute(user);

    const existing = new Set((await this.sql`select lower(name) as n from user_list where user_id = ${user}`).map((r) => r.n as string));
    if (Array.isArray(body.lists)) {
      for (const l of body.lists.slice(0, MAX_LISTS)) {
        if (!isObject(l) || typeof l.name !== "string" || l.name.trim() === "" || existing.has(l.name.trim().toLowerCase())) continue;
        try {
          const created = await this.createList(user, l.name, null);
          listCount++;
          existing.add(l.name.trim().toLowerCase());
          if (Array.isArray(l.filmIds)) {
            for (const f of l.filmIds.slice(0, 500)) {
              if (typeof f !== "string" || !DIGITS.test(f)) continue;
              try {
                await this.addToList(user, created.id, Number(f));
              } catch (e) {
                if (!(e instanceof HttpError)) throw e;
              }
            }
          }
        } catch (e) {
          if (!(e instanceof HttpError)) throw e;
        }
      }
    }

    let profile = false;
    const current = await this.profile(user);
    if (isObject(body.settings)) {
      const s = body.settings;
      const patch: Patch = {};
      // The name they typed when signing up is already here, so it must not block the rest: each part is filled only where the account has nothing yet.
      if (current.displayName == null && Object.hasOwn(s, "displayName")) patch.displayName = s.displayName;
      // What they answered in the welcome tour comes across once, and only if the account has not been through it. An account that has answered is never overwritten.
      if (!current.onboarded && s.onboarded === true) {
        for (const k of ["region", "services", "onboarded", "languages", "preferences"]) if (Object.hasOwn(s, k)) patch[k] = s[k];
      }
      if (Object.keys(patch).length) {
        try {
          await this.updateProfile(user, patch);
          profile = true;
        } catch (e) {
          if (!(e instanceof HttpError)) throw e;
        }
      }
    }
    return { titles, lists: listCount, profileApplied: profile };
  }

  // ---- privacy

  /** Everything we hold about this person, as one document they can keep. */
  async export(user: string) {
    const events = (await this.sql`select movie_id, type, value, source, created_at::text as at from interaction where user_id = ${user} order by created_at`).map((r) => ({
      movieId: r.movie_id,
      type: r.type,
      value: r.value ?? "",
      source: r.source,
      at: r.at,
    }));
    return { profile: await this.profile(user), library: await this.library(user), events };
  }

  /** Clears what we learned from this person's activity but keeps their library. */
  async resetTaste(user: string) {
    await this.sql.begin(async (tx) => {
      await tx`delete from interaction where user_id = ${user}`;
      await tx`delete from user_taste where user_id = ${user}`;
    });
  }

  /** Deletes the account and everything that hangs off it (foreign keys cascade). */
  async deleteAccount(user: string) {
    await this.sql`delete from app_user where id = ${user}`;
  }
}

/** The interaction events a change from one state to the next produces. */
function events(a: State, b: State): [string, number | null][] {
  const out: [string, number | null][] = [];
  if (!a.saved && b.saved) out.push(["save", null]);
  if (a.saved && !b.saved) out.push(["unsave", null]);
  if (!a.watched && b.watched) out.push(["watched", null]);
  if (a.watched && !b.watched) out.push(["unwatched", null]);
  if (a.rating !== b.rating) out.push([b.rating == null ? "clear_rating" : b.rating === "love" ? "love" : "dislike", null]);
  if (a.verdict !== b.verdict && b.verdict != null) out.push(["verdict", b.verdict]);
  if (!a.remind && b.remind) out.push(["remind", null]);
  return out;
}

function cleanName(name: unknown): string {
  const n = typeof name === "string" ? name.trim() : name == null ? "" : String(name).trim();
  if (n === "" || n.length > 40) throw badRequest("A list name is 1 to 40 characters");
  return n;
}

function strings(v: unknown, name: string): string[] {
  if (Array.isArray(v) && v.every((x) => typeof x === "string")) return v;
  throw badRequest(`${name} must be a list of strings`);
}

function ints(v: unknown, name: string): number[] {
  if (Array.isArray(v) && v.every((x) => typeof x === "number")) return v.map((x) => Math.trunc(x));
  throw badRequest(`${name} must be a list of numbers`);
}
