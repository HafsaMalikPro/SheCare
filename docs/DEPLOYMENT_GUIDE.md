# Deployment guide

> **Status:** prepared and locally verified. Nothing has been deployed. Every step that touches real infrastructure needs your accounts and explicit go-ahead (see "Credentials still required" in `ENVIRONMENT_CONFIGURATION.md`).

## Topology

```
Browser ──HTTPS──> Cloudflare (DNS, TLS, WAF) ─┬─> Vercel: Next.js web (app.<domain>)
                                               └─> VPS :443 Caddy ──> api ×N (NestJS, stateless)
                                                                     worker ×M (BullMQ)
                                                   private network:  postgres · redis · clamav
                                                   Cloudflare R2: documents, reports, exports, encrypted backups
```

* **Stateless API.** Sessions live in Postgres. Rate limits, idempotency keys and queues live in Redis. Any API replica can serve any request, so run `deploy.replicas` or `docker compose up --scale api=N`, and Caddy round-robins with health checks.
* **Workers** can run as several replicas. BullMQ hands each job to exactly one worker, repeat schedules are upserted idempotently (the same schedule ID from every instance), and jobs carry deterministic IDs and dedup keys.
* **Database roles.** `migrate` uses the owner role (`MIGRATE_DATABASE_URL`). API and worker use `shecare_app` (NOSUPERUSER NOBYPASSRLS, DML only, audit log append-only), and refuse to start in production otherwise, because row-level security would be inert.

## 1. One-time server setup (VPS)

