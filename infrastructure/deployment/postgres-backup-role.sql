-- Backup role (§21.4). Owner-isolation RLS is FORCED on every member table, so a normal role's pg_dump fails
-- ("query would be affected by row-level security policy"). Backups therefore run as a dedicated READ-ONLY role
-- that bypasses RLS. It cannot write, create or administer anything. The API/worker role stays NOBYPASSRLS
-- (the runtime-role check refuses anything else in production).
-- Run once as a superuser:  psql -v backup_password='…' -f postgres-backup-role.sql
CREATE ROLE shecare_backup LOGIN PASSWORD :'backup_password' NOSUPERUSER BYPASSRLS NOCREATEDB NOCREATEROLE;
GRANT pg_read_all_data TO shecare_backup;
-- Verify (must be f | t | f):  SELECT rolsuper, rolbypassrls, rolcreaterole FROM pg_roles WHERE rolname = 'shecare_backup';
-- Restores (operator, during an incident or drill) run as the database superuser so FORCE RLS does not block COPY;
-- see restore-drill.sh and docs/DEPLOYMENT_GUIDE.md.
