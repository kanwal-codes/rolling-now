# Rolling Now

AI-assisted movie discovery: say what you feel like watching, get real films from a real catalogue, and see where to watch them. Product and architecture: [`SPEC.md`](SPEC.md). Roadmap: [`docs/BACKEND-PLAN.md`](docs/BACKEND-PLAN.md).

| Folder | What |
|---|---|
| `web/` | Next.js app (desktop prototype). See [`web/README.md`](web/README.md). |
| `api/` | TypeScript on Node 24 (Hono, `postgres`): SQL migrations, TMDB ingest jobs, the chat guide and the read and account API the web app uses. |
| `docker-compose.yml` | Local Postgres 16 with pgvector and pg_trgm, on port **5433**. |

## Run the api

```bash
docker compose up -d --wait          # Postgres on localhost:5433
cd api && npm install && npm run dev # http://localhost:8080/health (also /actuator/health); applies the migrations on start
npm test                             # tests start a throwaway pgvector Postgres with Testcontainers, so Docker must be running
```

Needs Node 24 and Docker. Node runs the TypeScript directly, so there is no build step. Settings come from the environment: `DATABASE_URL` (a `postgres://` URL, or the older `jdbc:postgresql://` form with `DATABASE_USER` and `DATABASE_PASSWORD`; the default is the docker-compose database), `PORT`, `TMDB_READ_TOKEN`, `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `CEREBRAS_API_KEY`, `SUPABASE_URL`, `SUPABASE_SECRET_KEY`, `CHAT_PER_CLIENT_PER_DAY`, `CHAT_TOTAL_PER_DAY`, `CHAT_SEARCHES_PER_DAY` (paid web searches, 100), `CHAT_PROXY_SECRET` (a long random value set on both the api and the web app, so the daily limit counts each visitor rather than the web app). `npm run dev` also reads `web/.env.local` and `api/.env` when they exist. The SQL files in `api/migrations` are applied in order the first time the api (or a job) connects; a database that the old Java api migrated with Flyway is recognised, so nothing runs twice.

### Fill the catalogue

Needs a TMDB read access token in the environment (`export TMDB_READ_TOKEN=...`, or it is in `web/.env.local`). Jobs run from the command line and exit:

```bash
cd api
npm run job -- sync-providers
npm run job -- sync-catalogue --limit=2000 --min-year=2015   # dev-sized
npm run job -- sync-new
```

`sync-catalogue` options: `--limit` (films per run), `--min-year`, `--per-slice` (cap per language and year), `--min-votes-en`, `--min-votes-hi`, `--force`. Runs are idempotent and resumable: films synced in the last 7 days are skipped. Omit `--limit` and `--min-year` for the full ~20k run (about 15 minutes at the default 25 requests/second). Set `INGEST_SCHEDULE=true` on one instance to refresh new releases and providers nightly at 03:00.

No token yet? (Not needed once you have run the ingest; the seed rows use ids 9001 to 9006 and 90010 to 90032, so delete them before mixing with real data.) `docker compose exec -T db psql -U rollingnow -d rollingnow < api/dev/seed.sql` loads six public-domain sample films so the web app can run against the api (start the api once first so the tables exist).

### Enrich the catalogue (tags and embeddings)

Needs `ANTHROPIC_API_KEY` and `OPENAI_API_KEY` (and `CEREBRAS_API_KEY` for the pilot comparison) in the environment; `npm run job` reads them from `web/.env.local`.

```bash
npm run job -- pilot-tags --n=100 --out=/tmp/pilot.json   # compare providers on a stratified sample, nothing stored
npm run job -- tag-movies --provider=anthropic --concurrency=16   # mood and theme tags for every film
npm run job -- embed-movies                                       # embeddings for tagged films
npm run job -- eval-ask --out=/tmp/eval-ask.json                                 # the guide the Ask page uses, over eval/golden.json, ask.json and scope.json (real model, costs a few cents)
npm run job -- eval-chat --golden=eval/golden.json --out=/tmp/eval-chat.json   # the one-shot backup, on the golden chat questions
```

Tagging uses Claude Haiku 5.5 (about 1,500 input tokens and 140 output tokens per film, so the whole catalogue costs a few dollars). Films that fail (usually rate limits) are simply picked up by the next run. Hand-reviewed tags (`movie_tag.reviewed`) are never overwritten.

### Awards

TMDB has no awards, so they come from a committed file, `api/src/catalog/awards.json`: how many Oscars each film won and was nominated for (Wikipedia's list of Academy Award-winning films), plus category names and BAFTA, Golden Globe, Filmfare, National Film Award and Cannes wins (Wikidata, which has gaps, so those are named and never counted). Rebuild it after a ceremony, check the diff, and deploy the api. It only reads the database, to learn which films exist (every Oscar winner is included either way; other awards only for films in that database):

```bash
cd api && DATABASE_URL=postgres://... npm run awards   # about half an hour; writes nothing unless every request succeeded
```

### Chat

`POST /api/chat` with `{message, criteria?, excludeIds?}` returns `{criteria, reply, results[{film, reasons, explanation, moods}], clarification, notes}`. Claude turns the message into structured criteria; the catalogue and plain ranking code choose the films; Claude only phrases one sentence per film from the supplied facts, with a template fallback. `POST /api/chat/search` re-runs edited criteria without the model parsing anything.

`POST /api/chat/stream` is the conversational guide the Ask page uses. Body: `{messages: [{role, text, films?}], person: {region, languages, services, preferences, library: [{id, saved, watched, verdict, rating, at}]}, excludeIds}`. It streams server-sent events: `text` (pieces of the reply), `cards` (films with a one-sentence reason for this person, plus where they stream), `criteria` (what was searched), `suggestions` (next things to say), `error`, `done`. Claude Haiku decides each turn whether to chat, answer a question about a film, ask, or search, through four tools (`search_movies`, `movie_details`, `show_movies`, `suggest_replies`); every film it names comes from the catalogue, ranked by the same plain code as `/api/chat` with a taste term built from `person.library` (watched and rated films are never offered again). When the request carries a login token, the guide uses what the database holds about that person (everything they saved, watched and rated on any device, their country and services, their taste with muted preferences left out) instead of what the browser sent, so recommendations follow the account across devices. The web app reaches it through `web/src/app/api/ask/route.ts` (which forwards the cookie's token); if the api or the key is missing it falls back to `/api/chat`, then to the offline keyword engine. Daily limits per person and in total are the `CHAT_PER_CLIENT_PER_DAY` and `CHAT_TOTAL_PER_DAY` settings, counted in the database. If Claude fails, the same stream answers the one-shot way. What people type is dropped after 30 days, and at once on a taste reset or account deletion; a conversation that sounds like someone in distress is never stored (`sensitive` in `chat/guard.ts`). Where Claude cannot answer (an outage, no key, the daily limit), a first-person message of distress gets a fixed reply with crisis lines instead of films (`inDistress`; the web app keeps a copy in `web/src/lib/distress.ts` for when the api cannot be reached). `GET /api/movies/vibe?q=` returns the films nearest to a free-text feeling.

### Accounts

Accounts use Supabase Auth (email and password). Supabase keeps the emails and passwords and sends the confirmation and password-reset emails; the api never sees a password. The web app has `/sign-in`, `/sign-up`, `/forgot-password` and `/reset-password`, talks to Supabase from the server, and keeps the login in two HTTP-only cookies (`rn_access`, `rn_refresh`; the access token lasts an hour and is renewed from the refresh token). It forwards the access token to the api, which checks its signature against the project's published keys (`SUPABASE_URL` in the api's environment; without it every `/api/me` call answers 401; `http://localhost` is accepted for a local Supabase). A person's id in `app_user` is their Supabase user id, created the first time their token is seen. The web app needs `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` (Supabase project settings, API; the publishable key is meant to be public) as well as `API_URL`; without them everything stays in the browser. In the Supabase dashboard, Authentication, URL Configuration: set the Site URL to where the web app runs and add `<site>/**` to the redirect URLs so confirmation and reset links come back to it. Supabase's built-in email sender only delivers to your own team and is rate limited; add your own SMTP (Authentication, SMTP) before real users sign up. Deleting an account removes the Supabase sign-in too, which needs `SUPABASE_SECRET_KEY` (a secret key, `sb_secret_...`, from Supabase project settings, API keys) in the api's environment only. It opens the whole project: never give it to the web app, and leave it out of local env files (`npm run dev` reads `web/.env.local`), or deleting a test account here deletes a real sign-in. Without it, deleting an account is refused and nothing is removed.