1. Ubuntu LTS, unattended upgrades, fail2ban, SSH keys only (`PasswordAuthentication no`), restricted source IPs.
2. Firewall: `ufw default deny incoming`; allow 22 from admin IPs; allow 443 **only from Cloudflare ranges** (https://www.cloudflare.com/ips/). Postgres, Redis and ClamAV are never published.
3. Docker Engine + Compose plugin; an encrypted volume for `/var/lib/docker`.
4. `/opt/shecare/` ← `infrastructure/docker/compose.prod.yml`, `Caddyfile`; `/opt/shecare/secrets/` (chmod 700) ← `api.env`, `migrate.env`, `postgres.env`, `redis.env` from the `*.production.example` templates (chmod 600), plus the Cloudflare origin certificate at `secrets/origin-cert/origin.pem|key`.
   - **Generate them, don't hand-write them:** `bash infrastructure/deployment/generate-production-env.sh <secrets-dir> <your-domain>` creates all four files plus `db-roles.env` with fresh random secrets (chmod 600, never printed, never overwrites an existing file). Locally the default folder `infrastructure/docker/secrets/` is git-ignored.
   - Fill in what only you hold: Cloudflare R2 bucket, endpoint and keys; the SMTP provider URL; optionally the Sentry DSN.
   - **Check before deploying:** `pnpm --filter shecare-backend env:check:prod <secrets-dir>`. It runs the API's own production start-up rules offline and checks that the passwords agree across files (Redis, owner, app role). It prints key names only. Deploy only when it reports "Production environment is complete".
5. Database roles: create the owner database and role, run the first `migrate`, then `psql -v app_password="$APP_DB_PASSWORD" -f infrastructure/deployment/postgres-app-role.sql` (and `backup_password="$BACKUP_DB_PASSWORD"` for `postgres-backup-role.sql`; both from `db-roles.env`). Verify `SELECT rolsuper, rolbypassrls FROM pg_roles WHERE rolname='shecare_app'` returns `f | f`.
6. Seed reference data once (consent versions, symptom catalog, categories; no users): `docker compose run --rm migrate node -e "require('./dist.nosync/modules/reference/reference-data').ensureReferenceData(new (require('@prisma/client').PrismaClient)())"`.
7. First admin: `docker compose run --rm api node dist.nosync/cli/grant-role.js you@<domain> super_admin` (the account must have verified its email).

**Cloudflare:** SSL mode Full (strict); "Always use HTTPS"; WAF managed rules on; a rate-limit rule on `/api/v1/auth/*` as an outer layer; **cache bypass for `api.*`**.
**R2:** private bucket, CORS `PUT, GET` from `https://app.<domain>` only, lifecycle rules expiring `exports/` (8 days) and `reports/` (31 days). A **separate** bucket with object lock holds backups.
**Vercel:** root directory `shecare-frontend`, variables from `web.env.production.example`, preview deployments pointed at staging only.

## 2. Release

CI (`.github/workflows/ci.yml`) must be green: lint, typecheck, unit + integration + security tests (including RLS), migrations on an empty database plus the drift check, dependency audit, builds, E2E.

```bash
docker build -f infrastructure/docker/api.Dockerfile -t ghcr.io/<org>/shecare-api:$GIT_SHA .
docker push ghcr.io/<org>/shecare-api:$GIT_SHA
# on the VPS
export SHECARE_API_IMAGE=ghcr.io/<org>/shecare-api:$GIT_SHA SHECARE_DOMAIN=<domain>
docker compose -f compose.prod.yml pull && docker compose -f compose.prod.yml up -d
```

`migrate` runs `prisma migrate deploy` first; `api` and `worker` start only if it succeeds. Migrations are written **expand → contract** so the previous image keeps working during rollout. Smoke test: `curl -fsS https://api.<domain>/health/live`, sign in to staging, create and delete one record.

**Graceful shutdown.** The API stops accepting requests and finishes in-flight ones (`enableShutdownHooks`, 30 s grace). The worker closes its BullMQ workers, which finish or return their current job (60 s grace).

**Rollback.** Redeploy the previous image tag. Use Vercel instant rollback for the web app. Database changes are rolled forward with a new migration; restoring a backup is the last resort.

## 3. Backups and restore drill

* Nightly: `infrastructure/deployment/backup.sh` (cron) streams `pg_dump -Fc` → `age` encryption → R2 backup bucket (object lock, 30-day retention). Redis is not a source of truth (AOF only for queue durability).
* **Restore drill (required before launch, then quarterly):** download the latest dump, `age -d`, `pg_restore` into a scratch database, `prisma migrate status`, compare row counts of `users`, `period_entries`, `symptom_logs`, then record the date, duration and result in `docs/FINAL_APPLICATION_STATUS.md`. Targets: RPO ≤ 24 h, RTO ≤ 4 h.
* Deleted accounts age out of backups within 30 days (stated in the privacy data map).

## 4. Monitoring and alerting

| Signal | Source | Alert when |
|---|---|---|
| Liveness / readiness | `GET /health/live` (public), `/health/ready` (private: db, redis, queue) | uptime probe fails 2× in 2 min |
| Errors | Sentry (`SENTRY_DSN`; scrubbed events, release-tagged) | new issue, or > 1 % of requests 5xx over 5 min |
| Dead-letter jobs | Sentry event `dlq=true` + Admin → System health (failed counts per queue) | any |
| Security events | log lines `context=SecurityEvent` (`security.denied`, code, route, ipHash, requestId) | > 50 `INVALID_CREDENTIALS` or `RATE_LIMITED` per 5 min, or any spike in `ORIGIN_NOT_ALLOWED` / `CSRF_TOKEN_INVALID` / `INSUFFICIENT_PERMISSION` |
| Account lockouts | audit log `auth.login_failed` with `locked: true` | > 10 per hour |
| Slow queries | log lines `context=SlowQuery` (≥ `SLOW_QUERY_MS`) | > 20 per 5 min |
| Database | `pg_stat_activity` connections vs `max_connections` | > 80 % |
| Backups | backup cron exit code | non-zero |

Logs are structured JSON (Pino) with request IDs. Passwords, tokens, cookies and authorization headers are redacted, and request bodies are never logged. Ship them off the box with any JSON log collector.

## 5. Security incident runbook

1. **Triage** (on call, ≤ 15 min): identify scope from Sentry, security-event logs (`requestId`, `ipHash`, `userId`) and the audit log (`/admin/audit-logs`).
2. **Contain:** block the source at Cloudflare (WAF rule); revoke sessions (`DELETE FROM auth_sessions WHERE "userId"=…` or rotate `SESSION_SECRET` to end every session); turn affected features off with feature flags; rotate any exposed secret (R2 token, SMTP, `STORAGE_SIGNING_SECRET`). Rotate `DATA_ENCRYPTION_KEY` with the old value in `DATA_ENCRYPTION_KEY_PREVIOUS`.
3. **Preserve evidence:** export the relevant logs and audit rows before rotation windows expire.
4. **Assess personal-data impact:** if health data may be affected, involve the privacy officer and legal counsel immediately (GDPR: notify the regulator within 72 h where required, and affected users without undue delay).
5. **Recover and review:** fix, add a regression test, deploy, write a post-incident review in `docs/`.

## 6. Scaling path

* **> 1 API instance:** already supported (stateless; Redis-backed rate limits and idempotency; DB-backed sessions).
* **Connections:** each process opens `DATABASE_POOL_SIZE` connections. For more than about 8 processes, put PgBouncer (transaction mode) in front of Postgres. This is safe because the row-level-security setting is transaction-local.
* **Single VPS is a single point of failure:** the next step is managed Postgres (point-in-time recovery, replica) and a second application host behind Cloudflare load balancing. See `SCALABILITY_AND_LOAD_TEST_REPORT.md` for measured limits.
