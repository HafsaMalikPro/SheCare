# Environment configuration

All configuration comes from environment variables. The API and worker validate them at startup with a Zod schema (`shecare-backend/src/config/configuration.ts`) and **refuse to start** on a missing or unsafe value. The web app checks its public variables at build time (`shecare-frontend/next.config.ts`).

| File | Use |
|---|---|
| `shecare-backend/.env.example` | Local development template (copy to `shecare-backend/.env`, loaded explicitly at startup outside production) |
| `shecare-frontend/.env.example` | Local web template (copy to `.env.local`) |
| `infrastructure/deployment/api.env.production.example` | Production API **and worker** (same image, same file) |
| `infrastructure/deployment/migrate.env.production.example` | Owner credential, used only by the one-off `migrate` service |
| `infrastructure/deployment/web.env.production.example` | Vercel production variables |
| `qa/env.sh`, `qa/load/env.load.sh` | Isolated QA and load-test environments (own databases, ports, folders) |
| `shecare-frontend/e2e/env.ts` | Isolated E2E stack (own database, ports, folders) |

Real `.env` / `.env.*` files are git-ignored; only `.env.example` templates are tracked. No real credential exists in the repository.

## Environments

| | development | test (CI, E2E) | staging | production |
|---|---|---|---|---|
| `NODE_ENV` | development | test | production | production |
| Database | `shecare_app_dev` | `shecare_app_test` / `_e2e` | own instance | own instance |
| Storage | local folder | local folder | R2 bucket `-staging` | R2 bucket |
| Mail | outbox (.eml files) | memory / outbox | SMTP (sandbox) | SMTP |
| Malware scan | signature-only | signature-only | ClamAV | ClamAV |
| Rate limits | on | opt-in per request | on | on |

Staging runs with `NODE_ENV=production` so every production rule is enforced there too.

## API and worker variables

**Req** = required. Production rules are enforced by the startup check.

### Core and network
| Key | Req | Default | Purpose / production rule |
|---|---|---|---|
| `NODE_ENV` | | development | `development`, `test` or `production` |
| `PORT` | | 4000 | API listen port |
| `APP_URL` | | http://localhost:3000 | Web origin used in email links. **Production: https://** |
| `API_URL` | | http://localhost:4000 | Public API origin. **Production: https://** |
| `CORS_ORIGINS` | prod | APP_URL | Comma-separated allowlist (credentials allowed only for these). **Production: required, https:// only** |
| `TRUST_PROXY` | | 1 | Trusted proxy hops. Production: `1` (Caddy sends one clean hop; see Caddyfile) |
| `RATE_LIMIT_PER_MINUTE` | | 300 | General limit per session (signed in) or per IP (anonymous). Auth routes have fixed stricter limits |
| `SWAGGER_ENABLED` | | true | **Production: must be false** |

### Database
| Key | Req | Default | Purpose |
|---|---|---|---|
| `DATABASE_URL` | ✔ | — | Runtime connection. **Production: the `shecare_app` NOSUPERUSER NOBYPASSRLS role** (startup refuses superuser/BYPASSRLS) |
| `MIGRATE_DATABASE_URL` | prod | — | Owner role, `migrate` service only |
| `DATABASE_POOL_SIZE` | | 10 | Connections per process. Keep (API + worker processes) × pool < `max_connections` − headroom |
| `DATABASE_POOL_TIMEOUT_SECONDS` | | 10 | Wait for a pooled connection |
| `DATABASE_STATEMENT_TIMEOUT_MS` | | 30000 | Kills runaway queries |
| `DATABASE_IDLE_TX_TIMEOUT_MS` | | 60000 | Frees locks of stuck transactions |
| `DATABASE_TX_MAX_WAIT_MS` / `DATABASE_TX_TIMEOUT_MS` | | 5000 / 15000 | Interactive transaction limits |
| `DATABASE_ALLOW_PRIVILEGED_ROLE` | | false | Escape hatch for single-role platforms. Do not use normally |
| `SLOW_QUERY_MS` | | 500 | Logs slow query SQL shape + duration (never parameter values). 0 = off |
| `SHADOW_DATABASE_URL` | CI | — | Migration drift check only |

### Redis, sessions, encryption
| Key | Req | Default | Purpose |
|---|---|---|---|
| `REDIS_URL` | | redis://localhost:6379 | Queues, distributed rate limits, idempotency. Production: password, private network |
| `SESSION_SECRET` | ✔ | — | ≥ 32 chars; IP hashing and HMACs. Production: generated, not a dev default |
| `SESSION_IDLE_MINUTES` / `SESSION_ABSOLUTE_DAYS` / `SESSION_ROTATE_HOURS` | | 30 / 14 / 24 | Session lifetime and rotation |
| `COOKIE_SECURE` | | false | **Production: true** |
| `COOKIE_DOMAIN` | prod | — | Parent domain shared by `app.` and `api.` (decision 0003) |
| `DATA_ENCRYPTION_KEY` | ✔ | — | 32-byte base64 key for field encryption (condition notes etc.) |
| `DATA_ENCRYPTION_KEY_PREVIOUS` | | — | Old key during rotation (must differ from current) |

