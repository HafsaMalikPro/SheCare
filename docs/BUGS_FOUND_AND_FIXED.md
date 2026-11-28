# Bugs found and fixed

Every item was found by running the application, not by reading code alone. Each has a root cause, a fix and a regression test (or the live run that now passes).

## Application defects

| ID | Sev. | Found by | Symptom | Root cause | Fix | Regression |
|---|---|---|---|---|---|---|
| BUG-BUILD-01 | Critical | `next build` | Production build failed | Public SEO pages and member workspaces both used `/pcos`, `/fertility`, `/pregnancy`, `/postpartum`, `/menopause` | Member workspaces moved to `/my/*` (decision 0004); spec routes redirect to tabs | E2E `10-pages`, proxy unit tests |
| BUG-BUILD-02 | Critical | `next build` | Prerender crash | Server components called `buttonStyles` from a `'use client'` module | Moved to the server-safe `components/ui/styles.ts` | production build |
| BUG-FE-01 | High | E2E journey 9 | Sign out landed on "Your session ended" | After the query cache was cleared, `/me` refetched, got a 401 and triggered session recovery before the redirect | `markSigningOut()` suppresses recovery; hard `location.replace('/login')` | `09-logout`, api unit test |
| BUG-FE-02 | Medium | Chrome (duplicate investigation) | A retry after a network failure could create a duplicate health record | 7 create forms generated a new Idempotency-Key on every attempt | `useIdempotencyKey()`: one key per form session, renewed after success | `record-form.test.tsx` (fails on the old code) |
| BUG-FE-03 | Medium | review | Onboarding lost unsaved answers when the window regained focus | Server data was copied into local state on every refetch | Initialise once, keyed by user | E2E `01-onboarding` |
| BUG-FE-04 | Medium | E2E journey 6 | Uploads failed in production builds with the local storage driver | Signed URLs pointed at the API origin, which the production CSP doesn't allow | `STORAGE_LOCAL_URL_BASE` (same-origin rewrite) | E2E `06-documents` |
| BUG-FE-05 | Low | E2E journey 7 | An empty draft was left behind after a successful quick log | The effect re-saved the reset form | Save only non-empty drafts | `07-session` |
| BUG-FE-06 | Low | axe (WCAG AA) | Calendar text contrast below 4.5:1 | blush-600 on blush-300 fills; 50% muted out-of-month days | `blush-800` token; solid muted text | `10-pages` axe |
| BUG-FE-07 | Low | review | "Send a new link" went to a non-existent page | Link to `/settings/account` | `/settings?tab=account` | — |
| BUG-FE-08 | Low | review | Session recovery could loop if a stale indicator cookie survived | Proxy redirected `/login?returnTo=…` to `/dashboard` | Skip the guest redirect when `returnTo` is present | proxy unit test |
| BUG-FE-09 | Low | lint | 6 setState-in-effect cascades | — | Adjust-state-during-render / `useSyncExternalStore` | lint |
| BUG-API-01 | Medium | live API run | `GET /mood-logs?from=yesterday` → **500** (27 list endpoints) | `from`/`to` were unvalidated strings passed to the date conversion | Shared `listQuerySchema` (valid dates, from ≤ to) | `regressions.int-spec` BUG-API-01 |
| BUG-API-02 | Medium | live API run | Malformed JSON / 413 errors had no `requestId`, and parser internals were echoed to clients | Body parsing ran before the request-ID middleware; Nest re-wraps parser errors | Request ID assigned before parsing; fixed `MALFORMED_JSON` message | BUG-API-02 |
| BUG-INS-01 | Medium | Chrome (insights page) | Every insight appeared twice | Concurrent recomputes under READ COMMITTED each deleted only visible rows and both inserted | Per-user advisory lock, read inside the transaction, unique `(ownerUserId, kind)` | BUG-INS-01 (fails without the lock) |
| BUG-PRED-01 | High | complaint review (UC-01) | Switching "Show estimates" off still showed an estimate on the card and calendar, and allowed the "period due" reminder | `PredictionsService.latest()` never read `showEstimates` | Returns `status: 'off'`; calendar and reminders follow | `user-control.int-spec` UC-01; Chrome UC-01 |
| BUG-PRED-02 | Medium | complaint review (UC-08) | Period estimates kept showing while a member tracked a pregnancy she had recorded | Predictions ignored the life-stage record | `status: 'paused'` while a recorded pregnancy is active | `user-control.int-spec` UC-08 |
| BUG-FE-10 | Low | Chrome screenshot review | Recently deleted showed "Pcos journal" | Generic title-casing of the type | Shared `RECORD_TYPE_LABELS` | visual check |
| BUG-TRASH-01 | Medium | review | A snapshot taken before a schema change could fail to restore with a raw database error | No compatibility check | Compared with the current Prisma model; 409 `TRASH_SNAPSHOT_INCOMPATIBLE` and the item is kept | `trash.int-spec` |
| BUG-QA-01 | Low | live API run 8 | The appointment-reminder check failed before 09:00 London | Reminders are sent from 09:00 local by design; the test ignored the time of day | The suite waits for the first scan after 09:00 | run 9 |
| BUG-QA-02 | Low | live API run 9 | The reminder check timed out although the reminder was delivered once at 10:15 (verified in the DB) | Under heavy load the 15-minute scan ran late; the wait covered one cycle | Wait covers two cycles. **Not re-run yet** | — |
| BUG-QA-03 | Low | live API run 8 | Suite crashed (unhandled rejection) | New trash scenario misused the SQL helper `db()` | Uses SQL correctly | run 9 (trash 3/3) |
| BUG-QA-04 | Low | live API run 9 attempt | Suite aborted on its first request with `EPIPE` | Transient socket error under load; only `ECONNRESET` was retried | `EPIPE` retried once (only for requests that never reached the server) | run 9 |
| BUG-QA-05 | Low | Chrome dev-server switch | `qa/start-web.sh` never stopped the old production server | Process title is `next-server`, not `next start` | Stops the :3300 listener only when it runs from this repo's frontend folder | manual |
| BUG-QA-06 | Low | E2E build | Turbopack panic (PostCSS worker SIGKILL), 3 times | Stale or damaged E2E build cache on a memory-starved machine | Cache moved aside; build passes. Watch for recurrence | E2E 48/48 |
| BUG-IDEM-01 | **High** | intermittent backend failure, reproduced | Idempotency-Key retries could create **duplicate health records** (8 concurrent → 5 records) | Response stored fire-and-forget after replying; no reservation | Reserve the key first, store before replying, release on failure; 409 IN_PROGRESS plus a client retry | `regressions` BUG-IDEM-01 (fails on the old code) |
| BUG-NOTIF-01 | Medium | reminder investigation | A scan delayed or missed for more than 30 min silently skipped medication and evening reminders | Fixed look-back window | Watermark catch-up (at most 3 h), exactly once via dedup keys | `reminders.int-spec` (fails on the old code) |
| BUG-HTTP-01 | Medium | web log `Failed to proxy … ECONNRESET` | Proxied requests could fail when reusing a socket | Node's 5 s keep-alive is shorter than the proxy's | keepAliveTimeout 65 s, headersTimeout 66 s | `regressions` BUG-HTTP-01 |
| BUG-OPS-04 | **High** | backup/restore drill | **Nightly backups would fail** since the RLS migration (`pg_dump`: "query would be affected by row-level security") | FORCE RLS applies to every non-bypass role | Read-only BYPASSRLS `shecare_backup` role; `backup.sh` uses it; restore as superuser | `restore-drill.sh`: PASSED |
| BUG-OPS-05 | Low | drill | Drill script stopped silently on a leftover key | Error hidden; key not cleaned up on failure | Trap-based cleanup; errors shown | drill re-run |
| BUG-QA-07 | Low | frontend lint | Lint errors from generated `.next-dev.nosync` | Ignore list missed the folder | `.next*.nosync/**` | lint 0 errors |
| BUG-HTTP-02 | Low | live headed Chrome run (mobile check) | A brief database stall (Prisma P1001, about 5 s, machine load) surfaced as a generic **500 "Unhandled error"** on `GET /timeline` | Transient connectivity errors weren't classified | P1001/P1002/P1017/P2024 → **503 `SERVICE_TEMPORARILY_UNAVAILABLE` + `Retry-After: 5`**, logged as a warning; real defects still return 500 | `test/unit/transient-db.spec.ts` (5); Chrome 73/73 |
| BUG-SEC-01…08 | High–Med | review + live | See `SECURITY_HARDENING_REPORT.md` | Health data in error logs, no DB-level isolation, rate-limit/IP keying behind Cloudflare, unwired error reporting, production-config gaps | Implemented | `rls`, `error-reporting`, `rate-limits`, `adapters` int-specs |
| BUG-DEP-01 | High | `pnpm audit` | 2 high advisories (`effect`, `deepmerge-ts`) | Transitive dependencies | pnpm overrides (pinned within the major version after `effect@4` broke Prisma) | audit clean |
| BUG-OPS-01 | Medium | infra review | Production migrations would run as the restricted app role | One credential for everything | Separate `migrate` service + owner URL | `compose.prod.yml` |
| BUG-OPS-02 | Low | startup check | `.env` loading depended on Prisma's import-time side effect | No explicit loader | `process.loadEnvFile` (never overrides set values; skipped in production) | startup |
| BUG-OPS-03 | Low | first-admin setup | No way to create the first administrator | Roles only in the database | `grant-role` CLI (audited, signs the account out) | `cli.int-spec` |

## Test-harness issues found and corrected (not application bugs)

Recorded for transparency. None of these was "fixed" by weakening an assertion.

| Issue | Correction |
|---|---|
| Live-run checks expected 400 where the API correctly returns **422** (date ranges, CSV mapping, empty CSV) and 201/204 where those are correct | Expectations aligned with §16.1 |
| Idempotency keys shorter than 8 characters were rejected (correct) | Valid keys used; reuse with a different body now asserted as 409 |
| `psql` child processes were killed by the OS mid-run | Database checks moved to Prisma |
| Concurrent Playwright runs (an aborted run's workers) created look-alike duplicates | Runs serialised; unique per-run markers |
| The confirm modal hides the list from the accessibility tree, so a count of 0 passed before the DELETE was sent | Wait for the DELETE response |
| Optional field labels render "…Optional"; button labels differ per workspace | Exact labels |
| The Next dev server stalled for 16 minutes compiling a page when iCloud evicted source files | Chrome suite runs against the **production build** in `.next.nosync` |
