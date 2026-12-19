#!/usr/bin/env bash
# 로컬 PostgreSQL에 임시 데이터베이스를 만들어 접근 규칙을 시험한다. 실제 Supabase에는 연결하지 않는다.
set -euo pipefail
cd "$(dirname "$0")/.."
BIN=$(ls -d /usr/lib/postgresql/*/bin | tail -1); D=$(mktemp -d)
run() { if [ "$(id -u)" = 0 ]; then runuser -u postgres -- "$@"; else "$@"; fi; }
if [ "$(id -u)" = 0 ]; then chown postgres "$D"; fi
trap 'run "$BIN/pg_ctl" -D "$D/db" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$D"' EXIT
run "$BIN/initdb" -D "$D/db" -U postgres -A trust >/dev/null
run "$BIN/pg_ctl" -D "$D/db" -o "-k $D -c listen_addresses=''" -l "$D/log" -w start >/dev/null
psql -h "$D" -U postgres -q -f tests/rls_test.sql
