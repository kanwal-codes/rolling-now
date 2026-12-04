# Social features: design (draft, 2026-12-03)

Build steps 1 to 3 and the code for step 0 are written (migrations V12 to V15), not yet applied to the live database or deployed. Steps 4 onward are design only. Revised 2026-12-03 after checking it against the code. It replaces the "Follow model", "Friends" and "Tables to add" parts of [VISION.md](VISION.md).

## 1. What it does

- Every person has a profile with a unique handle.
- Following a person is **approval-based** by default, like a private Instagram account.
- Friends see your playlists and what you watched or are watching, within your privacy settings.
- You can also follow actors, directors, studios, franchises and series (no approval needed).

**Assumption to confirm:** "option to turn it off" is read as two separate switches: you can turn approval off (anyone signed in may follow), and you can turn activity sharing off entirely. A third switch, "show what I'm watching now", is off until you turn it on.

## 2. Architecture

Nothing new to host. The social features follow the same path as the rest of the app.

```mermaid
flowchart LR
  B[Browser] --> W[Next.js server<br/>login in HTTP-only cookie]
  W -->|token| A[API: Hono<br/>privacy rules live here]
  A --> P[(Supabase Postgres)]
  S[Supabase Auth] --- W
  C[Nightly job] --> A
  T[TMDB] --> A
```

The browser never reads the database. All tables stay locked to Supabase's public API; only our API reads them.

## 3. How the tables connect

```mermaid
erDiagram
  app_user ||--o{ user_follow : "follower / followed"
  app_user ||--o{ user_block : blocks
  app_user ||--o{ entity_follow : follows
  app_user ||--o{ user_title : "has state for"
  app_user ||--o{ watch_entry : "viewing diary"
  app_user ||--o{ user_list : owns
  app_user ||--o{ notification : receives
  user_list ||--o{ user_list_item : contains
  movie ||--o{ user_title : "media_type movie"
  series ||--o{ user_title : "media_type tv"
  series ||--o{ episode : has
  episode ||--o{ watch_entry : "watched as"
  movie ||--o{ movie_person : credits
  person ||--o{ movie_person : in
  movie ||--o{ movie_company : "made by"
  company ||--o{ movie_company : makes
  franchise ||--o{ franchise_member : groups
```

`user_title`, `user_list_item` and `watch_entry` point at a title by `(media_type, tmdb_id)`, so the database can't enforce that link. The API checks the title exists, as it does today.

## 4. Tables

### Already there, extended

| Table | Today | Add |
|---|---|---|
| `app_user` | id (= Supabase user id), email, display_name, region, languages, settings, preferences | `handle` text, nullable (existing users have none until they claim one), unique index on `lower(handle)`, `bio` text, `requires_approval` bool default true, `share_activity` bool default true, `show_watching_now` bool default false |
| `user_title` | (user, media_type, tmdb_id) PK, saved, watched, verdict, rating, remind, watched_at. `media_type` already allows `tv`, but the API rejects it | `status` text null (`watching`, `paused`, `dropped`), `status_at`, `status_expires_at`, `private` bool default false |
| `user_list` (your playlists) | id, user_id, name, share_token | `visibility` text default `private` (`private`, `followers`, `public`) |
| `user_list_item` | (list, media_type, tmdb_id), added_at. Already allows series | nothing |
| `interaction` | taste events, `movie_id` only (references `movie`) | nothing yet: series reactions record no events at first. When series should shape taste: `series_id`, `movie_id` nullable, check that exactly one is set |
| `movie_person` | role is `cast` or `director` | allow `writer`, `producer`, `composer` |

`saved` already means "planned" and `watched` means "finished", so `status` only covers the states in between.

**`private` and `status` count as something set.** Today `setTitle` deletes a `user_title` row once nothing is set (`isEmpty` in `title-rules.ts`). A row that only says "watching" must survive that, and so must a private one, or the flag is lost and any diary entries left behind (episodes especially) become visible.

### New: people

| Table | Columns | Keys and rules |
|---|---|---|
| `user_follow` | follower_id, followee_id, status (`pending`, `accepted`), created_at, decided_at | PK (follower_id, followee_id). Both reference `app_user` on delete cascade. Cannot follow yourself. Index (followee_id, status) |
| `user_block` | blocker_id, blocked_id, created_at | PK both. Blocking deletes follows in both directions |
| `report` | id, reporter_id, target_user_id, list_id null, reason, created_at, handled_at | reporter set null if their account is deleted |
| `notification` | id, user_id, kind, actor_id null, media_type null, tmdb_id null, dedupe_key null, created_at, read_at | Index (user_id, created_at desc). Unique (user_id, dedupe_key): nightly alerts set a key naming the film or episode, so the job can't repeat one |

