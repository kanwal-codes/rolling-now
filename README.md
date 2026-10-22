# Rolling Now

AI-assisted movie discovery: say what you feel like watching, get real films from a real catalogue, and see where to watch them. Product and architecture: [`SPEC.md`](SPEC.md). Roadmap: [`docs/BACKEND-PLAN.md`](docs/BACKEND-PLAN.md).

| Folder | What |
|---|---|
| `web/` | Next.js app (desktop prototype). See [`web/README.md`](web/README.md). |
| `api/` | Spring Boot 4 + Java 25: Flyway schema, TMDB ingest jobs, and the read API the web app can use (M0 and M1). |
| `docker-compose.yml` | Local Postgres 16 with pgvector and pg_trgm, on port **5433**. |

## Run the api

```bash
docker compose up -d --wait          # Postgres on localhost:5433
cd api && ./mvnw spring-boot:run     # http://localhost:8080/actuator/health
./mvnw verify                        # tests use Testcontainers, so Docker must be running
```

Needs JDK 25 and Docker. Connection settings can be overridden with `DATABASE_URL`, `DATABASE_USER`, `DATABASE_PASSWORD`.

### Fill the catalogue

Needs a TMDB read access token in the environment (`export TMDB_READ_TOKEN=...`). Jobs run from the command line and exit:

```bash
cd api
./mvnw -q -DskipTests package
JAR=target/api-0.0.1-SNAPSHOT.jar
java -jar $JAR --job=sync-providers --spring.main.web-application-type=none
java -jar $JAR --job=sync-catalogue --limit=2000 --min-year=2015 --spring.main.web-application-type=none   # dev-sized
java -jar $JAR --job=sync-new --spring.main.web-application-type=none
```

`sync-catalogue` options: `--limit` (films per run), `--min-year`, `--per-slice` (cap per language and year), `--min-votes-en`, `--min-votes-hi`, `--force`. Runs are idempotent and resumable: films synced in the last 7 days are skipped. Omit `--limit` and `--min-year` for the full ~20k run (about 15 minutes at the default 25 requests/second). Set `rollingnow.ingest.schedule.enabled=true` to refresh new releases and providers nightly.

No token yet? (Not needed once you have run the ingest; the seed rows use ids 9001 to 9006 and 90010 to 90032, so delete them before mixing with real data.) `docker compose exec -T db psql -U rollingnow -d rollingnow < api/dev/seed.sql` loads six public-domain sample films so the web app can run against the api.

### Enrich the catalogue (tags and embeddings)

Needs `ANTHROPIC_API_KEY` and `OPENAI_API_KEY` (and `CEREBRAS_API_KEY` for the pilot comparison) in the environment. Load them from `web/.env.local` without printing them: `set -a; . web/.env.local; set +a`.

```bash
java -jar $JAR --job=pilot-tags --n=100 --out=/tmp/pilot.json --spring.main.web-application-type=none   # compare providers on a stratified sample, nothing stored
java -jar $JAR --job=tag-movies --provider=anthropic --concurrency=16 --spring.main.web-application-type=none   # mood and theme tags for every film
java -jar $JAR --job=embed-movies --spring.main.web-application-type=none                                        # embeddings for tagged films
java -jar $JAR --job=eval-chat --golden=eval/golden.json --out=/tmp/eval-chat.json --spring.main.web-application-type=none   # run the golden chat questions
```

Tagging uses Claude Haiku 5.5 (about 1,500 input tokens and 140 output tokens per film, so the whole catalogue costs a few dollars). Films that fail (usually rate limits) are simply picked up by the next run. Hand-reviewed tags (`movie_tag.reviewed`) are never overwritten.

### Chat

`POST /api/chat` with `{message, criteria?, excludeIds?}` returns `{criteria, reply, results[{film, reasons, explanation, moods}], clarification, notes}`. Claude turns the message into structured criteria; the catalogue and plain ranking code choose the films; Claude only phrases one sentence per film from the supplied facts, with a template fallback. `POST /api/chat/search` re-runs edited criteria without the model parsing anything.

