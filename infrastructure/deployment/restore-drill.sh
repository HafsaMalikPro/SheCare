#!/usr/bin/env bash
# Backup → restore drill in an ISOLATED environment (docs/DEPLOYMENT_GUIDE.md, §21.4).
# Runs the same pipeline as backup.sh (pg_dump -Fc | age -r <recipient>) against a SOURCE database, then decrypts,
# restores into a NEW database and verifies it: every table's row count, RLS enabled+forced, policies and the RLS
# helper function. The source is only read. The target must not exist (the drill refuses to touch an existing DB).
#
#   PGHOST=localhost DUMP_USER=shecare_backup DUMP_PASSWORD=… RESTORE_USER=postgres \
#     infrastructure/deployment/restore-drill.sh <source_db> <new_target_db> [work_dir]
#
# Roles: the dump runs as the read-only BYPASSRLS backup role (postgres-backup-role.sql), exactly like backup.sh;
# forced RLS makes pg_dump fail for any other non-superuser role. Restore and verification run as a superuser, so
# FORCE RLS does not block COPY and the original object owners are preserved.
#
# On the VPS, replace the local dump with the latest object from the R2 backup bucket (aws s3 cp …) and decrypt it
# with the offline age identity; everything after "restore" is identical.
set -euo pipefail
SRC="${1:?source database}"; DST="${2:?new target database}"; WORK="${3:-$(mktemp -d)}"
mkdir -p "$WORK" && chmod 700 "$WORK"
DUMP_USER="${DUMP_USER:-shecare_backup}"; RESTORE_USER="${RESTORE_USER:-postgres}"
q() { psql -X -At -U "$RESTORE_USER" -d "$1" -c "$2"; }

if [[ -n "$(q postgres "select 1 from pg_database where datname='${DST}'")" ]]; then
  echo "refusing: target database ${DST} already exists" >&2; exit 1
fi
[[ "$SRC" != "$DST" ]] || { echo "refusing: source and target are the same" >&2; exit 1; }

t0=$(date +%s)
rm -f "$WORK/drill.key"; trap 'rm -f "$WORK/drill.key"' EXIT   # single-use identity, removed on any exit
(umask 077 && age-keygen -o "$WORK/drill.key" 2>/dev/null)
recipient=$(age-keygen -y "$WORK/drill.key")

# 1) Backup: identical pipeline to backup.sh, written to a file instead of the R2 bucket.
PGPASSWORD="${DUMP_PASSWORD:-}" pg_dump -Fc -U "$DUMP_USER" "$SRC" | age -r "$recipient" > "$WORK/backup.dump.age"
size=$(wc -c < "$WORK/backup.dump.age" | tr -d ' ')
head -c 5 "$WORK/backup.dump.age" | grep -q "PGDMP" && { echo "FAIL: backup is not encrypted" >&2; exit 1; }
t1=$(date +%s)

# 2) Restore into a brand-new database.
createdb -U "$RESTORE_USER" "$DST"
age -d -i "$WORK/drill.key" "$WORK/backup.dump.age" | pg_restore -U "$RESTORE_USER" --exit-on-error -d "$DST"
t2=$(date +%s)

# 3) Verify.
fail=0
tables=$(q "$SRC" "select tablename from pg_tables where schemaname='public' order by 1")
n=0
for t in $tables; do
  a=$(q "$SRC" "select count(*) from \"$t\""); b=$(q "$DST" "select count(*) from \"$t\"")
  n=$((n + 1))
  [[ "$a" == "$b" ]] || { echo "MISMATCH $t: source=$a restored=$b"; fail=1; }
done
rows_src=$(for t in $tables; do q "$SRC" "select count(*) from \"$t\""; done | paste -sd+ - | bc)
rls() { q "$1" "select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relrowsecurity and c.relforcerowsecurity"; }
pol() { q "$1" "select count(*) from pg_policies where schemaname='public'"; }
fn() { q "$1" "select count(*) from pg_proc where proname='shecare_owner_allows'"; }
mig() { q "$1" "select count(*) from _prisma_migrations where finished_at is not null"; }
for check in rls pol fn mig; do
  a=$($check "$SRC"); b=$($check "$DST")
  [[ "$a" == "$b" ]] || { echo "MISMATCH $check: source=$a restored=$b"; fail=1; }
done

echo "tables compared: $n · total rows: $rows_src · RLS-forced tables: $(rls "$DST") · policies: $(pol "$DST") · migrations: $(mig "$DST")"
echo "encrypted backup: ${size} bytes · backup $((t1 - t0))s · restore $((t2 - t1))s"
[[ $fail -eq 0 ]] && echo "RESTORE DRILL PASSED" || { echo "RESTORE DRILL FAILED"; exit 1; }