### New: watching

| Table | Columns | Keys and rules |
|---|---|---|
| `series` | id (TMDB), title, overview, first_air_date, show_status, original_language, genres[], poster_path, backdrop_path, popularity, vote_average, vote_count, synced_at | PK id |
| `episode` | id (TMDB), series_id, season_number, episode_number, name, air_date, runtime | unique (series_id, season_number, episode_number). Fetched when someone first adds the series. No separate season table |
| `series_tag`, `series_embedding`, `series_provider` | same shape as the movie versions. Embeddings are built from the mood tags, so tagging comes first | only for series we choose to enrich |
| `series_person` | series_id, person_id, role | so following a person also surfaces their series |
| `watch_entry` | id, user_id, media_type, tmdb_id, episode_id null, finished_at null, private bool | One row per viewing; rewatches are extra rows. Empty `finished_at` means the date is unknown (imports, bulk marking). `episode_id` gets its foreign key when `episode` arrives. For an episode, `media_type` is `tv`, `tmdb_id` is the **series** id and `episode_id` names the episode, so it joins to `user_title`. Index (user_id, finished_at desc) |

View counts and "currently hooked on" are **worked out from `watch_entry`**, never stored.

Diary rules:

- For a film, `setTitle` writes an entry when `watched` goes from false to true. The migration backfills one entry per watched film from `watched_at`.
- A series' own Seen flag writes no entry; series entries are per episode.
- Un-marking Seen on a film deletes its entries, and asks first if there are several. Undo must send the old date back, so the title endpoint accepts `watchedAt` (today the server stamps `now()`).
- Imports and "mark season seen" leave `finished_at` empty, so they don't flood friends' feeds or look like a binge. The feed groups a series' episodes into one row.

### New: following things

| Table | Columns | Keys and rules |
|---|---|---|
| `entity_follow` | user_id, kind (`person`, `company`, `franchise`, `series`), entity_id, notify bool, created_at | PK (user_id, kind, entity_id). No approval |
| `company`, `movie_company` | id, name, logo_path; (movie_id, company_id) | filled by the ingest from TMDB (`production_companies` is already in the film response) |
| `franchise`, `franchise_member` | id, name; (franchise_id, media_type, tmdb_id) | edited by us, for universes like Marvel or DC |

## 5. The one privacy rule

The API connects as the database owner, so database row security does not protect users from each other. Every read of another person's data must go through **one shared rule**:

> A viewer sees an item if it is their own, **or** all of these are true: the item is not private; the owner shares activity; neither has blocked the other; and the viewer is an accepted follower, or the owner does not require approval.

The block and follow half lives in the database, so every query calls the same thing:

```sql
create function is_blocked(a uuid, b uuid) returns boolean language sql stable as $$
  select exists (select 1 from user_block where (blocker_id, blocked_id) in ((a, b), (b, a)))
$$;

create function can_view(viewer uuid, owner uuid) returns boolean language sql stable as $$
  select viewer = owner or (not is_blocked(viewer, owner) and exists (
    select 1 from app_user u where u.id = owner and (not u.requires_approval or exists (
      select 1 from user_follow where follower_id = viewer and followee_id = owner and status = 'accepted'))))
$$;
```

Activity is `can_view` plus `share_activity`. Playlists follow `visibility` (below). Private items are filtered in each query.

- **Two private flags:** `user_title.private` hides a whole film or series; `watch_entry.private` hides one viewing. An item is hidden if either is set.
- Playlists use `visibility` instead of the activity switch: `followers` needs `can_view`, `public` needs only `not is_blocked`. A title marked private is hidden inside any list shown to others.
- An existing share link still opens its list whatever the `visibility`, because making the link was a deliberate act. It never shows private titles.
- A block removes follows both ways **and refuses new requests**. A blocked person cannot look up the account: they get the same 404 as for a handle that doesn't exist.
- A stranger looking at an account that requires approval sees only handle, name and bio.
- "Watching now" also needs `show_watching_now`.
- Turning approval off accepts pending requests. Turning it back on keeps existing followers.
- Friends are found by handle, never by email. Email is never sent to another user.

Two existing reads must change when `private` arrives:

- `sharedList` (`user/service.ts`) must leave out private titles.
- `crowdFavourites` (`personalize/store.ts`) counts everyone's reactions and needs only two people, so among friends it can hint at who loved what. It must skip private titles and people who have turned sharing off.

## 6. The main joins

Friends watching right now (`:me` is the viewer):

```sql
select u.handle, t.media_type, t.tmdb_id, t.status_at
from user_follow f
join app_user u   on u.id = f.followee_id
join user_title t on t.user_id = u.id
where f.follower_id = :me and f.status = 'accepted' and can_view(:me, u.id)
  and u.share_activity and u.show_watching_now and not t.private
  and t.status = 'watching' and t.status_expires_at > now();
```