`POST /api/chat/stream` is the conversational guide the Ask page uses. Body: `{messages: [{role, text}], person: {region, languages, services, library: [{id, saved, watched, verdict, rating, at}]}, excludeIds}`. It streams server-sent events: `text` (pieces of the reply), `cards` (films with a one-sentence reason for this person, plus where they stream), `criteria` (what was searched), `suggestions` (next things to say), `error`, `done`. Claude Haiku decides each turn whether to chat, answer a question about a film, ask, or search, through four tools (`search_movies`, `movie_details`, `show_movies`, `suggest_replies`); every film it names comes from the catalogue, ranked by the same plain code as `/api/chat` with a taste term built from `person.library` (watched and rated films are never offered again). When the request carries a login token, the guide uses what the database holds about that person (everything they saved, watched and rated on any device, their country and services, their taste with muted preferences left out) instead of what the browser sent, so recommendations follow the account across devices. The web app reaches it through `web/src/app/api/ask/route.ts` (which forwards the cookie's token); if the api or the key is missing it falls back to `/api/chat`, then to the offline keyword engine. Daily limits per client and in total are in `application.yml` (`rollingnow.chat`). `GET /api/movies/vibe?q=` returns the films nearest to a free-text feeling.

### Accounts

Accounts are ours: email and password, stored in the api's Postgres (`app_user`, passwords only as bcrypt hashes). The api signs a login token (HS256, 30 days) with `AUTH_SECRET` (32+ random characters; set it in the api's environment, and without it sign-up and sign-in answer 503). The web app has `/sign-in` and `/sign-up`, keeps the token in an HTTP-only cookie (`rn_session`) and forwards it to the api from the server; the browser never sees it. Accounts need `API_URL`; without it everything stays in the browser. `POST /api/auth/register` and `POST /api/auth/login` take `{email, password, name?}` and answer `{token, user}`; guessing is limited to 8 wrong passwords per address and email per 15 minutes. There is no email verification or password reset yet (both need an email service).

### Accounts (needs sign-in configured)

When signed in, the web app keeps the browser library, lists and settings in sync with the api (local-first: changes apply instantly and are pushed in the background). Signing out clears the device only.

`/api/me/**` requires the bearer token from sign-in (without `AUTH_SECRET` every `/api/me` call answers 401). `GET /api/me/session` says who the token belongs to. Endpoints: `GET/PATCH /api/me` (profile, country, languages, services, settings), `GET /api/me/library`, `PUT /api/me/titles/movie/{id}` (partial update of saved, watched, verdict, rating, remind), lists under `/api/me/lists`, `POST /api/me/import` (merge what the browser had; never overwrites), `GET /api/me/export`, `POST /api/me/reset-taste`, `DELETE /api/me`. Every request is scoped to the token's user.

### Personalisation

`GET /api/feed?languages=hi,en` is the editorial feed for visitors. Signed in, `GET /api/me/feed` returns personalised sections (after five positive signals) followed by editorial ones, each with a reason. `GET /api/me/taste` shows what was learned and how sure we are; `PUT`/`DELETE /api/me/taste/muted?key=genres:Horror` ignores or restores one inferred preference. Taste is recomputed on every reaction (`PUT /api/me/titles/...`).

### Read API

`GET /api/home`, `/api/movies/{id}`, `/api/movies/search?q&mood&runtimeMax&decade&sort&region&providers`, `/api/new?region&providers`, `/api/people/{id}`, `/api/providers?region`. The JSON mirrors `web/src/lib/types.ts`.

To make the web app use it, set `API_URL=http://localhost:8080` in `web/.env.local`. If the api is down or has no data for a request, the web app falls back to TMDB directly or the sample films.

## Shared database (for the team)

The films, their AI tags and their vectors (`movie_embedding`, pgvector) are a Postgres database, not files in git. For a team, keep one hosted Postgres with pgvector (Neon works on the free plan) and have everyone point the api at it:

```
# api/.env.shared  (git-ignored; get the values from whoever created the database, never commit them)
DATABASE_URL=jdbc:postgresql://<host>/<db>?sslmode=require
DATABASE_USER=<user>
DATABASE_PASSWORD=<password>
```

Run the api against it with `set -a; . web/.env.local; . api/.env.shared; set +a; java -jar api/target/api-0.0.1-SNAPSHOT.jar`.

One person loads it once into an empty database: put the shared `data/catalogue.dump` (about 77 MB, films, tags and vectors, no user data; kept out of git, share it by link) in `data/`, then run `api/dev/restore-db.sh`. Flyway then sees the migrations as already applied. Do experiments (re-tagging, re-embedding, schema changes) on your own local Docker database, not on the shared one.

## Run the web app

```bash
cd web && npm install && npm run dev   # http://localhost:3000
```

CI (`.github/workflows/ci.yml`) lints, type-checks and builds `web`, and runs `./mvnw verify` for `api`.
