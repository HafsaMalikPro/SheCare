#!/usr/bin/env bash
# Generates the production secrets files for compose.prod.yml from the committed *.production.example templates.
#   bash infrastructure/deployment/generate-production-env.sh [output-dir] [domain]
# - Every password/key is freshly random (openssl). Values are written to files only: never printed.
# - Refuses to overwrite an existing file (rotating a live key must be deliberate; see DEPLOYMENT_GUIDE).
# - Values only you can supply (domain, R2, SMTP, Sentry) stay as <placeholders>; check-production-env reports them.
set -euo pipefail
umask 077
HERE="$(cd "$(dirname "$0")" && pwd)"
OUT="${1:-$(cd "$HERE/../docker" && pwd)/secrets}"
DOMAIN="${2:-}"
mkdir -p "$OUT"; chmod 700 "$OUT"
for f in api.env migrate.env postgres.env redis.env db-roles.env; do
  [[ -e "$OUT/$f" ]] && { echo "Refusing: $OUT/$f already exists (not overwritten)." >&2; exit 1; }
done

b64() { openssl rand -base64 "$1" | tr -d '\n'; }
hex() { openssl rand -hex "$1"; }   # URL-safe: used inside connection strings
SESSION_SECRET="$(b64 48)"; STORAGE_SIGNING_SECRET="$(b64 48)"; DATA_ENCRYPTION_KEY="$(b64 32)"
OWNER_PW="$(hex 24)"; APP_PW="$(hex 24)"; BACKUP_PW="$(hex 24)"; REDIS_PW="$(hex 24)"

fill() { # template -> output, replacing known placeholders
  python3 - "$1" "$2" <<'PY'
import os, sys
src, dst = sys.argv[1], sys.argv[2]
s = open(src).read()
env = os.environ
lines = []
for line in s.splitlines():
    k = line.split('=', 1)[0] if '=' in line and not line.startswith('#') else None
    if k in ('SESSION_SECRET', 'STORAGE_SIGNING_SECRET', 'DATA_ENCRYPTION_KEY'):
        line = f"{k}={env['G_' + k]}"
    elif k == 'POSTGRES_PASSWORD':
        line = f"{k}={env['G_OWNER_PW']}"
    elif k == 'REDIS_PASSWORD':
        line = f"{k}={env['G_REDIS_PW']}"
    line = (line.replace('<app-password>', env['G_APP_PW'])
                .replace('<owner-password>', env['G_OWNER_PW'])
                .replace('<redis-password>', env['G_REDIS_PW']))
    if env.get('G_DOMAIN'):
        line = line.replace('<your-domain>', env['G_DOMAIN'])
    lines.append(line)
open(dst, 'w').write('\n'.join(lines) + '\n')
PY
  chmod 600 "$2"
}
export G_SESSION_SECRET="$SESSION_SECRET" G_STORAGE_SIGNING_SECRET="$STORAGE_SIGNING_SECRET" G_DATA_ENCRYPTION_KEY="$DATA_ENCRYPTION_KEY" \
  G_OWNER_PW="$OWNER_PW" G_APP_PW="$APP_PW" G_REDIS_PW="$REDIS_PW" G_DOMAIN="$DOMAIN"
fill "$HERE/api.env.production.example" "$OUT/api.env"
fill "$HERE/migrate.env.production.example" "$OUT/migrate.env"
fill "$HERE/postgres.env.production.example" "$OUT/postgres.env"
fill "$HERE/redis.env.production.example" "$OUT/redis.env"
# Role passwords for postgres-app-role.sql / postgres-backup-role.sql (psql -v app_password=... / backup_password=...).
printf '# For: psql -v app_password="$APP_DB_PASSWORD" -f postgres-app-role.sql (and backup_password for the backup role)\nAPP_DB_PASSWORD=%s\nBACKUP_DB_PASSWORD=%s\n' "$APP_PW" "$BACKUP_PW" > "$OUT/db-roles.env"
chmod 600 "$OUT/db-roles.env"
unset G_SESSION_SECRET G_STORAGE_SIGNING_SECRET G_DATA_ENCRYPTION_KEY G_OWNER_PW G_APP_PW G_REDIS_PW
echo "Wrote api.env, migrate.env, postgres.env, redis.env, db-roles.env to $OUT (chmod 600). Secrets were not printed."
echo "Next: fill the remaining <placeholders>, then run: pnpm --filter shecare-backend env:check:prod $OUT"
