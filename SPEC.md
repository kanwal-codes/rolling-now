# Rolling Now — v1 Spec

AI movie discovery: say what you feel like watching, get real movies from a real catalogue, and a homepage that learns your taste.
Status: draft 2 · 2026-10-22 · web prototype built on sample data; backend (M0 onward) not started. See section 14.

## 0. Locked decisions

| Topic | Decision |
|---|---|
| Purpose | Portfolio / learning. Non-commercial TMDb terms, free tiers, no monetization. |
| v1 scope | Everything through the personalized homepage feed (chat → feedback/learning → feed). Where-to-watch (stream / free / rent / buy by country) is in, using TMDB watch-provider data powered by JustWatch, with attribution. |
| Catalogue | ~20k movies, original language `hi` + `en`, popularity/vote-count filtered. |
| AI | Claude API (intent, tagging, explanations) + OpenAI `text-embedding-3-small` (1536-dim) → pgvector. |
| Stack | Next.js (App Router, TS, Tailwind) · TypeScript API on Node 24 (Hono, `postgres`, `jose`) modular monolith · Postgres + pgvector + pg_trgm · plain SQL migrations. One language across web and api. |
| Auth | Supabase Auth (email and password; it sends the confirmation and reset emails). The web app holds the login in HTTP-only cookies; the api verifies the Supabase token against the project's published keys (`jose`). Chat/search/detail work signed-out. |
| Hosting | Vercel (web) · Fly.io or Railway (api, Docker) · Supabase (Postgres with pgvector, and Auth). |
| Not in v1 | Redis, microservices, group sessions, Wikidata, native mobile app, reviews and other social features. Desktop web is built first; responsive and mobile layouts come after M4. |

Principle that never changes: **the LLM translates language to structured criteria and phrases explanations. The catalogue is the source of truth for every movie fact. Ranking is plain code with no LLM in it.**

## 1. Repo layout

```
rolling-now/
  web/                 Next.js app
  api/                 TypeScript app (SQL migrations in migrations/, source in src/, tests in test/)
  docker-compose.yml   local postgres (pgvector/pgvector:pg16)
  SPEC.md
```

`api` packages (one module per responsibility, no cross-imports except via the listed arrows):

```
catalog      movies, people, genres (entities + repos)
ingest       TMDb client + sync jobs                 → catalog
enrich       Claude tagging + embedding jobs         → catalog
intent       NL → Criteria (Claude)                  (no DB access)
retrieval    hard filters + vector search            → catalog
ranking      PURE functions: score(candidate, criteria, taste) → no LLM, no DB
profile      interactions → user_taste updates       → catalog
feed         section generators                      → retrieval, ranking, profile
chat         orchestrates intent → retrieval → ranking → explain
web          controllers, security, rate limiting
```

## 2. Data model (migration V1)

```sql
create extension if not exists vector;
create extension if not exists pg_trgm;

create table movie (
  id int primary key,                       -- TMDb id
  title text not null, original_title text,
  overview text, tagline text,
  release_date date, runtime int,
  original_language text not null,          -- 'hi' | 'en'
  popularity real, vote_average real, vote_count int,
  poster_path text, backdrop_path text,
  genres text[] not null default '{}',
  keywords text[] not null default '{}',
  certifications jsonb not null default '{}',  -- {"IN":"UA","US":"PG-13","CA":"PG"} from TMDb release_dates
  synced_at timestamptz not null default now()
);
create index on movie using gin (title gin_trgm_ops);
create index on movie (original_language, release_date desc);

create table person (id int primary key, name text not null, profile_path text);
create index on person using gin (name gin_trgm_ops);
create table movie_person (
  movie_id int references movie on delete cascade,
  person_id int references person,
  role text not null check (role in ('cast','director')),
  billing smallint,                         -- top 10 cast only; all directors
  primary key (movie_id, person_id, role)
);

create table movie_tag (                    -- our enrichment layer; null field = unknown
  movie_id int primary key references movie on delete cascade,
  moods text[], energy smallint, emotional_intensity smallint, pacing text,
  romance_level smallint, humor text[], suspense smallint, ending text,
  contexts text[], summary text,            -- 1-sentence vibe, used in the embedding input
  confidence real not null,                 -- 0..1 overall
  source text not null,                     -- 'llm' | 'human'
  model text, prompt_version text,
  reviewed boolean not null default false, updated_at timestamptz not null default now()
);

create table movie_embedding (
  movie_id int primary key references movie on delete cascade,
  embedding vector(1536) not null, input_hash text not null   -- re-embed only when input changes
);
create index on movie_embedding using hnsw (embedding vector_cosine_ops);

create table app_user (
  id uuid primary key default gen_random_uuid(),
  email text,                                  -- id is the Supabase user id (V5, V6)
  languages text[] not null default '{}',   -- from onboarding
  created_at timestamptz not null default now()
);

create table interaction (
  id bigserial primary key,
  user_id uuid not null references app_user on delete cascade,
  movie_id int not null references movie,
  type text not null,                       -- see §6 table
  value smallint,                           -- rating 1..5 only
  source text not null,                     -- 'chat' | 'feed' | 'detail' | 'onboarding'
  created_at timestamptz not null default now()
);
create index on interaction (user_id, created_at desc);

create table user_taste (
  user_id uuid primary key references app_user on delete cascade,
  profile jsonb not null,                   -- §6 shape
  taste_vector vector(1536),
  n_events int not null default 0,
  updated_at timestamptz not null default now()
);

create table chat_log (                     -- eval + debugging; purge rows > 30 days (scheduled job)
  id bigserial primary key,
  user_id uuid references app_user on delete set null,
  message text not null, criteria jsonb not null, result_ids int[] not null,
  created_at timestamptz not null default now()
);
```

