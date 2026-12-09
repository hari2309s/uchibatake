#!/usr/bin/env bash
# Applies every migration to a fresh database and tests the server's rules (supabase/tests/rules.sql).
#
#   DATABASE_URL=postgres://postgres:postgres@localhost:5432/postgres supabase/tests/run.sh
#
# DATABASE_URL is any Postgres (15+) the script may create a database in; it makes
# uchi_rules_test, runs, and drops it. Without DATABASE_URL it uses psql's defaults.
set -euo pipefail
cd "$(dirname "$0")/.."

base="${DATABASE_URL:-}"
db=uchi_rules_test
psql_base=(psql -X -q -v ON_ERROR_STOP=1)
[ -n "$base" ] && psql_base+=("$base")

PGOPTIONS="-c client_min_messages=warning" "${psql_base[@]}" -c "drop database if exists $db" -c "create database $db"
trap '"${psql_base[@]}" -c "drop database if exists $db" >/dev/null 2>&1 || true' EXIT

if [ -n "$base" ]; then
  # The same server, the test database.
  target="$(printf '%s' "$base" | sed -E "s#^([a-z]+://[^/?]*)(/[^?]*)?#\1/$db#")"
else
  target="dbname=$db"
fi
run=(psql -X -q -v ON_ERROR_STOP=1 "$target")

"${run[@]}" -f tests/shim.sql
export PGOPTIONS="-c client_min_messages=warning"
for m in migrations/*.sql; do
  # Plain Postgres has no pg_cron or Vault: the push migration says so and skips scheduling.
  if ! out="$("${run[@]}" -f "$m" 2>&1)"; then
    printf '%s\n' "$out"
    echo "migration failed: $m"
    exit 1
  fi
  printf '%s\n' "$out" | grep -v "pg_cron, pg_net or Vault not available" | grep . || true
done
echo "migrations: all applied"
# Each check prints "ok - …"; query results go nowhere.
PGOPTIONS="-c client_min_messages=notice" "${run[@]}" -o /dev/null -f tests/rules.sql 2>&1 | sed -E 's/^psql:[^ ]+ (NOTICE|ERROR):  //'

