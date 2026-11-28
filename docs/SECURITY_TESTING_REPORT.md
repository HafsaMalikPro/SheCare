# Security testing report

26 Nov 2026. All tests were non-destructive, used synthetic accounts in isolated databases, and ran against no production system. **No external penetration test or DAST scan has been done** (they need a staging URL and an external tester).

## Live API run 10 (real server, real security controls; 311/311 operations, 369 PASS, 0 FAIL, 8 BLOCKED)

| Area | Scenarios | Result | Example |
|---|---|---|---|
| Unauthenticated access → 401 | 34 | ✅ all pass | Every member route called without a session |
| Another user's data / IDOR → 404 (no existence leak) | 153 | ✅ all pass | User B reads, edits and deletes User A's periods, documents, reports and trash items |
| Role-based access → 403 | 29 | ✅ all pass | Member calling admin routes; content editor publishing without review |
| Validation / malicious input → 400 | 113 | ✅ all pass | Bad dates, unknown keys (strict schemas), wrong types, out-of-range values |
| SQL injection | 1 dedicated | ✅ | A SQL injection string in timeline search is treated as text; Prisma parameterises every query |
| Stored XSS | 1 dedicated | ✅ | `<script>` in notes is returned as inert JSON text; React escapes it on render |
| Oversized payloads | 2 | ✅ | A 3 MB JSON body is refused with 413 and an error envelope; a too-large upload is refused |
| Malicious uploads | 3 | ✅ | An executable disguised as `.pdf` (MZ header) is rejected; tampered signed-URL tokens are refused |
| CSRF | 4 | ✅ | A missing token and a foreign Origin are both refused |
| CORS | 1 | ✅ | Only the web origin gets credentialed CORS; other origins don't |
| Sessions | 6 | ✅ | Rotation on refresh; session list without token hashes; revoke own sessions, never someone else's |
| Rate limiting | 1 (+ 4 backend tests) | ✅ | Real limits; the suite honoured 3 throttle waits instead of bypassing them |

## Backend security test suites (Jest, real Postgres and Redis)

| Suite | What it proves | Result |
|---|---|---|
| `security.int-spec` | IDOR, CSRF, Origin, validation, XSS payloads | ✅ |
| `rls.int-spec` | Postgres row-level security on 65 tables: inside a member's request scope a query sees only that member's rows; production refuses a role that can bypass RLS. Unscoped system work (worker, admin) sees all rows by design (see hardening note in REMAINING_ISSUES) | ✅ |
| `rate-limits.int-spec` | Per session, per IP, auth routes per IP, and no raw session token inside rate-limit keys | ✅ |
| `auth.int-spec` | Lockout, reset and rotation, email change, generic login errors | ✅ |
| `error-reporting.int-spec` | Logs and error reports contain no emails, IDs or health text | ✅ |
| `trash.int-spec` | Recently deleted: owner-only, encrypted at rest, expiry, account cascade | ✅ |

Latest full run (26 Nov, final): **17 suites, 152 tests, all passing.** The earlier intermittent `records.int-spec` failure was traced to a real defect: Idempotency-Key retries could create duplicates (BUG-IDEM-01). It is fixed, with regression tests that fail on the old code (10 concurrent requests created 3 duplicates).

## Other checks

- **Secrets:** no secrets are committed; the build refuses secret-like `NEXT_PUBLIC_*` variables. No secrets appear in reports.
- **Privacy guard:** `scripts/check-no-trackers.mjs` (4 tests, runs in CI) finds no ad, analytics or session-replay SDKs or domains.
- **Dependencies:** `pnpm audit --prod` reports no known vulnerabilities.
- **Headers:** production CSP; Caddy blocks `/health/ready` publicly.

## Not done

- External penetration test and OWASP ZAP baseline (need staging).
- Real Stripe webhook signatures against Stripe itself.

## Backup security (restore drill, 26 Nov)

- Backups are encrypted with `age` (the file is checked to contain no plain dump header).
- The backup runs as a **read-only** BYPASSRLS role (`shecare_backup`: no superuser, no write, no role or database creation).
- RLS policies survive a restore. In the restored database a member's scoped session saw exactly her 420 of 458 symptom rows, and 0 rows belonging to anyone else.