Friends' recent activity (built when read; no separate feed table needed at this size). "Watching *Dark*, S2 E4" comes from the latest episode entry:

```sql
select u.handle, w.media_type, w.tmdb_id, w.episode_id, w.finished_at, t.verdict
from user_follow f
join app_user u    on u.id = f.followee_id and u.share_activity
join watch_entry w on w.user_id = u.id and not w.private
left join user_title t on (t.user_id, t.media_type, t.tmdb_id) = (w.user_id, w.media_type, w.tmdb_id)
where f.follower_id = :me and f.status = 'accepted' and can_view(:me, u.id)
  and w.finished_at is not null and not coalesce(t.private, false)
order by w.finished_at desc limit 50;
```

What a friend is hooked on (after the privacy check passes):

```sql
select e.series_id, count(*) as episodes, max(w.finished_at) as last_watched
from watch_entry w
join episode e on e.id = w.episode_id
left join user_title t on (t.user_id, t.media_type, t.tmdb_id) = (w.user_id, 'tv', e.series_id)
where w.user_id = :friend and not w.private and not coalesce(t.private, false)
  and w.finished_at > now() - interval '14 days'
group by e.series_id order by episodes desc, last_watched desc;
```

My next episode:

```sql
select e.* from episode e
where e.series_id = :series and e.season_number > 0 and e.air_date <= current_date
  and not exists (select 1 from watch_entry w where w.user_id = :me and w.episode_id = e.id)
order by e.season_number, e.episode_number limit 1;
```

New films from people I follow (series use the same join through `series_person`):

```sql
select distinct m.id, m.title, m.release_date, p.name
from entity_follow f
join person p        on p.id = f.entity_id
join movie_person mp on mp.person_id = p.id
join movie m         on m.id = mp.movie_id
where f.user_id = :me and f.kind = 'person' and m.release_date > current_date - 30
order by m.release_date desc;
```

Taste match between two friends: the cosine similarity of their `user_taste.taste_vector`, shown only if the privacy rule passes and both have enough reactions. The stored vector includes private titles, so either compute a second one without them or say so on screen.

## 7. API additions

| Area | Endpoints |
|---|---|
| Profile | `PATCH /api/me` (handle, bio, three switches), `GET /api/users/{handle}`, `GET /api/users/search?q=` |
| Follow | `POST` / `DELETE /api/users/{handle}/follow`, `GET /api/me/follow-requests`, `POST /api/me/follow-requests/{handle}/accept` or `/decline`, `DELETE /api/me/followers/{handle}` |
| Safety | `POST` / `DELETE /api/users/{handle}/block`, `POST /api/reports` |
| Friends | `GET /api/me/friends/now`, `GET /api/me/friends/activity` |
| Watching | `PUT /api/me/titles/{type}/{id}` (adds status, private, `watchedAt`; allows `tv`), `POST` / `DELETE /api/me/watches` |
| Series | `GET /api/series/{id}`, `GET /api/series/{id}/episodes` |
| Follow things | `PUT` / `DELETE /api/me/follows/{kind}/{id}`, `GET /api/me/follows/new` |

- These are the first routes that name another user. Today only `/api/me` requires sign-in, so `/api/users/*` and `/api/reports` need it too.
- Register `/api/users/search` before `/api/users/{handle}`, and reserve `search` and similar words as handles.
- Cap pending follow requests per person.
- Put the social code in its own `api/src/social/` service instead of growing `user/service.ts`.
- On the web, save the handle, bio and switches with direct server actions. The background library sync swallows failures, so "handle taken" would vanish.

## 8. "Live" status, honestly

- Streaming services tell us nothing. "Watching" is set by the person with a control on the film page. There is no Play button to hook: the "Where to watch" tiles are not links.
- "Watching now" **expires**: runtime plus three hours for a film, with a fixed default when the runtime is unknown. Expiry only ends "now"; it never clears `status`. When a film has expired, ask "Did you finish it?"
- First version: the friends strip reloads when the page is opened or refocused, and about once a minute while the tab is visible. It goes through a Next.js route handler like `app/api/ask`, because a polling server action would queue behind saves.
- Supabase Realtime could push updates instantly, but the browser would then have to talk to Supabase directly, which means writing row security policies for these tables and exposing a login token to browser code. Not worth it for a group of friends.

## 9. Safety and housekeeping

