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

### Read API

`GET /api/home`, `/api/movies/{id}`, `/api/movies/search?q&mood&runtimeMax&decade&sort&region&providers`, `/api/new?region&providers`, `/api/people/{id}`, `/api/providers?region`. The JSON mirrors `web/src/lib/types.ts`.

To make the web app use it, set `API_URL=http://localhost:8080` in `web/.env.local`. If the api is down or has no data for a request, the web app falls back to TMDB directly or the sample films.

## Run the web app

```bash
cd web && npm install && npm run dev   # http://localhost:3000
```

CI (`.github/workflows/ci.yml`) lints, type-checks and builds `web`, and runs `./mvnw verify` for `api`.