Anything stored per user cascades on `DELETE /api/me`. There are no impression events in v1; clicks are a weak signal and the brief already says not to trust them.

## 3. Ingestion (TMDb)

1. `ingest sync-catalogue`: `discover/movie` with `with_original_language` = `hi` / `en`, `vote_count.gte` thresholds, sliced by release-year ranges (discover caps at 500 pages × 20 results per query, so slice to reach ~20k). **Run a count-only pass first and tune thresholds to land near 20k** (expect `hi` to need a much lower vote floor than `en`).
2. For each id: one call to `/movie/{id}?append_to_response=credits,keywords,release_dates`. Store top-10 cast + directors, keywords, certifications for IN/US/CA. Throttle to a conservative request rate and retry with backoff on 429.
3. Nightly job: refresh `popularity/vote_*` for catalogue, add new releases (last 90 days) in `hi`/`en`, re-fetch anything older than 30 days.
4. Images: hot-link TMDb's CDN. Don't copy them.
5. Required: TMDb attribution text + logo in the footer ("This product uses the TMDB API but is not endorsed or certified by TMDB."). Re-check current terms before launch; non-commercial terms cover this project only while it stays non-commercial.

Content suitability (family night) comes from `certifications`, **never from the LLM**.

## 4. Enrichment layer (mood and thematic tags)

### 4.1 Controlled vocabulary (so retrieval can filter on it)

| Field | Values |
|---|---|
| `moods` (1–4) | relaxing, uplifting, heartwarming, funny, whimsical, nostalgic, romantic, inspiring, thought-provoking, melancholic, tense, adrenaline, eerie, dark |
| `energy` | 1 (calm) – 3 (high) |
| `emotional_intensity` | 1 (light) – 5 (devastating) |
| `pacing` | slow, moderate, fast |
| `romance_level` | 0 none · 1 subtle · 2 subplot · 3 central |
| `humor` | dry, slapstick, situational, dark (array, empty = none) |
| `suspense` | 0–3 |
| `ending` | happy, bittersweet, tragic, open, **unknown** |
| `contexts` | solo, date_night, friends, family, late_night |
| `summary` | one sentence, plain words, describes the feel |

### 4.2 Tagging job

- Model: Claude Haiku 5.5 (`claude-haiku-5-5`); move up to Sonnet 5.5 only if the hand-check in §10 fails. Use tool use with a JSON schema whose enums are the table above, so output can't leave the vocabulary.
- Input: title, year, language, genres, keywords, tagline, overview. Nothing else.
- Rules in the prompt: use `null`/`unknown` when the input doesn't support a field; do not guess endings from genre; give an overall `confidence`.
- Many `hi` titles have thin overviews, so confidence will be lower there. That is expected: ranking multiplies tag matches by confidence (§5), so thin data is down-weighted rather than trusted.
- Prompt injection: overviews are untrusted text, but the output is enum-constrained, so the blast radius is a wrong tag, not an action.
- Budget: run on 100 movies first, read 30 by hand, then do the full run. Measure token cost from the 100-movie run before committing to 20k. Store `model` + `prompt_version` so reruns are targeted.

