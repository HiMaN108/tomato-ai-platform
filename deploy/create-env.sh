#!/bin/sh
# Writes .env.production with random secrets. Only the provider keys are left to fill in.
set -eu
cd "$(dirname "$0")/.."
if [ $# -ne 2 ]; then echo 'Usage: sh deploy/create-env.sh <domain> <admin email>' >&2; exit 1; fi
case "$1" in *[!a-zA-Z0-9.-]*|'') echo 'Give the domain only, for example tomato.example.com' >&2; exit 1 ;; esac
case "$2" in *[!a-zA-Z0-9.@_+-]*) echo 'That email address looks wrong' >&2; exit 1 ;; ?*@?*.?*) ;; *) echo 'That email address looks wrong' >&2; exit 1 ;; esac
if [ -e .env.production ]; then echo '.env.production already exists. Its passwords belong to your database, so it was left alone.' >&2; exit 1; fi

umask 077
secret() { openssl rand -hex 24; }
sed -e "s|^SITE_ADDRESS=.*|SITE_ADDRESS=$1|" \
  -e "s|^PUBLIC_ORIGINS=.*|PUBLIC_ORIGINS=https://$1|" \
  -e "s|^SEED_ADMIN_EMAIL=.*|SEED_ADMIN_EMAIL=$2|" \
  -e "s|^POSTGRES_PASSWORD=.*|POSTGRES_PASSWORD=$(secret)|" \
  -e "s|^TOMATO_DB_PASSWORD=.*|TOMATO_DB_PASSWORD=$(secret)|" \
  -e "s|^REDIS_PASSWORD=.*|REDIS_PASSWORD=$(secret)|" \
  -e "s|^SEED_ADMIN_PASSWORD=.*|SEED_ADMIN_PASSWORD=$(secret)|" \
  -e "s|^SEED_TEAM_PASSWORD=.*|SEED_TEAM_PASSWORD=$(secret)|" \
  -e "s|^MCP_ADMIN_TOKEN=.*|MCP_ADMIN_TOKEN=$(secret)|" \
  .env.production.example > .env.production
echo 'Created .env.production. Add at least two provider keys to it, then follow deploy/README.md.'
