import { likeEscape, type Catalog } from "../catalog/catalog.ts";
import type { Film } from "../catalog/views.ts";
import type { Sql } from "../db.ts";
import { badRequest, HttpError, notFound } from "../http.ts";

export const REPORT_REASONS = ["spam", "harassment", "offensive", "other"];
const MAX_PENDING = 100;
const MAX_REPORTS_A_DAY = 20;
const MAX_PROFILE_LISTS = 20;
const MAX_LIST_FILMS = 60;
const HANDLE = /^[A-Za-z0-9_]{3,20}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const RESERVED = ["admin", "api", "find", "followers", "following", "friends", "help", "me", "new", "null", "profile", "requests", "rolling_now", "rollingnow", "search", "settings", "support", "undefined"];

/** Why this cannot be a handle, or null when its shape is fine (it may still be taken). */
export function handleProblem(handle: string): string | null {
  if (!HANDLE.test(handle)) return "A handle is 3 to 20 letters, numbers or underscores";
  return RESERVED.includes(handle.toLowerCase()) ? "That handle is not available" : null;
}

export type Relation = "self" | "none" | "requested" | "following";

/** Another person as they may always be shown to someone who can find them. Never their email or id. */
export interface PersonCard {
  handle: string;
  name: string | null;
  relation: Relation;
}

export interface PublicProfile extends PersonCard {
  bio: string | null;
  /** Whether the viewer may see what is behind the name: their own, an accepted follower's view, or an account that needs no approval. */
  visible: boolean;
  followers?: number;
  following?: number;
  /** The lists this viewer may see: public ones for anyone who can find them, follower ones once they may see behind the name. Left out when there are none. */
  lists?: ProfileList[];
  /** Dated viewings, newest first. Left out unless the viewer may see their activity and there is some. */
  diary?: DiaryEntry[];
  /** What they are watching this minute, when they show that and the viewer may see it. */
  watching?: { film: Film; since: number };
}

/** Someone you follow who is watching something this minute. */
export type WatchingNow = { handle: string; name: string | null; film: Film; since: number };

export interface ProfileList {
  id: string;
  name: string;
  visibility: string;
  count: number;
  films: Film[];
}

export interface DiaryEntry {
  film: Film;
  finishedAt: number;
  verdict: number | null;
  rating: "love" | "pass" | null;
  /** Only ever true on your own diary: nobody else is sent a private viewing. */
  private: boolean;
}

/** One thing someone you follow finished. */
export type Activity = Omit<DiaryEntry, "private"> & { handle: string; name: string | null };

/** What someone you follow made of one title. */
export interface FriendOnTitle {
  handle: string;
  name: string | null;
  watched: boolean;
  watchedAt: number | null;
  verdict: number | null;
  rating: "love" | "pass" | null;
}

/**
 * Everything that involves a second person. Anyone who is unknown, or blocked in either direction, looks exactly the same: "No such person".
 * The viewing rule itself is the can_view() function in the database (migration V12).
 */
export class SocialService {
  private readonly sql: Sql;
  private readonly catalog: Catalog;

  constructor(sql: Sql, catalog: Catalog) {
    this.sql = sql;
    this.catalog = catalog;
  }

  /** The columns of a PersonCard, for a query over "app_user u". */
  private card(me: string) {
    return this.sql`u.handle, u.display_name as name, case when u.id = ${me} then 'self' else coalesce(
      (select case status when 'accepted' then 'following' else 'requested' end from user_follow where follower_id = ${me} and followee_id = u.id), 'none') end as relation`;
  }

  private async find(me: string, handle: string) {
    const [r] = HANDLE.test(handle)
      ? await this.sql`select u.id, u.bio, u.requires_approval, u.share_activity, can_view(${me}, u.id) as visible, ${this.card(me)} from app_user u where lower(u.handle) = lower(${handle}) and not is_blocked(${me}, u.id)`
      : [];
    if (!r) throw notFound("No such person");
    return r;
  }

  /** Like find, but also finds someone the viewer has blocked, so they can still be reported or blocked again. Someone who blocked the viewer stays hidden. */
  private async target(me: string, handle: string): Promise<string> {
    const [r] = HANDLE.test(handle)
      ? await this.sql`select u.id from app_user u where lower(u.handle) = lower(${handle}) and not exists (select 1 from user_block where blocker_id = u.id and blocked_id = ${me})`
      : [];
    if (!r) throw notFound("No such person");
    if (r.id === me) throw badRequest("That is you");
    return r.id;
  }

