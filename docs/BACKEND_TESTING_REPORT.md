# Backend testing report

**Final run: 26 Nov 2026.** `jest --runInBand` in `shecare-backend` against real PostgreSQL 15 (`shecare_app_test`, the suite's own dedicated test database, which its global setup prepares at the start of each run) and Redis DB 6.

**Result: 17 suites, 152 tests, 152 passed (27 s).** Lint: 0 problems. Typecheck: clean.

## The previously unexplained failure: resolved

| | |
|---|---|
| Failing test | `records.int-spec.ts` › "Idempotency-Key replays the first response and rejects reuse with a different body" |
| Reproduced | Yes, in 1 of 3 logged full runs: *"expected 201 Created, got 409 Conflict"* on the immediate retry |
| Root cause | **Application defect.** The idempotency interceptor stored the response fire-and-forget (`void upsert(...)`, errors swallowed) *after* replying. A fast or concurrent retry found no stored key, ran the create again, and produced a duplicate (here, an overlapping period → 409). For mood or symptom logs the duplicate would have been saved silently |
| Proof | Probe against the old code: **8 simultaneous requests with one key → 5 records**; 10 → 3 duplicates. New code: exactly 1 record |
| Fix | Reserve the key before running (unique row), store the response before replying, release the reservation on failure; a concurrent duplicate gets 409 `IDEMPOTENCY_REQUEST_IN_PROGRESS`. The frontend waits briefly and retries, then receives the replay |
| Regression tests | `regressions.int-spec` BUG-IDEM-01 (4 tests; the concurrency test **fails on the old code**), plus 2 frontend client tests |

## Other fixes this round, with tests

| Fix | Test |
|---|---|
| Reminder scan catch-up after a late or missed scan (watermark; at most 3 h; exactly once) | `reminders.int-spec` (4); the 50-minute-gap test **fails on the old code** |
| Keep-alive 65 s / headers 66 s, so a proxy reusing a socket can't hit ECONNRESET | `regressions.int-spec` BUG-HTTP-01 |
| Recently deleted: refuse snapshots that don't match the current schema, cleanly | `trash.int-spec` |

## Environment notes

Two earlier runs failed only while the laptop's disk was full (1 GB free, 12 GB swap). The reminders file took 178 s in one of them and the full suite took 388 s, compared with 27 s afterwards. Those failures are not counted as passes; they were superseded by clean reruns.
