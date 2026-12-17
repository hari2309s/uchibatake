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
ledger=20261218000000
for m in migrations/*.sql; do
  v="$(basename "$m")"; v="${v:0:14}"
  # Each runs once (the ledger): older files check it at their top, newer ones record themselves in it.
  # An index built concurrently can't run in a transaction, so it can't check; it's safe to run again.
  if grep -qi "create index concurrently" "$m"; then
    once=()
  elif [[ "$v" < "$ledger" ]]; then
    grep -q "where version = '$v'" "$m" || { echo "$m: no run-once check at its top (see $ledger)"; exit 1; }
    once=(-1)
  else
    grep -q "^select public.uchi_migration_once('$v');" "$m" || { echo "$m: doesn't start with select public.uchi_migration_once('$v');"; exit 1; }
    once=(-1)
  fi
  # As the SQL editor runs a file: in one transaction. Plain Postgres has no pg_cron or Vault: the push
  # migration says so and skips scheduling.
  if ! out="$("${run[@]}" ${once[@]+"${once[@]}"} -f "$m" 2>&1)"; then
    printf '%s\n' "$out"
    echo "migration failed: $m"
    exit 1
  fi
  printf '%s\n' "$out" | grep -v "pg_cron, pg_net or Vault not available" | grep . || true
done
echo "migrations: all applied"

# The ledger: nothing left to run, and a file run a second time is refused without changing anything.
missing="$(node status.mjs | "${run[@]}" -A -t)"
[ -z "$missing" ] || { echo "the ledger is missing: $missing"; exit 1; }
for m in migrations/20261211000000_uchi_push_weekly.sql "migrations/${ledger}_uchi_migrations.sql"; do
  if out="$("${run[@]}" -1 -f "$m" 2>&1)"; then echo "$m ran a second time"; exit 1; fi
  printf '%s' "$out" | grep -q "Already run here" || { printf '%s\n' "$out"; echo "$m: refused for the wrong reason"; exit 1; }
done
echo "migrations: each runs once"
# Each check prints "ok - …"; query results go nowhere.
PGOPTIONS="-c client_min_messages=notice" "${run[@]}" -o /dev/null -f tests/rules.sql 2>&1 | sed -E 's/^psql:[^ ]+ (NOTICE|ERROR):  //'