  async handleAvailable(me: string, handle: string): Promise<{ available: boolean; reason: string | null }> {
    const problem = handleProblem(handle);
    if (problem) return { available: false, reason: problem };
    const [r] = await this.sql`select 1 from app_user where lower(handle) = lower(${handle}) and id <> ${me}`;
    return { available: !r, reason: r ? "That handle is taken" : null };
  }

  /** People whose handle or name (or a word of it) starts with what was typed. */
  async search(me: string, q: string): Promise<PersonCard[]> {
    const text = q.trim().replace(/^@/, "").toLowerCase();
    if (text.length < 2 || text.length > 30) return [];
    const start = likeEscape(text) + "%";
    const rows = await this.sql`
      select ${this.card(me)} from app_user u
      where u.handle is not null and u.id <> ${me} and not is_blocked(${me}, u.id)
        and (lower(u.handle) like ${start} or lower(u.display_name) like ${start} or lower(u.display_name) like ${"% " + start})
      order by lower(u.handle) = ${text} desc, lower(u.handle) limit 20`;
    return rows as unknown as PersonCard[];
  }

  async profile(me: string, handle: string): Promise<PublicProfile> {
    const p = await this.find(me, handle);
    const base: PublicProfile = { handle: p.handle, name: p.name, bio: p.bio, relation: p.relation, visible: p.visible };
    if (p.id !== me) {
      const lists = await this.listsFor(me, p.id);
      if (lists.length) base.lists = lists; // a public list was put out for anyone signed in, follower or not
    }
    if (!p.visible) return base;
    const [c] = await this.sql`select count(*) filter (where followee_id = ${p.id})::int as followers, count(*) filter (where follower_id = ${p.id})::int as following
      from user_follow where status = 'accepted' and (followee_id = ${p.id} or follower_id = ${p.id})`;
    if (p.id !== me && p.share_activity) {
      const diary = await this.diary(me, p.id);
      if (diary.length) base.diary = diary;
      const [now] = await this.withFilms<{ film: Film; since: number }>(await this.sql`
        select t.tmdb_id, (extract(epoch from t.status_at) * 1000)::bigint as since
        from app_user u join user_title t on t.user_id = u.id
        where u.id = ${p.id} and ${this.watchingNow(me)}
        order by t.status_at desc limit 1`);
      if (now) base.watching = now;
    }
    return { ...base, followers: c.followers, following: c.following };
  }

  /** Someone else's lists as this viewer may see them, without the titles their owner keeps private. */
  private async listsFor(me: string, owner: string): Promise<ProfileList[]> {
    const heads = await this.sql`
      select id, name, visibility from user_list
      where user_id = ${owner} and not is_blocked(${me}, user_id) and (visibility = 'public' or (visibility = 'followers' and can_view(${me}, user_id)))
      order by created_at desc limit ${MAX_PROFILE_LISTS}`;
    if (!heads.length) return [];
    const items = await this.sql`
      select i.list_id, i.tmdb_id from user_list_item i
      where i.list_id = any(${heads.map((h) => h.id)}::uuid[]) and i.media_type = 'movie'
        and not exists (select 1 from user_title t where t.user_id = ${owner} and t.media_type = i.media_type and t.tmdb_id = i.tmdb_id and t.private)
      order by i.added_at desc`;
    const films = await this.filmsById(items.map((i) => i.tmdb_id));
    return heads.map((h) => {
      const mine = items.filter((i) => i.list_id === h.id).flatMap((i) => films.get(i.tmdb_id) ?? []);
      return { id: h.id, name: h.name, visibility: h.visibility, count: mine.length, films: mine.slice(0, MAX_LIST_FILMS) };
    });
  }

  private async filmsById(ids: number[]): Promise<Map<number, Film>> {
    return new Map((await this.catalog.films([...new Set(ids)])).map((f) => [Number(f.id), f]));
  }

  /** Rows with a tmdb_id become rows with the film; one whose film has gone is dropped. */
  private async withFilms<T>(rows: readonly any[]): Promise<T[]> {
    const films = await this.filmsById(rows.map((r) => r.tmdb_id));
    return rows.flatMap(({ tmdb_id, ...rest }) => {
      const film = films.get(tmdb_id);
      return film ? [{ ...rest, film } as T] : [];
    });
  }