### 4.3 Embeddings

Input string = `title (year). genres. keywords. tagline. overview. summary. moods.`. Store `input_hash`; re-embed only on change. Embeddings power vibe queries ("a warm hug after a terrible day") and taste vectors.

## 5. Chat (conversational discovery)

### 5.1 Flow

```
user message + previous Criteria (client sends it back; server is stateless)
  → intent.parse (Claude, tool use → Criteria JSON)
  → resolve people / titles against DB (pg_trgm), not by the LLM
  → retrieval: SQL hard filters → top 200 by vector similarity of vibe_text (or popularity if no vibe)
  → ranking.score + diversity re-rank → top 10
  → explain (one batched Claude call, grounded; see 5.4)
  → response
```

### 5.2 Criteria schema

```json
{
  "intent_type": "search | surprise | similar_to | refine | clarify",
  "hard": {
    "languages": ["hi"], "genres_include": [], "genres_exclude": [],
    "runtime_min": null, "runtime_max": 120,
    "year_min": null, "year_max": null,
    "certification_max": null,
    "people": ["Ryan Gosling"], "exclude_ids": []
  },
  "soft": {
    "moods": ["relaxing"], "energy_max": 2, "emotional_intensity_max": 2,
    "romance_level_min": 2, "humor": [], "suspense_max": null,
    "ending": "happy", "context": "late_night",
    "vibe_text": "gentle, feel-good romance for a tired evening"
  },
  "avoid_text": "depressing, tragic",
  "similar_to_title": null,
  "novelty": "low | medium | high",
  "clarification": null
}
```

Rules:
- `hard` fields are strict filters. `soft` fields are scored, never filtered (avoids empty result sets). `avoid_text` maps to `genres_exclude` + `ending != tragic` + `emotional_intensity_max` where possible.
- **Refine**: send the previous Criteria plus the new message; Claude returns the *full* new Criteria. "Something newer" → set `year_min`; "I've already watched that" → client posts a `watched` interaction for the last result and adds the id to `exclude_ids`.
- **Surprise me**: no hard filters except the user's languages; `novelty=high`; quality floor; sample from the top 30 with weights instead of returning a fixed top 10.
- **"Like the ones I usually enjoy"**: `intent_type=similar_to` with no title → use the user's `taste_vector` as the query vector. Signed-out → ask which movie to start from.
- **Clarify only when**: no hard filter, no soft attribute, not surprise. Ask at most one question, then show a "popular right now" set with mood chips.
- **Session mood stays out of the profile.** Criteria live only in the client and `chat_log`; they never write to `user_taste`. Only feedback events do.

### 5.3 Ranking (`ranking` package, pure and unit-tested)

Each term is in [0,1]. Weights are config, not code.

```
score = 0.30·semantic + 0.25·tag_match + 0.25·taste + 0.15·quality + 0.05·novelty − penalties
```

| Term | Definition |
|---|---|
| semantic | cosine similarity to `vibe_text` embedding, min-max normalised across the candidate set |
| tag_match | Σ weight(attr)·satisfied(attr) / Σ weight(attr) over requested soft attrs, **× tag confidence**; unknown tag = 0.5 neutral, not a miss |
| taste | 0.5·cosine(candidate, taste_vector) + 0.5·mean affinity of candidate's features (§6). Multiplied by profile confidence. Signed-out or low confidence: weight redistributed proportionally to the other terms |
| quality | Bayesian average: `(v/(v+m))·R + (m/(v+m))·C` with prior `m=500`, `C`=catalogue mean rating, normalised |
| novelty | `novelty=high`: bonus for being outside the user's top-3 genres and below median popularity. `low`: 0 |
| penalties | −0.2 if cosine to any disliked movie > 0.85. **Hard exclude**: watched, disliked, not_interested, `exclude_ids` |

After scoring: MMR re-rank (λ=0.7) on embeddings; max 2 per franchise (shared collection or title prefix) and 4 per primary genre.

### 5.4 Explanations

