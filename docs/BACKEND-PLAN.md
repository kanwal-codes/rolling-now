# Backend start plan (M0 and M1)

> Written while the api was Java (Spring Boot). The api has since been rewritten in TypeScript with the same behaviour; read class names here as the matching files in `api/src`, and see SPEC.md section 14.

Goal: replace the web app's direct TMDB calls and made-up sample data with our own catalogue in Postgres, served by a Spring Boot API. When this is done the web app behaves the same, but every film fact comes from our database. M2 (enrichment) and M3 (Claude chat) build on it. The schema, packages and endpoints are already in SPEC sections 1, 2, 3 and 8; this plan is the order of work and the changes since the spec.

## Decisions to confirm first

| Decision | Recommendation |
|---|---|
| Build tool | Maven with the wrapper (`./mvnw`); one fewer thing to learn than Gradle's DSL. |
| Java / Spring | Java 25 LTS (installed here; the spec said 21), Spring Boot 4.1, Spring Data JDBC or `JdbcClient` over JPA: the queries are mostly SQL and pgvector, and JPA adds little. |
| Local Postgres | `pgvector/pgvector:pg16` via docker-compose. |
| Catalogue size for dev | Ingest ~2,000 films first (a few minutes), the full ~20k only once the pipeline is proven. |
| Web ↔ API | Next.js server code calls the API (server-to-server, no CORS), keeping the sample-data fallback when `API_URL` is unset. |

## M0: foundation (done 2026-10-22)

1. `git init` at the repo root (done in the cleanup), then add `api/` from Spring Initializr: Web, Validation, Actuator, JDBC, Flyway, PostgreSQL driver. Package root `com.rollingnow` (one package per module in SPEC section 1).
2. `docker-compose.yml` with Postgres + pgvector; `application.yml` reading `DATABASE_URL`, `TMDB_READ_TOKEN`.
3. Flyway `V1__init.sql` from SPEC section 2, plus the additions below.
4. A `GET /actuator/health` and one repository test using Testcontainers (real Postgres with pgvector, no mocks).
5. CI (GitHub Actions): `web` lint + typecheck + build; `api` `./mvnw verify`.

Done when `docker compose up -d && ./mvnw spring-boot:run` boots, Flyway applies, and CI is green.

### Schema changes since the spec

- `movie.release_dates jsonb` (per region type/date) so New / Coming soon can query upcoming films without calling TMDB live.
- `movie_provider (movie_id, region, provider_id, kind)` and `provider (id, name, logo_path, display_priority)` for where-to-watch and the "On my services" filter. Refreshed nightly per region (CA, IN, US, GB), with a `synced_at` so the UI can say how fresh it is.
- `person` gets `biography`, `birthday`, `place_of_birth`, `known_for`, filled on demand and cached, for the person page.
- `movie_person.role` keeps cast and director; credits needed on the person page are read from the same table.

Mood tags stay in `movie_tag` (M2). Until then, the API derives `moods` from genres exactly as the web app does today, behind one function so M2 swaps it out.

## M1: ingest and read API (built and verified on live TMDB 2026-10-22; full 20k run pending)

1. **TMDB client** (`ingest`): typed responses, a token-bucket throttle (stay well under TMDB's limits), retry with backoff on 429 and 5xx, never log the token.
2. **`sync-catalogue` job** (CLI runner, SPEC section 3): discover by `hi` and `en`, sliced by release-year ranges to get past the 500-page cap, popularity and vote-count floors. Then one detail call per id with `credits,keywords,release_dates,watch/providers`. Idempotent upserts, resumable (store the last completed slice).
3. **Provider and release refresh** jobs, nightly via `@Scheduled`.
4. **Read API**, shaped to what the web already consumes so the swap is mechanical:

| Endpoint | Replaces in web |
|---|---|
| `GET /api/home` (picks, trending, per-mood rows) | `lib/films.ts: getHome` |
| `GET /api/movies/{id}` (detail, credits, similar, availability) | `lib/detail.ts` |
| `GET /api/movies/search?q&mood&runtimeMax&decade&sort&region&providers&page` | `lib/search.ts` |
| `GET /api/new?region&providers` | `lib/upcoming.ts` |
| `GET /api/people/{id}` | `lib/person.ts` |
| `GET /api/providers?region` | `lib/providers.ts` |

   Text search uses `pg_trgm` on title and person name. `similar` is genre/mood overlap now, pgvector neighbours after M2.
5. **Web switch**: each `src/lib/*.ts` data function calls the API when `API_URL` is set, otherwise keeps today's TMDB-or-sample behaviour. No component changes. Add `openapi-typescript` types generated from springdoc.
6. **Tests**: ingest mapping (golden TMDB JSON fixtures to rows), search filter SQL against Testcontainers, one end-to-end check that `/film/[id]` renders from the API.

Done when: ~20k films ingested, `/search` filters return correct results from Postgres, the web app runs with `API_URL` set and shows no sample data, and TMDB attribution is in the footer.

## Risks and how this plan handles them

- **TMDB terms for storing data:** non-commercial portfolio use is allowed; re-read the current terms before ingesting and again before any public deploy. Images stay hot-linked.
- **Thin Hindi metadata:** measured in M2, not here.
- **Free hosting limits:** decide host for the API before M6 (a non-sleeping option); local-only through M4 is fine.
- **Scope creep:** no auth, enrichment or LLM calls until M1 is done and the web runs on the API.

## Still to do for M1

- Done: `check:tmdb` 9/9, `sync-providers`, dev-sized `sync-catalogue` (`--limit=2500 --min-year=2005 --per-slice=45`, about 3 minutes) and `sync-new`. Real data needed no mapping fixes; it did surface three read-side issues, all fixed: directors TMDB files under Writing, weak "similar" (now same language, then genres, then keywords), and a rating sort that let in films with few votes.
- Run the full ~20k ingest and spot-check coverage of Hindi titles.
- TMDB attribution in the web footer is already shown on film, person and taste pages; confirm placement once data is live.
- `openapi-typescript` types were skipped: the JSON mirrors the web types by construction and is covered by the API tests. Add springdoc if the contract starts to drift.

## First actions, in order

1. You add `TMDB_READ_TOKEN` to `web/.env.local`; I run `npm run check:tmdb` and fix anything the live API contradicts in the current code.
2. Confirm the decisions table above.
3. I scaffold `api/` plus docker-compose and get M0 green.