### Accounts (needs sign-in configured)

When signed in, the web app keeps the browser library, lists and settings in sync with the api (local-first: changes apply instantly and are pushed in the background). Signing out clears the device only.

`/api/me/**` requires the Supabase access token from sign-in. `GET /api/me/session` says who the token belongs to. Endpoints: `GET/PATCH /api/me` (profile, country, languages, services, settings), `GET /api/me/library`, `PUT /api/me/titles/movie/{id}` (partial update of saved, watched, verdict, rating, remind), lists under `/api/me/lists`, `POST /api/me/import` (merge what the browser had; never overwrites), `GET /api/me/export`, `POST /api/me/reset-taste`, `DELETE /api/me`. Every request is scoped to the token's user.

### Personalisation

Two kinds of signal. Taste is learned from reactions (below). **Preferences** are what a person says outright: genres to skip or favour, an earliest year, countries, favourite actors and directors, a rating and length cap, "only on my services". They live in `app_user.preferences` (jsonb, migration V9) for accounts and in the browser for visitors, are edited at `/preferences` (also a step in the welcome tour), and act in three places: hard filters (skipped genres, year, rating, length) in the chat search and the feed; a ranking boost (`chat/ranker.ts`, weight 0.2) for liked genres, countries and people; and extra home rows ("With Tom Hanks", "More comedy for you", "From United Kingdom"). What someone asks for in a message always wins over a standing preference. `GET /api/preferences/options` lists the genres and countries to offer, `GET /api/people/search?q=` finds people, and `POST /api/feed` builds the "Made for you" rows for a visitor from `{preferences, languages, seen}`. Signed in, preferences ride along with `PATCH /api/me` (`preferences`).