- Each new migration must turn on row security for its own tables (`alter table ... enable row level security`). The earlier lock-down only covered tables that existed then.
- Block and report ship in the same step as following.
- "Delete my account" and "Export my data" must cover every new table (foreign keys cascade on delete).
  - `DELETE /api/me` removes the Supabase sign-in first, using `SUPABASE_SECRET_KEY` (api only), then the rows and the person's chat messages. Without the key it refuses and removes nothing.
  - An access token stays valid for up to an hour, so the id is kept in `deleted_account` and such a token is refused.
  - Settings asks for the password before deleting; "Download my data" includes the account's export when signed in.
- Friends can't sign up until an email (SMTP) provider is set up in Supabase.
- Vercel doesn't run migrations: apply them with `DATABASE_URL` set to the live database before deploying code that needs them (`npm run migrate` reads `api/.env.shared`, so check where that points). `main.ts` and `cli.ts` also migrate on every start, so any local run with live credentials applies new migrations.
- Add new catalogue tables (`series`, `company`, `franchise`) to `resetDb` in `api/test/fixtures.ts`.

Setup only the owner can do, in this order:

1. Supabase, Authentication: add an SMTP provider, and check the Site URL and redirect URLs point at the live web app.
2. Supabase, API keys: create a secret key and add it as `SUPABASE_SECRET_KEY` to the **api** project on Vercel only. Keep it out of local env files.
3. Apply migrations V12 to V15 to the live database (`cd api && npm run migrate`, after checking `api/.env.shared` points at the live project). This must come before deploying: without V15 every signed-in request fails.
4. Deploy the api, then the web app.
5. Check on the live site: sign up a throwaway address, confirm it from the email, delete the account in Settings, and check it cannot sign in.

## 10. Size

The database is 259 MB of the free 500 MB. Social rows are tiny for a group of friends. Series are the real cost: a film's embedding with its index takes about 16 KB, so 3,000 series would add roughly 50 MB, plus their other details. Episodes are only fetched for series someone adds.

## 11. What existing code has to change

| Change | Touches |
|---|---|
| New title fields (`private`, `status`, `watchedAt`) | `title-rules.ts` (`State`, `FIELDS`, `apply`, `isEmpty`); `user/service.ts` (`setTitle`, `state`, `library`, `importLocal`, `export`); the title route's reply in `app.ts`; web `sync-types.ts` (`TitleState`), `library.ts` (`Entry` and the "nothing left" check), `sync-provider.tsx` (`titleOf`, `applyServer`), `sync-actions.ts` (`pushTitle`) |
| Series | The browser library is keyed by the bare TMDB id, so film 1399 and series 1399 would collide: use keys like `tv:1399`. `pushTitle` hardcodes `movie`, and `sync-actions.ts` accepts digits only. In `user/service.ts`, `requireMovie` rejects `tv`, and `library`, `lists`, `sharedList` and `addToList` filter or insert `movie` only, so a saved series would vanish at the next sign-in. `setTitle` must skip the `interaction` insert for `tv`: that column references `movie`, so the save would fail or be recorded against the film with the same id. New TMDB TV calls in `ingest/tmdb.ts` |
| Crew roles | The person page query in `catalog/catalog.ts` would label a writer or producer "Actor". Decide per query whether the new roles count in the other person filters: `catalog.ts` (related films, search), `personalize/pool.ts`, `chat/retrieval.ts` |
| Back-filling films | New roles and companies need every stored film re-fetched. The full sync only walks English and Hindi discovery, so this needs a small job over the stored ids |
| Nightly job | It only fetches new, upcoming, popular and trending films, so a followed person's film may never arrive: also fetch followed people's credits, and new episodes of followed or watched series. Run these before tagging, since the time budget is limited |

## 12. Build order

| Step | Builds | Done when |
|---|---|---|
| 0 | SMTP in Supabase; real account deletion; export and delete buttons that call the API | A friend can sign up, and a deleted account cannot sign in again |
| 1 | Handle, profile, privacy switches, follow requests, block, report | One test table covers owner, stranger, pending, follower and blocked against both switches |
| 2 | Playlist visibility, `private` titles, `watch_entry` for films, friends' activity | A private title shows nowhere to others: feed, lists, share link, crowd favourites |
| 3 | Watching status and "watching now" | An expired status leaves the strip but stays in the person's own library |
| 4 | Series and episodes, "next episode", "hooked on" | A film and a series with the same id live side by side |
| 5 | Follow actors, studios, franchises, series (ingest changes) | A followed person's new film appears after a nightly run |
| 6 | Notifications and taste match | Running the nightly job twice creates no duplicate alerts |

## Open questions

- Is the reading of "turn it off" in section 1 right?
- With approval off, a `followers` playlist is visible to anyone signed in (that is what `can_view` does). Fine, as long as the switch says so?
- How many series should be searchable by feeling at first? Suggested: none, until series tracking gets used; then the 3,000 most popular.