  /**
   * Dated viewings. Your own are complete, private ones marked; someone else's need the viewing rule and their activity switch, and leave out
   * whatever is private (either the title or that one viewing).
   */
  async diary(me: string, owner: string): Promise<DiaryEntry[]> {
    const own = me === owner;
    const rows = await this.sql`
      select w.tmdb_id, (extract(epoch from w.finished_at) * 1000)::bigint as "finishedAt", t.verdict, t.rating, (w.private or coalesce(t.private, false)) as private
      from watch_entry w
      join app_user u on u.id = w.user_id
      left join user_title t on (t.user_id, t.media_type, t.tmdb_id) = (w.user_id, w.media_type, w.tmdb_id)
      where w.user_id = ${owner} and w.media_type = 'movie' and w.finished_at is not null
        and (${own} or (u.share_activity and can_view(${me}, u.id) and not w.private and not coalesce(t.private, false)))
      order by w.finished_at desc limit 60`;
    return this.withFilms<DiaryEntry>(rows);
  }

  /** The one answer to "may this viewer see them watching this now?", for a query over "app_user u" joined to "user_title t". */
  private watchingNow(me: string) {
    return this.sql`u.share_activity and u.show_watching_now and t.media_type = 'movie' and t.status = 'watching' and t.status_expires_at > now()
      and not t.private and can_view(${me}, u.id)`;
  }

  /** The people you follow who are watching something this minute, each with the latest thing they started. */
  async friendsNow(me: string): Promise<WatchingNow[]> {
    const rows = await this.sql`
      select u.handle, u.display_name as name, t.tmdb_id, (extract(epoch from t.status_at) * 1000)::bigint as since
      from user_follow f
      join app_user u on u.id = f.followee_id
      join user_title t on t.user_id = u.id
      where f.follower_id = ${me} and f.status = 'accepted' and ${this.watchingNow(me)}
      order by t.status_at desc limit 50`;
    const latest = rows.filter((r, i) => rows.findIndex((x) => x.handle === r.handle) === i);
    return this.withFilms<WatchingNow>(latest);
  }

  /** What the people you follow finished lately. Built when read; no feed table is needed at this size. */
  async activity(me: string): Promise<Activity[]> {
    const rows = await this.sql`
      select u.handle, u.display_name as name, w.tmdb_id, (extract(epoch from w.finished_at) * 1000)::bigint as "finishedAt", t.verdict, t.rating
      from user_follow f
      join app_user u on u.id = f.followee_id and u.share_activity
      join watch_entry w on w.user_id = u.id and w.media_type = 'movie' and not w.private and w.finished_at is not null
      left join user_title t on (t.user_id, t.media_type, t.tmdb_id) = (w.user_id, w.media_type, w.tmdb_id)
      where f.follower_id = ${me} and f.status = 'accepted' and can_view(${me}, u.id) and not coalesce(t.private, false)
      order by w.finished_at desc limit 50`;
    return this.withFilms<Activity>(rows);
  }

  /** What the people you follow made of one film: those who watched or rated it and have not kept it to themselves. */
  async onTitle(me: string, mediaType: string, tmdbId: number): Promise<FriendOnTitle[]> {
    if (mediaType !== "movie") throw badRequest("Only movies are supported for now");
    const rows = await this.sql`
      select u.handle, u.display_name as name, t.watched, t.verdict, t.rating,
        (select (extract(epoch from max(w.finished_at)) * 1000)::bigint from watch_entry w
          where w.user_id = u.id and w.media_type = t.media_type and w.tmdb_id = t.tmdb_id and not w.private) as "watchedAt"
      from user_follow f
      join app_user u on u.id = f.followee_id and u.share_activity
      join user_title t on t.user_id = u.id and t.media_type = 'movie' and t.tmdb_id = ${tmdbId} and not t.private
        and (t.watched or t.rating is not null or t.verdict is not null)
      where f.follower_id = ${me} and f.status = 'accepted' and can_view(${me}, u.id)
      order by "watchedAt" desc nulls last limit 50`;
    return rows as unknown as FriendOnTitle[];
  }

  /** Follows someone, or asks to when their account wants approval. Asking again changes nothing. */
  async follow(me: string, handle: string): Promise<{ relation: Relation }> {
    const p = await this.find(me, handle);
    if (p.id === me) throw badRequest("That is you");
    const [mine] = await this.sql`select handle from app_user where id = ${me}`;
    if (!mine.handle) throw new HttpError(409, "Pick a handle first, so they can see who is asking");
    if (p.relation !== "none") return { relation: p.relation };
    if (p.requires_approval) {
      const [n] = await this.sql`select count(*)::int as n from user_follow where follower_id = ${me} and status = 'pending'`;
      if (n.n >= MAX_PENDING) throw new HttpError(429, "You have too many requests waiting. Cancel some first");
    }
    const status = p.requires_approval ? "pending" : "accepted";
    await this.sql`insert into user_follow (follower_id, followee_id, status, decided_at) values (${me}, ${p.id}, ${status}, case when ${status === "accepted"} then now() end) on conflict do nothing`;
    return { relation: p.requires_approval ? "requested" : "following" };
  }