- The ranker emits `reasons[]` per movie as facts, e.g. `["Hindi", "112 min ≤ 120", "mood: relaxing (conf 0.8)", "similar to Barfi!"]`.
- One Claude call gets only the top 8 movies' metadata + `reasons[]` and returns one sentence each. Instruction: use only the supplied facts; no claims that the user will love it.
- Post-check: every returned id must be in the candidate list; on any failure fall back to a template sentence built from `reasons[]`.
- Latency target: ~3–4 s end-to-end (two Claude calls + DB). Streaming the explanations is the first optimisation if it feels slow.

### 5.5 Feedback chips on every result

| Button | Event | Effect |
|---|---|---|
| Loved it | `love` | profile +1.0 |
| Not for me | `dislike` | profile −0.8 (movie-specific, see §6) |
| Not right now | none stored | adds id to this session's `exclude_ids`; **no profile change** |
| + Watchlist / ✓ Watched | `watchlist_add` / `watched` | +0.3 / 0 (excluded from future results) |

## 6. Preference learning

### 6.1 Event weights

| Event | Weight | Notes |
|---|---|---|
| `love`, `favorite` | +1.0 | explicit, half-life 365 d |
| `rate` 5/4/3/2/1 | +1.0 / +0.6 / 0 / −0.6 / −1.0 | explicit |
| `like` (thumbs up) | +0.6 | explicit |
| `more_like_this` | +0.8 | explicit |
| `watchlist_add` | +0.3 | |
| `open` (detail page) | +0.05 | implicit, half-life 90 d |
| `dislike`, `not_interested` | −0.8 / −0.5 | explicit; see 6.3 |
| `watched` | 0 | exclusion only |

### 6.2 Profile shape (`user_taste.profile`)

```json
{
  "languages":  {"hi": {"affinity": 0.82, "confidence": 0.7}, "en": {...}},
  "genres":     {"romance": {"affinity": 0.85, "confidence": 0.8}},
  "moods":      {"relaxing": {...}},
  "decades":    {"2010s": {...}},
  "people":     {"<tmdb id>": {...}},
  "runtime":    {"median": 118, "confidence": 0.4},
  "ending":     {"happy": {...}},
  "discovery":  "balanced"
}
```

Per feature: `affinity = 0.5 + 0.5·(Σ w·decay) / (Σ |w·decay| + k)` with `k = 5` pseudo-observations pulling toward neutral, and `confidence = n_eff / (n_eff + k)`. So one click barely moves anything, and 20 positive comedies move comedy a lot. `taste_vector` = weighted mean embedding of the last 50 positively-weighted movies.

### 6.3 Dislikes are movie-specific first

A dislike updates feature affinities at **0.5× weight**, and it always adds a hard exclusion + a "disliked neighbours" penalty for that movie (§5.3). A genre only drops meaningfully after repeated dislikes, which the shrinkage handles on its own.

### 6.4 Update mechanics

Recompute that user's profile synchronously on each event (`interaction` rows for one user are small). Add a queue only if a single recompute exceeds ~100 ms.

### 6.5 Cold start (onboarding)

1. Pick languages (Hindi / English / both).
2. Show 12 diverse popular posters in those languages (spread across mood/genre clusters); tap Love / Skip.
3. The feed's personalised sections unlock at ≥5 positive events. Until then the homepage shows editorial sections ("Popular in Hindi", "Highly rated rom-coms", etc.) and a prompt to try chat.

## 7. Homepage feed

Computed live per request (a handful of pgvector queries); add a cache only when p95 > 500 ms. Show max 6 sections; a movie appears in at most one section (dedupe top-down). Every section has a "Why am I seeing this?" popover using the generator's reason string.

| Order | Section | Eligibility | Generator |
|---|---|---|---|
| 1 | In the Mood For | a chat in the last 7 days | last Criteria's soft attrs, ranker with taste weight; header "Still in the mood for something relaxing?" |
| 2 | For Your Taste | ≥5 positive events | taste-only rank (taste_vector + feature affinity), quality floor |
| 3 | Because You Liked *{title}* | a love/like in the last 30 d | kNN on that movie's embedding; pick the most recent, up to 2 rows |
| 4 | Your Kind of *{genre}* | top genre confidence ≥ 0.5 | genre filter + top liked mood tags |
| 5 | Something Different | ≥15 events | outside top-3 genres, quality high, matches liked moods or language |
| 6 | Hidden Gems | ≥10 events | `vote_count` in the lower band (e.g. 300–3000), `vote_average` ≥ 7, taste-ranked |
| – | New for You | always, if space | released in the last 90 d in the user's languages, taste-ranked |
| – | Continue Exploring | recent detail views | kNN around the last 5 opened movies |

