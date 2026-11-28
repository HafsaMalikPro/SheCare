# SheCare

Women's health and life-stage wellness platform — *One App. Every Stage of Her Life.*
Web only: a Next.js website / user portal / admin portal and a separately deployed NestJS REST API with a BullMQ worker.

The product and engineering specification is [`PROJECT_DOCUMENTATION.md`](PROJECT_DOCUMENTATION.md). What is built, and what is still open, is in [`IMPLEMENTATION_STATUS.md`](IMPLEMENTATION_STATUS.md).

| Package | What it is |
|---|---|
| `shecare-shared/` | Zod schemas, domain constants, local-date utilities shared by API and web |
| `shecare-backend/` | NestJS API (`/api/v1`), BullMQ worker, Prisma schema + migrations |
| `shecare-frontend/` | Next.js App Router: public site, member portal, admin portal |
| `infrastructure/` | Dockerfile, compose files (local + VPS), Caddy, backup script |
| `docs/` | Architecture, decisions, API (OpenAPI), security, testing, deployment |

## Local development

Requirements: Node 22, pnpm 11, PostgreSQL 16 and Redis 7 (or `docker compose -f infrastructure/docker/compose.yml up -d`).

```bash
pnpm install
cp shecare-backend/.env.example shecare-backend/.env   # fill DATA_ENCRYPTION_KEY: openssl rand -base64 32
cp shecare-frontend/.env.example shecare-frontend/.env.local
pnpm --filter shecare-shared build
pnpm db:migrate && pnpm db:seed                         # reference data only, never fake users
pnpm dev:api      # http://localhost:4000  (Swagger: /api/docs)
pnpm dev:worker   # emails, reports, exports, scans, recalculation
pnpm dev:web      # http://localhost:3000  (/api/v1 is proxied to the API)
```

Development email is written to `~/.shecare/mail-outbox/*.eml` (open the verification link from there).
To make someone an admin: `pnpm --filter shecare-backend build && pnpm --filter shecare-backend grant-role you@example.com super_admin`.

## Tests

```bash
pnpm --filter shecare-backend test      # unit + integration + security (real Postgres/Redis, DB shecare_app_test)
pnpm --filter shecare-frontend test     # Vitest + React Testing Library
pnpm --filter shecare-shared test
pnpm --filter shecare-frontend e2e      # builds, then Playwright against the real API + worker + web (DB shecare_app_e2e)
```

E2E needs the backend built (`pnpm --filter shecare-backend build`) and a database named `shecare_app_e2e`; it resets only that database. Results: [`docs/testing/TEST_RESULTS.md`](docs/testing/TEST_RESULTS.md).

## iCloud warning

This checkout lives under `~/Desktop`, which iCloud syncs and evicts ("dataless" files that read as empty or stall builds). Dependencies are kept outside it (`virtualStoreDir` in `pnpm-workspace.yaml`), and build output uses `*.nosync` folders. Run `pnpm check:icloud` before trusting a build or test run; it must print `0`. The durable fix is moving the repository out of `~/Desktop`.