  /** Stops following, or takes a request back. */
  async unfollow(me: string, handle: string) {
    const p = await this.find(me, handle);
    await this.sql`delete from user_follow where follower_id = ${me} and followee_id = ${p.id}`;
  }

  private people(me: string, who: "requests" | "followers" | "following") {
    const mine = who === "following" ? this.sql`f.follower_id = ${me} and u.id = f.followee_id` : this.sql`f.followee_id = ${me} and u.id = f.follower_id and f.status = ${who === "requests" ? "pending" : "accepted"}`;
    return this.sql`select ${this.card(me)} from user_follow f join app_user u on ${mine} order by f.created_at desc limit 500` as unknown as Promise<PersonCard[]>;
  }

  requests = (me: string) => this.people(me, "requests");
  followers = (me: string) => this.people(me, "followers");
  /** Everyone the person follows or has asked to; relation says which. */
  following = (me: string) => this.people(me, "following");

  async decide(me: string, handle: string, accept: boolean) {
    const p = await this.find(me, handle);
    const r = accept
      ? await this.sql`update user_follow set status = 'accepted', decided_at = now() where follower_id = ${p.id} and followee_id = ${me} and status = 'pending'`
      : await this.sql`delete from user_follow where follower_id = ${p.id} and followee_id = ${me} and status = 'pending'`;
    if (r.count === 0) throw notFound("No such request");
  }

  async removeFollower(me: string, handle: string) {
    const p = await this.find(me, handle);
    await this.sql`delete from user_follow where follower_id = ${p.id} and followee_id = ${me}`;
  }

  /** Blocking ends following both ways. The other person is not told. */
  async block(me: string, handle: string) {
    const them = await this.target(me, handle);
    await this.sql.begin(async (tx) => {
      await tx`insert into user_block (blocker_id, blocked_id) values (${me}, ${them}) on conflict do nothing`;
      await tx`delete from user_follow where (follower_id = ${me} and followee_id = ${them}) or (follower_id = ${them} and followee_id = ${me})`;
    });
  }

  async unblock(me: string, handle: string) {
    const r = HANDLE.test(handle) ? await this.sql`delete from user_block b using app_user u where b.blocker_id = ${me} and u.id = b.blocked_id and lower(u.handle) = lower(${handle})` : { count: 0 };
    if (r.count === 0) throw notFound("No such person");
  }

  async blocks(me: string): Promise<{ handle: string; name: string | null }[]> {
    return (await this.sql`select u.handle, u.display_name as name from user_block b join app_user u on u.id = b.blocked_id where b.blocker_id = ${me} order by b.created_at desc`) as unknown as { handle: string; name: string | null }[];
  }

  async report(me: string, handle: unknown, reason: unknown, listId: unknown) {
    if (typeof reason !== "string" || !REPORT_REASONS.includes(reason)) throw badRequest(`reason must be one of [${REPORT_REASONS.join(", ")}]`);
    if (listId != null && (typeof listId !== "string" || !UUID.test(listId))) throw badRequest("listId must be a UUID");
    const them = await this.target(me, typeof handle === "string" ? handle : "");
    const [n] = await this.sql`select count(*)::int as n from report where reporter_id = ${me} and created_at > now() - interval '1 day'`;
    if (n.n >= MAX_REPORTS_A_DAY) throw new HttpError(429, "That is a lot of reports for one day. Try again tomorrow");
    const [list] = listId ? await this.sql`select id from user_list where id = ${listId as string} and user_id = ${them}` : [];
    await this.sql`insert into report (reporter_id, target_user_id, list_id, reason) values (${me}, ${them}, ${list?.id ?? null}, ${reason})`;
  }

  /** The person's side of everything social, for "download my data". */
  async export(me: string) {
    return {
      following: await this.following(me),
      followers: await this.followers(me),
      requests: await this.requests(me),
      blocked: await this.blocks(me),
      reports: await this.sql`select u.handle, r.reason, r.created_at::text as at from report r join app_user u on u.id = r.target_user_id where r.reporter_id = ${me} order by r.created_at`,
    };
  }
}
