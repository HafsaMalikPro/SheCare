-- Runtime role for the API and worker (row-level security applies only to NOSUPERUSER NOBYPASSRLS roles).
-- Run once as the schema owner after the first `prisma migrate deploy`. Migrations keep using the owner role.
CREATE ROLE shecare_app LOGIN PASSWORD :'app_password' NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE;
GRANT CONNECT ON DATABASE shecare TO shecare_app;
GRANT USAGE ON SCHEMA public TO shecare_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO shecare_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO shecare_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO shecare_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO shecare_app;
-- Audit log is append-only for the runtime role.
REVOKE UPDATE, DELETE ON audit_logs FROM shecare_app;
-- Verify (must be f | f):  SELECT rolsuper, rolbypassrls FROM pg_roles WHERE rolname = 'shecare_app';
