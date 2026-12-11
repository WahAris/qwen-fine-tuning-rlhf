#!/usr/bin/env bash
# Uji migration di cluster Postgres sementara (tidak menyentuh database lain).
# Pakai: bash supabase/tests/run_local.sh [folder_bin_postgres]
set -euo pipefail

BIN="${1:-/c/Program Files/PostgreSQL/18/bin}"
HERE="$(cd "$(dirname "$0")" && pwd)"
ROOT="$HERE/.."
DATA="$(mktemp -d)"
PORT=54329

"$BIN/initdb" -D "$DATA" -U postgres -A trust -E UTF8 >/dev/null
"$BIN/pg_ctl" -D "$DATA" -o "-p $PORT" -l "$DATA/log.txt" -w start >/dev/null
trap '"$BIN/pg_ctl" -D "$DATA" -m fast stop >/dev/null; rm -rf "$DATA"' EXIT

run() { "$BIN/psql" -X -q -v ON_ERROR_STOP=1 -h localhost -p "$PORT" -U postgres -d postgres -f "$1"; }

run "$HERE/supabase_shim.sql"
for f in "$ROOT"/migrations/*.sql; do run "$f"; done
run "$ROOT/seed.sql"
run "$HERE/rls_check.sql"
