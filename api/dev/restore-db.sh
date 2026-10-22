#!/usr/bin/env bash
# Loads the shared catalogue (films, tags, vectors; no user data) from data/catalogue.dump into an EMPTY Postgres that has pgvector.
# Reads DATABASE_URL (jdbc:postgresql://host[:port]/db?sslmode=require), DATABASE_USER and DATABASE_PASSWORD from the environment or api/.env.shared.
# Needs Docker only for the pg_restore client, so nothing to install. Never prints the password.
set -euo pipefail
cd "$(dirname "$0")/../.."
if [ -f api/.env.shared ]; then set -a; . api/.env.shared; set +a; fi
: "${DATABASE_URL:?set DATABASE_URL, DATABASE_USER and DATABASE_PASSWORD (see README, Shared database)}"
: "${DATABASE_USER:?}" "${DATABASE_PASSWORD:?}"
[ -f data/catalogue.dump ] || { echo "data/catalogue.dump is missing. Ask the team for it (it is not in git)."; exit 1; }

target="${DATABASE_URL#jdbc:postgresql://}"; target="${target%%\?*}"
hostport="${target%%/*}"; db="${target#*/}"
host="${hostport%%:*}"; port=5432; [[ "$hostport" == *:* ]] && port="${hostport##*:}"

run() { docker run --rm -e PGPASSWORD="$DATABASE_PASSWORD" -e PGSSLMODE=require -v "$PWD/data:/data:ro" pgvector/pgvector:pg16 "$@"; }
echo "Restoring into $host/$db ..."
run pg_restore --no-owner --no-privileges --exit-on-error -h "$host" -p "$port" -U "$DATABASE_USER" -d "$db" /data/catalogue.dump
run psql -h "$host" -p "$port" -U "$DATABASE_USER" -d "$db" -tAc "select 'films: ' || count(*) from movie union all select 'film vectors: ' || count(*) from movie_embedding"