### Storage, mail, scanning
| Key | Req | Default | Purpose |
|---|---|---|---|
| `STORAGE_DRIVER` | | local | **Production: s3** (Cloudflare R2, private bucket) |
| `STORAGE_SIGNING_SECRET` | ✔ | — | Signs local file URLs |
| `STORAGE_LOCAL_ROOT` / `STORAGE_LOCAL_URL_BASE` | | ~/.shecare/storage / API_URL | Local driver folder and URL origin |
| `STORAGE_SIGNED_URL_TTL_SECONDS` | | 300 | Signed URL lifetime (30–3600) |
| `S3_BUCKET` `S3_REGION` `S3_ENDPOINT` `S3_ACCESS_KEY_ID` `S3_SECRET_ACCESS_KEY` | prod | — | R2 bucket + scoped API token (Cloudflare → R2 → Manage API tokens) |
| `MAIL_DRIVER` | | outbox | **Production: smtp** |
| `SMTP_URL` | prod | — | `smtps://user:pass@host:465` from the email provider |
| `MAIL_FROM` | | SheCare <no-reply@shecare.local> | Sender. Configure SPF/DKIM/DMARC for its domain |
| `MAIL_OUTBOX_DIR` | | ~/.shecare/mail-outbox | Outbox driver folder |
| `MALWARE_SCANNER` | | signature-only | **Production: clamav** |
| `CLAMAV_HOST` / `CLAMAV_PORT` | | 127.0.0.1 / 3310 | clamd service |

### Privacy, integrations, observability
| Key | Req | Default | Purpose |
|---|---|---|---|
| `DELETION_GRACE_DAYS` / `EXPORT_TTL_DAYS` / `REPORT_TTL_DAYS` | | 7 / 7 / 30 | Retention windows |
| `STRIPE_SECRET_KEY` / `STRIPE_WEBHOOK_SECRET` | | — | Phase 5: Stripe dashboard → Developers → API keys / Webhooks |
| `AI_PROVIDER` / `ANTHROPIC_API_KEY` / `AI_MODEL` | | none / — / claude-opus-5-5 | Assistant (flag off until the readiness gate is signed off) |
| `LOG_LEVEL` / `LOG_PRETTY` | | info / false | Pino logging (redacted) |
| `SENTRY_DSN` | | — | Error reporting (scrubbed events). Sentry project → Client Keys |
| `SHECARE_RELEASE` | | — | Release tag on error reports (CI sets the git SHA) |

## Web variables

| Key | Where | Purpose |
|---|---|---|
| `NEXT_PUBLIC_API_URL` | browser | Production API base (`https://api.<domain>/api/v1`). Empty in development (same-origin proxy). Build fails if not https in production |
| `NEXT_PUBLIC_STORAGE_ORIGIN` | browser | R2 origin allowed by the CSP for signed uploads/downloads |
| `NEXT_PUBLIC_SITE_URL` | browser | Canonical URLs, sitemap |
| `API_INTERNAL_URL` | server only | Dev rewrite target and server-rendered public content |
| `NEXT_DIST_DIR` | build | Separate build output (E2E) |

**Rule:** anything prefixed `NEXT_PUBLIC_` ships to every browser. The build refuses `NEXT_PUBLIC_` names that look like secrets (`SECRET`, `TOKEN`, `PASSWORD`, `PRIVATE`, `_KEY`, `DSN`).

## Credentials still required (none are in the repository)

| Credential | Needed for | Status |
|---|---|---|
| Domain + Cloudflare zone + origin certificate | TLS, cookies, CORS | **Blocked**: domain not chosen (G-22) |
| Hostinger VPS (SSH) | API, worker, Postgres, Redis, ClamAV | **Blocked**: needs account access |
| Vercel project | Web hosting | **Blocked** |
| Cloudflare R2 bucket + token | Documents, reports, exports, backups | **Blocked** |
| Transactional email provider (SMTP) | Verification, reset, notifications | **Blocked**: vendor not chosen (G-04). The adapter is verified against a local SMTP server |
| Sentry project DSN | Error reporting | **Blocked**. Verified against a local envelope endpoint |
| Stripe keys + webhook secret | Payments (Phase 5) | **Blocked**: pricing undefined (G-13) |
| Anthropic API key | Assistant (Phase 5) | **Blocked**: readiness gate (§19.3) |
