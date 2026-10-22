# Rolling Now

AI-assisted movie discovery: say what you feel like watching, get real films from a real catalogue, and see where to watch them. Product and architecture: [`SPEC.md`](SPEC.md). Roadmap: [`docs/BACKEND-PLAN.md`](docs/BACKEND-PLAN.md).

| Folder | What |
|---|---|
| `web/` | Next.js app (desktop prototype). See [`web/README.md`](web/README.md). |
| `api/` | Spring Boot 4 + Java 25 API with Flyway migrations. Foundation only (M0): health endpoint and the full schema. |
| `docker-compose.yml` | Local Postgres 16 with pgvector and pg_trgm, on port **5433**. |

## Run the api

```bash
docker compose up -d --wait          # Postgres on localhost:5433
cd api && ./mvnw spring-boot:run     # http://localhost:8080/actuator/health
./mvnw verify                        # tests use Testcontainers, so Docker must be running
```

Needs JDK 25 and Docker. Connection settings can be overridden with `DATABASE_URL`, `DATABASE_USER`, `DATABASE_PASSWORD`.

## Run the web app

```bash
cd web && npm install && npm run dev   # http://localhost:3000
```

CI (`.github/workflows/ci.yml`) lints, type-checks and builds `web`, and runs `./mvnw verify` for `api`.