Signed-out users get the editorial sections only.

## 8. Pages and API

### 8.1 Pages (Next.js)

`/` feed (or onboarding if new) · `/discover` chat + suggested prompts + optional filter sidebar · `/search` structured filters (language, genre, year, runtime, rating) · `/movie/[id]` detail + similar + feedback buttons · `/profile` taste (user-confirmed vs inferred; edit, remove, reset) · `/onboarding`.

### 8.2 REST (Hono)

| Method | Path | Auth |
|---|---|---|
| GET | `/api/movies/search?q&lang&genre&yearMin&yearMax&runtimeMax&page` | public |
| GET | `/api/movies/{id}` , `/api/movies/{id}/similar` | public |
| POST | `/api/chat` `{message, criteria?, excludeIds?}` → `{criteria, results[{movie, reasons[], explanation}], clarification?}` | public, rate limited |
| GET | `/api/feed` | optional (editorial if anon) |
| POST | `/api/onboarding` `{languages, picks[]}` | user |
| POST | `/api/feedback` `{movieId, type, value?, source}` | user |
| GET / PATCH | `/api/me/profile` (PATCH = confirm/remove a preference) | user |
| POST | `/api/me/reset` (clears interactions + taste) | user |
| DELETE | `/api/me` | user |

Ingest/enrich jobs run as CLI jobs (`npm run job -- tag-movies`) and an optional nightly timer (`INGEST_SCHEDULE=true`). They are not HTTP endpoints.

### 8.3 Limits

Chat rate limit: 20 messages/day anonymous (per IP), 60/day signed in, via in-memory counters (`ponytail:` single instance; move to DB/Redis if you scale out). Set a hard monthly spend cap in the Anthropic and OpenAI consoles.

## 9. Privacy

- Collect only: interactions, languages, chat text (30-day retention in `chat_log`).
- Mood requests never become profile data. No inference about mental health or other sensitive traits. The profile page shows exactly what's stored and lets the user edit it.
- Reset and account delete are real deletes (cascade).
- Privacy-friendly analytics only (e.g. Vercel Web Analytics); product metrics come from the `interaction` and `chat_log` tables.

## 10. Evaluation (build it with the feature, not after)

1. **Golden queries**: 40 hand-written queries (the examples in the brief, plus edge cases such as "nothing too sad", "surprise me", person queries, 90 minutes). For each, grade the top 10 results as good / okay / bad. Re-run after any ranking or prompt change. Metric: share of good results in the top 10.
2. **Intent parse accuracy**: the same 40 queries with expected Criteria; compare field by field.
3. **Tag accuracy**: hand-check 100 random movies; target ≥80% agreement per attribute (excluding `unknown`). Lower-confidence tags that disagree go through the `reviewed`/`human` override.
4. **Personalisation lift (offline)**: 4 synthetic personas (e.g. "Hindi feel-good rom-com", "English tense thrillers"); replay scripted events and assert the target genre/mood share of the feed's top 20 rises and the unrelated share falls.
5. **Product metrics** (from DB): positive-feedback rate, refinement rate per session, save rate, repeat usage, genre/language/decade diversity of feed, catalogue coverage by language.
6. **Unit tests**: `ranking` and `profile` math with fixed inputs, so weights can be tuned without calling an LLM.

## 11. Build order (roughly 6 solo full-time weeks; double for evenings and weekends)

| # | Deliverable | Done when |
|---|---|---|
| M0 | Repo, docker-compose, migration V1, CI build | `docker compose up` + both apps boot |
| M1 | TMDb ingest ~20k, search API, `/search`, `/movie/[id]` | structured filters work reliably; attribution in the footer |
| M2 | Enrichment + embeddings (pilot 100 → full) | tag accuracy ≥80% on the hand-check; vector search returns sensible neighbours |
| M3 | Chat: intent, retrieval, ranking, explanations, refine | ≥70% good on golden queries; scoring unit tests green |
| M4 | Accounts (email and password), feedback chips, watchlist, profile page, taste updates | feedback visibly changes later results; reset/delete work |
| M5 | Onboarding + feed with all sections | persona lift test passes; feed p95 < 500 ms |
| M6 | Eval harness polish, rate limits, deploy, README with demo | public URL; limits and spend caps set |

