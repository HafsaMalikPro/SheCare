# API testing report

**Final: run 10, 26 Nov 2026, 14:00 UTC (18 min).** Live suite `qa/api/suite.ts` against the running NestJS backend, on a newly created database `shecare_app_qa_run10` (nothing existing was reset). Raw results: `qa/results/api-results-run10.json`. Per-endpoint tables: `API_TEST_REPORT.md` and `API_SECURITY_REPORT.md` (regenerated from run 10).

| | Run 10 (final) | Run 9 (earlier) |
|---|---|---|
| Operations registered / exercised | **311 / 311** | 311 / 311 |
| Scenarios | 377 | 377 |
| PASS | **369** | 367 |
| FAIL | **0** | 2 |
| BLOCKED (missing credentials) | **8** | 8 |
| SKIPPED | 0 | 0 |

## The two run-9 failures: resolved and verified

- **What happened:** the reminder scan ran 8–15 minutes late while the laptop was overloaded (load average about 30). The suite stopped waiting before the reminder arrived, although the database shows it was delivered once at 10:15.
- **Run 10 evidence** (healthy machine; database rows and BullMQ job records):
  - appointment created 13:45:26 London;
  - the 13:45 scan ran on time with 0 users opted in yet;
  - the **14:00 scan ran at 14:00:00 and delivered the reminder**;
  - **exactly 1** appointment reminder exists in the whole database.
- **Not hidden behind a timeout:**
  - the investigation found and fixed a *latent* defect: a scan that is delayed or missed for more than 30 minutes skipped medication and evening reminders. It now catches up, at most 3 hours, exactly once;
  - the regression test fails on the old code (`reminders.int-spec`);
  - the suite's wait now covers two scan cycles, because a late scheduler is a real-world condition.

## Environment

| | |
|---|---|
| Backend | NestJS, `node shecare-backend/dist.nosync/main.js` plus the worker, on **http://localhost:4300** (`qa/start-backend.sh`) |
| Database | PostgreSQL 15, a **newly created** run database `shecare_app_qa_run9`. Nothing existing was reset, dropped or truncated. Migrations applied with `prisma migrate deploy`; reference data seeded |
| Redis | DB 11 (unused before this run) |
| Email | Development outbox (`~/.shecare/qa_run9/mail`), written by the real worker |
| Security settings | Development config with **real** sessions, CSRF, Origin checks, rate limits, validation and Postgres RLS. Nothing bypassed |
| Health | `/health/live` and `/health/ready` return 200 (database, Redis and queue all true) |
| Swagger | `/api/docs` returns 200; `/api/docs-json` returns 200 |
| Commands | `export QA_RUN=qa_run9 QA_REDIS_DB=11; source qa/env.sh; bash qa/start-backend.sh; tsx qa/api/suite.ts` |

## Totals (run 9, kept for history)

| | Count |
|---|---|
| Registered operations (OpenAPI 306 + health 2 + signed file transfer 2 + provider webhook 1) | **311** |
| Operations exercised against the live server | **311** (0 untested) |
| Recorded scenarios | **377** |
| PASS | **367** |
| FAIL | **2** |
| BLOCKED (missing external credentials) | **8** |
| SKIPPED | 0 |

Each scenario checks more than the status code. It also checks:
- the response envelope and shape;
- database persistence, through direct SQL reads;
- ownership (another user's ID returns 404);
- validation (400 with an error code);
- that every error carries a `requestId`;
- that no 500s occur.

## By module

| Module | Pass | Fail | Blocked |
|---|---|---|---|
| auth | 21 | 0 | 0 |
| profile | 14 | 0 | 0 |
| cycle | 23 | 0 | 0 |
| symptoms | 19 | 0 | 0 |
| mood / sleep / metrics | 8 / 7 / 7 | 0 | 0 |
| pcos | 14 | 0 | 0 |
| fertility | 28 | 0 | 0 |
| pregnancy / postpartum | 20 / 21 | 0 | 0 |
| menopause | 21 | 0 | 0 |
| medications / appointments | 15 / 14 | 0 | 0 |
| wellness | 21 | 0 | 0 |
| life-stage profiles | 6 | 0 | 0 |
| timeline / reports / documents | 5 / 5 / 8 | 0 | 0 |
| content | 22 | 0 | 0 |
| privacy | 9 | 0 | 0 |
| **trash** (Recently deleted, new) | 3 | 0 | 0 |
| notifications | 4 | **2** | 0 |
| support / import / admin | 8 / 5 / 8 | 0 | 0 |
| security (cross-cutting) | 10 | 0 | 0 |
| health | 2 | 0 | 0 |
| subscriptions | 8 | 0 | 2 |
| assistant | 11 | 0 | 6 |

## Failures (not hidden, not downgraded)

| Scenario | What happened | Root cause | Severity |
|---|---|---|---|
| `GET /notifications`: the scheduled scan delivers the opted-in appointment reminder once | The suite stopped waiting before the reminder arrived | **Test timing, not an app defect.** A database check afterwards showed the reminder **was delivered exactly once** at 10:15 London, with neutral wording, in the right category and only to the right account. Under heavy machine load (load average around 30) the 15-minute scheduled scan ran late, and the suite's single-cycle window was too short. Fix: the wait now covers two scan cycles. It has not been re-run yet | Low (test harness) |
| `PATCH /notifications/{id}/read` | 404 | A consequence of the first failure: no notification ID was captured, so the call used an empty ID | Low (cascade) |

Run 7 (an earlier day) passed both scenarios with the same app code paths.

## Blocked (external credentials, deliberately not faked)

- `POST /checkout` returns 503 `PAYMENTS_NOT_CONFIGURED`, which is correct with no Stripe key. Payments are deferred by your decision.
- `POST /webhooks/{provider}` with a real Stripe-signed event. Signature checking is covered by backend tests using a test secret.
- The AI assistant (6 operations): no provider key, and the clinical readiness gate is not signed off. The refusal paths for these routes **pass**.

## Security scenarios inside this run

| Category (keyword match; one scenario can count in several) | Scenarios |
|---|---|
| Unauthenticated → 401 | 34 |
| Another user's records or manipulated IDs → 404 | 153 |
| Wrong role → 403 | 29 |
| Validation and malicious payloads → 400 | 113 |
| CSRF and Origin | 5 |
| Rate limiting | 1, plus 4 dedicated backend tests |

See `SECURITY_TESTING_REPORT.md`.
