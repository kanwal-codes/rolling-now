#!/usr/bin/env bash
# Loads the shared catalogue (films, tags, vectors; no user data) from data/catalogue.dump into an EMPTY Postgres that has pgvector.
# Reads DATABASE_URL from the environment or api/.env.shared. Either form works: postgresql://user:password@host:port/db?sslmode=require, or
# jdbc:postgresql://host:port/db?sslmode=require with DATABASE_USER and DATABASE_PASSWORD beside it.
# Needs Docker only for the pg_restore client, so nothing to install. Never prints the password.
set -euo pipefail
cd "$(dirname "$0")/../.."
# Read the values instead of sourcing the file: a "$" or "&" in a password must not be run as shell.
if [ -f api/.env.shared ]; then
  for k in DATABASE_URL DATABASE_USER DATABASE_PASSWORD; do
    v="$(sed -n "s/^$k=//p" api/.env.shared | tail -n 1)"
    v="${v%$'\r'}"
    if [[ "$v" == \"*\" || "$v" == \'*\' ]]; then v="${v:1:${#v}-2}"; fi
    if [ -n "$v" ]; then printf -v "$k" '%s' "$v"; fi
  done
fi
: "${DATABASE_URL:?set DATABASE_URL (see README, Shared database)}"
[ -f data/catalogue.dump ] || { echo "data/catalogue.dump is missing. Ask the team for it (it is not in git)."; exit 1; }

url="${DATABASE_URL#jdbc:}"; url="${url#postgresql://}"; url="${url#postgres://}"
user="${DATABASE_USER:-}"; password="${DATABASE_PASSWORD:-}"
if [[ "$url" == *@* ]]; then
  # Split at the LAST "@" (a password may contain one), then undo percent-encoding such as %40.
  creds="${url%@*}"; url="${url##*@}"
  user="${creds%%:*}"
  if [[ "$creds" == *:* ]]; then enc="${creds#*:}"; enc="${enc//\\/\\\\}"; printf -v password '%b' "${enc//\%/\\x}"; fi
fi
: "${user:?no user in DATABASE_URL or DATABASE_USER}" "${password:?no password in DATABASE_URL or DATABASE_PASSWORD}"
target="${url%%\?*}"
hostport="${target%%/*}"; db="${target#*/}"
host="${hostport%%:*}"; port=5432; [[ "$hostport" == *:* ]] && port="${hostport##*:}"

run() { docker run --rm -e PGPASSWORD="$password" -e PGSSLMODE=require -v "$PWD/data:/data:ro" pgvector/pgvector:pg16 "$@"; }
echo "Restoring into $host/$db ..."
run pg_restore --no-owner --no-privileges --exit-on-error -h "$host" -p "$port" -U "$user" -d "$db" /data/catalogue.dump
run psql -h "$host" -p "$port" -U "$user" -d "$db" -tAc "select 'films: ' || count(*) from movie union all select 'film vectors: ' || count(*) from movie_embedding"
