#!/usr/bin/env bash
# Resets ONLY the dedicated QA database / Redis DB / folders (refuses anything else). Reference data is re-seeded.
set -euo pipefail
cd "$(dirname "$0")/.." && source qa/env.sh
[[ "$DATABASE_URL" == *"/shecare_app_qa?"* ]] || { echo "refusing: $DATABASE_URL is not the QA database"; exit 1; }
rm -rf "$MAIL_OUTBOX_DIR" "$STORAGE_LOCAL_ROOT" && mkdir -p "$MAIL_OUTBOX_DIR" "$STORAGE_LOCAL_ROOT"
psql "${DATABASE_URL%\?*}" -q -c 'DROP SCHEMA IF EXISTS public CASCADE; CREATE SCHEMA public;'
(cd shecare-backend && ./node_modules/.bin/prisma migrate deploy >/dev/null && ./node_modules/.bin/tsx prisma/seed.ts)
redis-cli -n 8 flushdb >/dev/null
echo "QA environment reset — restart the API and worker now (their DB connections cache type IDs of the dropped schema)"