## 12. Design language

Supersedes the earlier "colour grade" system. The reference is the Google TV home screen, adapted to what this product needs. Built and running in `web/`.

- **Look:** dark tinted off-black ground (`#0c0c0f`), one accent (white), real film artwork leads. Outfit (weights 200 to 600) for everything, large light-weight headlines. No gradients on text, glow blobs, bounce easing or decorative icons.
- **Navigation:** one floating glass pill, centred: Discover, New, Ask, Library, then a search icon. Search expands the whole pill into a search bar with a cross to close. Logo left; a profile avatar right opens a small menu (profile, your taste, taste profile, my services, settings). The header is clear at the top of a page and takes a dark backing once scrolled; it hides while a film is open. Under 768 px the pill gives way to a bottom tab bar (Discover, New, Ask, Library, Search), and the top bar (logo, Sign in, Sign up) slides away on scroll down and returns on scroll up. A footer carries the TMDB and JustWatch attribution.
- **Discover:** "What do you feel like watching?" with an input (opens Ask with the text) and Search chips over a rotating backdrop; For you and New on your services when they apply; Top 10 with outlined numbers; Because you opened (kept in the browser only); a bento of big releases; In theatres with country chips; New on streaming with service chips; Coming soon with day countdowns; round moods over a mosaic; award winners (the newest Oscar ceremony, most Oscars, Hindi winners) as wide cards with large numbers; one full-width highly rated film; Popular in Hindi; Explore; a join band for visitors. Neighbouring sections do not share a shape. Plan: [docs/GUEST-HOME.md](docs/GUEST-HOME.md).
- **Film page:** clicking a thumbnail dives into the film (shared-element transition to full screen). Behind the words the header image melts into a soft, deeper blur of its own colours with eased fades, so white text reads on any picture and no edge shows, over a blurred ambient backdrop. A film with awards says so in one line under the tagline, which opens the full list. Sections: Where to watch, Cast (linked to person pages), How it feels, details, More like this. Actions: watchlist, add to a list, watched with a four-step verdict (Not for me, Fine, Worth it, Unforgettable), loved, not for me.
- **Other screens:** Ask (chat left, results right), Search (filters incl. On my services), Library (Watchlist, Lists, Reminders, Loved, Watched, Taste), New (new on my services, in theatres, coming soon with reminders), My services, Person, Taste profile (shareable by link; the link carries the summary, nothing is stored), Welcome (onboarding: country, services, films, what to skip, account), Profile, Settings, 404 and error pages.
- **Motion:** shared-element dive, crossfades, a pill-to-search-bar morph, short fades. Reduced motion is respected and can be forced in Settings.
- **Rules:** nothing hover-only, visible focus rings, one filled button per view (selected tabs, selected chips and date tags do not count; the header Sign up goes back to an outline while the join band is on screen), TMDB score only (no IMDb or Rotten Tomatoes), JustWatch attribution wherever availability is shown, sample-data notices when running without a TMDB token.
- **Pages (current routes):** `/` · `/new` · `/ask` · `/search` · `/library` · `/film/[id]` · `/person/[id]` · `/services` · `/taste` · `/welcome` · `/profile` · `/settings` · `/preferences` (stated likes and dislikes; feeds the ranker, the feed and Ask).

## 13. Open items and known risks

- **TMDb coverage of `hi` titles**: thin overviews and fewer keywords mean lower tag confidence. Measure in M2; if bad, add a second prompt pass using the model's own knowledge of well-known films, labelled `source=llm_knowledge` with capped confidence.
- **Enrichment cost and drift**: estimate from the 100-movie pilot; pin `prompt_version`; never silently re-tag human-reviewed rows.
- **Feed quality at low data**: gated by event counts in §7, with editorial fallback. Don't ship a "For Your Taste" row built on 2 clicks.
- **Two deployables**: JVM memory on free hosting tiers and cold starts after sleep. Pick a host that doesn't sleep the API, or accept a first-request delay.
- **Release data for "New for You"** relies on TMDb release dates, which can be wrong or missing for new `hi` titles. Treat as best-effort.
- **Streaming availability** comes from TMDB's watch-provider endpoint (powered by JustWatch). Attribution is required and the data can be stale or missing for a region; the UI states the country and never promises a title is on a service beyond that data.

