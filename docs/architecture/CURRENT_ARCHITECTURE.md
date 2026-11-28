# Current architecture (as built, 25 Nov 2026)

The design follows `PROJECT_DOCUMENTATION.md` §12–§16. This page records where things actually live and where the build differs from the spec.

## Layout

```
shecare-shared/      Zod schemas (validation shared by API and web), constants, local-date utils
shecare-backend/
  prisma/            schema.prisma, committed migrations, seed (reference data only)
  src/common/        CSRF + request-id middleware, envelope interceptor, error filter, idempotency, Zod pipe, decorators
  src/config/        env validation (refuses unsafe production config)
  src/infrastructure/ prisma, redis, BullMQ queues, storage (local | S3/R2), mail (outbox | smtp | memory), audit, flags, malware scan, logger
  src/modules/       auth, users, privacy, cycle, predictions, symptoms, records (generic owner-scoped engine for ~25 record types),
                     life-stages, timeline, insights, reports, documents, content, notifications, billing, assistant, imports, support, admin, health
  src/workers/       BullMQ processors (email, predictions, reports, privacy, documents, notifications, billing, import, maintenance)
  src/cli/           grant-role (bootstrap admins), export-openapi
shecare-frontend/
  src/app/(marketing) public SEO pages        src/app/(auth) sign-in flows       src/app/(flow) onboarding
  src/app/(app)       member portal (stage workspaces under /my/*)            src/app/admin   admin portal
  src/features/       cycle, records, account   src/components/ui  design-system primitives
  src/lib/api.ts      the single API client     src/proxy.ts       UX route protection, no-store/noindex headers
  e2e/                Playwright full-stack journeys
infrastructure/       api.Dockerfile, compose.yml (local), compose.prod.yml + Caddyfile (VPS), deployment/backup.sh
```

## Key mechanisms

- **Sessions:** one opaque 256-bit token, SHA-256 hash in `auth_sessions`, HttpOnly cookie, idle/absolute expiry, rotation with a short grace window; Bearer header accepted for future native clients (§14.4).
- **Authorization:** global `SessionGuard` (deny by default, verified email for health endpoints, RBAC permissions); every repository query takes `ownerUserId`; non-owned IDs return 404.
- **Confirmed vs estimated:** `PeriodEntry` and `CyclePrediction` are separate tables; the prediction service has no write path to confirmed records (DB trigger raises `PREDICTION_WRITE_FORBIDDEN`), and the engine `cycle-median-v1` abstains with fewer than three cycles.
- **Jobs:** payloads carry IDs only; deterministic job IDs for idempotency; retries with backoff; failures go to a dead-letter queue.
- **Files:** private storage, signed short-lived URLs after an ownership check, magic-byte check + malware scan before a document is available.

## Differences from the spec

| Spec | As built | Why |
|---|---|---|
| `apps/web`, `apps/api`, `packages/*` | `shecare-frontend`, `shecare-backend`, `shecare-shared` | Existing repo layout; one shared package covers contracts + validation |
| Member routes `/pcos` etc. | `/my/pcos` etc. | Path conflict with public pages — [decision 0004](../decisions/0004-member-stage-routes.md) |
| `/nutrition`, `/exercise`, `/cycle/periods` | Sections of `/wellness` and `/cycle`, with redirects | Fewer near-empty pages; same functionality |
| Typed client generated from OpenAPI | Hand-written client typed by `shecare-shared`; OpenAPI exported to `docs/api/openapi.json` | Shared Zod schemas already give one source of truth |
| Build output `dist/`, `.next/` | `dist.nosync/`, `.next.nosync/` | iCloud eviction workaround (see README) |
