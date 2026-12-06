#!/usr/bin/env bash
# Testy schematu i RLS na lokalnym Postgresie (bez Supabase).
# Wymaga działającego Postgresa; połączenie przez standardowe zmienne PGHOST/PGPORT/PGUSER.
set -euo pipefail
cd "$(dirname "$0")/.."
DB=typowanie_f1_test
psql -q -d postgres -c "set client_min_messages=warning" -c "drop database if exists $DB" -c "create database $DB"
psql -q -d $DB -v ON_ERROR_STOP=1 -f supabase/tests/00_supabase_stub.sql
for f in supabase/migrations/*.sql; do psql -q -d $DB -v ON_ERROR_STOP=1 -f "$f"; done
psql -q -d $DB -v ON_ERROR_STOP=1 -f supabase/tests/10_rls_test.sql 2>&1 | grep -E 'ok:|NIEZALICZONE|OCZEKIWANO|ERROR|zaliczone' | sed -E 's/^(psql:[^ ]+ )?(NOTICE: +)?//'
psql -q -d postgres -c "drop database $DB"
