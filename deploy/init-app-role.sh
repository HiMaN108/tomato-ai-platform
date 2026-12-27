#!/bin/sh
set -eu
# Executed once by the Postgres image on an empty volume. Keep the DDL owner out of the API.
case "$TOMATO_DB_PASSWORD" in
  ''|*[!a-zA-Z0-9_-]*) echo 'Use a URL-safe TOMATO_DB_PASSWORD' >&2; exit 1 ;;
esac
if [ "${#TOMATO_DB_PASSWORD}" -lt 32 ]; then echo 'TOMATO_DB_PASSWORD must be at least 32 characters' >&2; exit 1; fi
psql --set ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" <<'SQL'
\getenv runtime_password TOMATO_DB_PASSWORD
CREATE ROLE tomato_runtime LOGIN PASSWORD :'runtime_password' NOSUPERUSER NOCREATEDB NOCREATEROLE;
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
SQL