## 14. Build status (2026-10-22)

| Milestone | Status |
|---|---|
| M0 repo, docker-compose, migrations, CI | Done 2026-10-22. `api/` boots against docker-compose Postgres (pgvector, pg_trgm), migration V1 applies, `/actuator/health` is UP, 4 Testcontainers tests pass, CI workflow in `.github/workflows/ci.yml`. |
| M1 ingest, search API, `/search`, film page | Built and tested against recorded-shape fixtures (19 tests): TMDB client with throttle and retry, ingest jobs (catalogue, new releases, providers), read API (home, film, search, new, person, providers), web switch via `API_URL` with fallback. Verified live 2026-10-22: `npm run check:tmdb` passes (9 of 9 endpoints) and a dev-sized ingest stored 1,940 films (en and hi, 2005 onward) with 8k people, 47k provider offers and 8.7k release dates; the web app ran end to end on it. Full ~20k ingest still to do. |
| M2 enrichment and embeddings | Done 2026-10-22. Pilot: Claude Haiku 5.5 vs Cerebras gpt-oss-120b on 100 stratified films; 30 hand-checked, Haiku about 25 right and 5 partly right, none wrong; Cerebras over-tagged and was overconfident on thin overviews. All 11,056 films with an overview are tagged and all 11,061 films are embedded (text-embedding-3-small, no title in the embedded text). Vibe search returns sensible neighbours. |
| M3 chat | Built 2026-10-22: Claude intent to structured criteria, hard-filter retrieval with vector candidates, pure ranker with MMR and diversity caps, grounded explanations with template fallback, daily limits, Cerebras fallback when Claude is unavailable. Golden set of 30 questions: 29 satisfy every hard constraint, about 27 judged good on a hand read (bar: 70%). Re-run with Claude Haiku 5.5 as the primary model after credit was restored: 29 of 30 hard-constraint pass again, richer criteria and more specific explanations, about 4.7 s per answer (Cerebras fallback: about 1.1 s). Ask page wired to it; the keyword engine remains as the offline fallback. |
| M4 accounts, feedback, profile | Backend built 2026-10-22: JWT resource server (Supabase tokens; set `SUPABASE_URL`), `/api/me` profile and settings, library (save, watched, verdict, rating, reminder), lists, first-sign-in import of browser data, export, reset taste, delete account, interaction events recorded on every change. 16 tests. Web wired 2026-10-22: sign-in, sign-up, forgot and reset password pages (Supabase Auth), local-first sync (library, lists, settings and profile diff-pushed through server actions with the user's token; first sign-in imports the browser's data; sign-out clears the device only). Verified end to end with a real sign-up. Without `API_URL` the app stays browser-only. |
| M5 onboarding and feed | Backend built 2026-10-22: taste model (affinity and confidence per language, genre, mood, decade, director, with shrinkage, decay and a taste vector), stored per user on every reaction; feed with Picked for you, Because you loved X, More of a genre, New for you, Hidden gems, Something different, then editorial sections; unlocks at 5 positive signals; watched and passed films never shown; taste summary with mute and unmute. 25 tests. Web: signed-in Discover shows personalised rows (`ForYou`) from `/api/me/feed`, refreshed after each reaction; below 5 positive signals it shows a nudge. Still to do: onboarding that feeds the taste model (languages, moods) and a taste editor for mute. |
| Port to TypeScript | Done 2026-10-22. The Java/Spring api was rewritten in TypeScript (Hono, `postgres`, `jose`, the Anthropic TypeScript SDK) with the same HTTP contract, so the web app did not change. The SQL migrations moved over unchanged and a database that Flyway already migrated is recognised. Checked three ways: the 113 tests (the 105 Java tests ported, plus new ones), a side-by-side run of both apis on the real 11k-film database (home, film, search, new, people, providers, feed, chat search: identical ids, order and reasons), and a real Supabase login against a local Supabase. |
| M6 eval, limits, deploy | Not started. |

Next: M1, see `docs/BACKEND-PLAN.md`.