`GET /api/feed?languages=hi,en` is the editorial feed for visitors. Signed in, `GET /api/me/feed` returns personalised sections (after five positive signals) followed by editorial ones, each with a reason. `GET /api/me/taste` shows what was learned and how sure we are; `PUT`/`DELETE /api/me/taste/muted?key=genres:Horror` ignores or restores one inferred preference. Taste is recomputed on every reaction (`PUT /api/me/titles/...`).

### Read API

`GET /api/home`, `/api/movies/{id}`, `/api/movies/search?q&mood&runtimeMax&decade&sort&region&providers`, `/api/new?region&providers`, `/api/people/{id}`, `/api/providers?region`. The JSON mirrors `web/src/lib/types.ts`.

To make the web app use it, set `API_URL=http://localhost:8080` in `web/.env.local`. If the api is down or has no data for a request, the web app falls back to TMDB directly or the sample films.

## Shared database (for the team)

The films, their AI tags and their vectors (`movie_embedding`, pgvector) are a Postgres database, not files in git, and so are the accounts' app data (library, lists, taste). The team shares one Supabase project: Postgres, Auth and the rest in one place. In the Supabase dashboard, Connect, copy the **Session pooler** details (host like `aws-0-<region>.pooler.supabase.com`, port 5432, user `postgres.<project-ref>`; the password is the project's database password, Project Settings, Database). Put them in `api/.env.shared` (git-ignored; see `api/.env.example`) and run the api against it:

```
cd api && npm run shared      # reads web/.env.local and api/.env.shared
```

One person loads it once into the empty project: enable the extensions in `public` (`create extension vector with schema public; create extension pg_trgm with schema public;`), put the shared `data/catalogue.dump` (about 77 MB: films, tags and vectors, no user data; kept out of git, share it by link) in `data/`, then run `api/dev/restore-db.sh`. The api's migrations then apply the rest (V7 turns on row level security for every table, so Supabase's automatic public REST API cannot read any of it; only the api, connecting as the database owner, can). Do experiments (re-tagging, re-embedding, schema changes) on your own local Docker database, not on the shared one.

## Deploy (Vercel + Supabase)

Both halves run on Vercel and share the Supabase project.

- **api** (Vercel project `rolling-now-api`, folder `api/`): `cd api && vercel deploy --prod`. `vercel.json` bundles `src/index.ts` into one function with esbuild (so Vercel does not compile the TypeScript itself) and routes `/api/*` and `/health` to it. Environment variables: `DATABASE_URL` (Supabase **transaction pooler**, port 6543), `SUPABASE_URL`, `SUPABASE_SECRET_KEY`, `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `CEREBRAS_API_KEY`, `TMDB_READ_TOKEN`. The api does not run migrations on Vercel: after adding a file to `api/migrations`, run `cd api && npm run migrate` (it uses `api/.env.shared`) before deploying. Since `V15`, every signed-in request fails until that migration is applied.
- **web** (Vercel project `rolling-now`, root directory `web`): `vercel deploy --prod` from the repo root. Environment variables: `API_URL` (the api's address), `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `TMDB_READ_TOKEN`. A first-time visitor's country comes from the `x-vercel-ip-country` header Vercel adds (`/api/region`); on any other host, or outside the countries covered, it stays Canada until changed.
- **Supabase dashboard, Authentication, URL Configuration**: set the Site URL to the web address and add `<web address>/**` to the redirect URLs, or the confirmation and password-reset emails link to the wrong place.

## Run the web app

```bash
cd web && npm install && npm run dev   # http://localhost:3000
```

CI (`.github/workflows/ci.yml`) lints, type-checks and builds `web`, and type-checks and tests `api` (Docker is available on the runner for the Testcontainers database).
