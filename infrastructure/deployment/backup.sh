#!/usr/bin/env bash
# Nightly encrypted PostgreSQL backup to an off-VPS bucket (§21.4). Requires: age (public key), aws CLI configured
# for the R2 backup bucket (object lock recommended), and the read-only BYPASSRLS role from postgres-backup-role.sql
# (forced row-level security makes pg_dump fail for any other non-superuser role). Restore drill: restore-drill.sh.
set -euo pipefail
: "${BACKUP_BUCKET:?}" "${AGE_RECIPIENT:?}" "${PGDATABASE:?}"
stamp=$(date -u +%Y%m%dT%H%M%SZ)
docker compose -f /opt/shecare/compose.prod.yml exec -T postgres pg_dump -Fc -U "${PGUSER:-shecare_backup}" "$PGDATABASE" \
  | age -r "$AGE_RECIPIENT" \
  | aws s3 cp - "s3://${BACKUP_BUCKET}/postgres/${stamp}.dump.age" --endpoint-url "${S3_ENDPOINT:?}"
echo "backup ${stamp} uploaded"
