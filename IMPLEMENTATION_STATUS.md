# Implementation status

Last updated: 26 Nov 2026. Specification: [`PROJECT_DOCUMENTATION.md`](PROJECT_DOCUMENTATION.md). Test evidence: [`docs/testing/TEST_RESULTS.md`](docs/testing/TEST_RESULTS.md).

## Roadmap and progress

| Phase (§23) | Scope | Status |
|---|---|---|
| 1 Foundation | Monorepo, API, Postgres/Prisma, lean auth + sessions, consent, Swagger, admin RBAC, design system, public site | ✅ Built and tested |
| 2 Core tracking MVP | Onboarding, profile, cycle calendar, confirmed periods, symptoms/mood/sleep, timeline, basic insights, export | ✅ Built and tested (E2E journeys 1–4) |
| 3 Differentiation | Transparent prediction engine (`cycle-median-v1`, abstains < 3 cycles), PCOS workspace, custom symptoms/templates, perimenopause model, PDF/CSV reports, full Privacy Control Center | ✅ Built and tested |
| 4 Life-stage expansion | Fertility (BBT/LH/CM), pregnancy episodes, postpartum (journal, feeding, pumping), menopause, medications, appointments, treatments | ✅ Built; covered by integration tests and page-level E2E |
| 5 Intelligence & operations | Content CMS + clinical review workflow, AI assistant (flag off), notifications (quiet hours, caps, dedup), subscriptions (Stripe adapter), admin workflows, CSV import | ✅ Built; AI and billing need external accounts (below) |
| 6 Production readiness | Docker, compose (local/VPS), CI gates, backups script, docs; Postgres RLS, scrubbed logs and Sentry, load testing | 🟡 Engineering done and tested; operational/launch-gate items open (`docs/REMAINING_ISSUES.md`) |
| 7 Complaint-driven improvements | Estimates off everywhere, pause during a recorded pregnancy, hide topics, Recently deleted and Undo, notification and upsell checks | ✅ Built and tested (`docs/competitor-research/`) |

## Done in this pass (25 Nov 2026)

Verified the existing ~20k-line implementation against the spec, then fixed what blocked a working product:

- **Production build was broken**: public and member pages collided on `/pcos`, `/fertility`, `/pregnancy`, `/postpartum`, `/menopause`, and the public pages were treated as private. Member workspaces moved to `/my/*` ([decision 0004](docs/decisions/0004-member-stage-routes.md)); spec routes `/cycle/periods`, `/nutrition`, `/exercise` redirect to their tabs; tabs are URL-addressable.
- **Server pages called a client-only function** (`buttonStyles`) — moved to a server-safe module.
- **Sign out landed on "Your session ended"** (refetch-after-clear raced the redirect) — fixed; logout now hard-navigates and clears all in-memory data.
- **Onboarding lost unsaved answers on window refocus** — now initialises once from saved progress.
- **Uploads failed under the production CSP** with the local storage driver — `STORAGE_LOCAL_URL_BASE` lets signed URLs use the same-origin rewrite.
- **Quick-log left an empty draft behind after saving**; verify-email linked to a non-existent page; calendar text failed WCAG contrast — fixed.
- Session recovery can no longer loop if a stale indicator cookie survives.
- React lint errors (setState-in-effect) fixed across 5 components.
- New: operator CLI `grant-role` (bootstraps the first admin; audited; signs the account out), OpenAPI export (`docs/api/openapi.json`), configurable mail outbox.
- New tests: full-stack Playwright E2E (all 9 critical journeys of §22.3 + every public/private page with axe + reports + admin + mobile), frontend unit tests (Vitest/RTL), backend CLI/storage integration tests.
- New infrastructure: `infrastructure/docker/*` (API/worker image, local and production compose, Caddy), `.github/workflows/ci.yml`, `infrastructure/deployment/backup.sh`, `.env.example` files.
- New docs: README, this file, current architecture, decisions 0003/0004, deployment, test results.

## Done on 26 Nov 2026

**Production hardening** (`docs/SECURITY_HARDENING_REPORT.md`, `docs/SCALABILITY_AND_LOAD_TEST_REPORT.md`)
- Postgres row-level security on 65 owner tables, via a transaction-local `app.user_id` set by a Prisma extension. Production refuses superuser or BYPASSRLS roles.
- Error logs scrubbed of personal data; Sentry adapter; security-event log stream; throttling per session hash.
- Bugs fixed: BUG-API-01, BUG-API-02, BUG-INS-01, BUG-FE-02, and the prediction-off bug (`docs/BUGS_FOUND_AND_FIXED.md`).
- k6 load test from 100 to 1,000 members on one laptop. After the pool fix, errors were 0% at every level, but p95 latency met the target only at 100. Not proven at production scale.

**Complaint-driven improvements** (`docs/competitor-research/USER_ISSUES_AND_SOLUTIONS.md`)
- UC-01: switching estimates off is honoured by the card, calendar and reminders.
- UC-02: hide pregnancy, fertility or postpartum topics (safety content can't be hidden).
- UC-03: an encrypted 30-day "Recently deleted" with Undo (records, periods, symptoms, medications with logs).
- UC-08: estimates pause while a member tracks a pregnancy she recorded.
- New tests for "disabled notifications stay silent" and "no upsell in member pages".
- Migrations: `20261126000000` to `20261126000300`. OpenAPI re-exported (195 paths, including `/trash`).

## Pending — needs people, accounts or decisions (not code)

| Item | Owner | Notes |
|---|---|---|
| Clinically reviewed content library | Clinical reviewers | The CMS + review workflow works; no articles are seeded because unreviewed health content must not be published (NN-6). Urgent-symptom pathways per market (FR-CONT-06). |
| AI assistant enablement | Product + clinical | Code, consent, safety filters and tests exist; flag `ai_assistant` stays off until the §19.3 readiness gate is signed off and `ANTHROPIC_API_KEY` is provided. |
| Payments | Product (G-13) | Stripe adapter + idempotent webhooks built; pricing and plans undefined, `premium_gating` flag off. |
| Email provider (G-04), domain (G-03/G-22) | Eng + legal | SMTP adapter ready; choose vendor, configure SPF/DKIM/DMARC. |
| Restore drill, monitoring/alerting, log shipping, pen test, accessibility review with screen readers, legal/DPIA, clinical sign-off | Launch gate (§23.2) | Procedures in `docs/DEPLOYMENT_GUIDE.md`. |

## Pending — engineering

| Item | Spec | Notes |
|---|---|---|
| Externalize UI strings for localization | NFR-I18N-01, G-19 | English-only launch is accepted; strings are not yet extracted into message catalogs. Logical CSS properties are used for RTL readiness. |
| Load test on production-equivalent hardware; performance budgets in CI | NFR-PERF-01, §21.2 | Local k6 suite done (`qa/load/`); staging run is still needed (B11). |
| Typed client generated from OpenAPI | §13.1 | Client is typed by `shecare-shared` instead; OpenAPI is exported for future clients. |
| Firefox/WebKit E2E projects | §22.1 | Suite runs on Chromium desktop + mobile; add browsers in CI. |
| Move repo out of the iCloud-synced Desktop | — | iCloud repeatedly evicts source files; see README. |
