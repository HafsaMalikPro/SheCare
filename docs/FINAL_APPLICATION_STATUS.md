# Final application status

**26 Nov 2026, final QA closure.** Every result below was executed and verified on this date. No blocked test is counted as passed.

## PASS / FAIL / BLOCKED

| Suite | PASS | FAIL | BLOCKED | Notes |
|---|---|---|---|---|
| Backend (Jest; real Postgres and Redis) | **152** | 0 | 0 | 17 suites, 27 s |
| Live API suite (run 10) | **369** | 0 | **8** | **311/311 operations exercised**; blocked = Stripe ×2, AI ×6 |
| Google Chrome suite | **73** | 0 | 0 | One clean run, 3.1 min |
| Isolated E2E (Playwright) | **48** | 0 | 0 | 1.5 min |
| Frontend unit (Vitest) | **28** | 0 | 0 | |
| Shared package, tracker guard (4), dependency audit | ✅ | 0 | 0 | No known vulnerabilities |
| Lint and typecheck (backend, frontend) | ✅ | 0 | — | Frontend: 3 React Compiler warnings |
| Backup → restore drill | ✅ | 0 | 0 | 90 tables and 2,697 rows identical; RLS on 65 tables survives the restore |

## Application defects found and fixed this round

| ID | Severity | Defect | Test that fails on the old code |
|---|---|---|---|
| BUG-IDEM-01 | High | Retries could create **duplicate health records**: 8 concurrent → 5 records | ✅ |
| BUG-OPS-04 | High | **Nightly backups would fail** under forced RLS | ✅ (drill) |
| BUG-NOTIF-01 | Medium | Reminders skipped after a scan more than 30 min late | ✅ |
| BUG-HTTP-01 | Medium | Proxy `ECONNRESET` (5 s keep-alive) | ✅ |

## Environment limitations (not app defects)

- Disk full and 12 GB swap: earlier failures, the killed web server, and 178–388 s test runs.
- iCloud eviction of project files.
- An overloaded laptop: the reminder scan ran 8–15 min late in run 9.

None of these reproduce on the now-healthy machine. Details and a cleanup plan: `REMAINING_ISSUES.md`.

## Running now

| | URL | Process |
|---|---|---|
| Backend API | http://localhost:4300/api/v1 (health `/health/ready`, Swagger `/api/docs`) | `node shecare-backend/dist.nosync/main.js` + `worker.js` on database `shecare_app_qa_run10` |
| Frontend | http://localhost:3300 | `next start -p 3300` (production build) |

```bash
export QA_RUN=qa_run10 QA_REDIS_DB=12; source qa/env.sh
bash qa/start-backend.sh          # API + worker on :4300
bash qa/start-web.sh              # web on :3300 (after `next build`)
```

## Data safety

- **No existing database was reset, dropped or truncated.** Each fresh run used a newly created database (`shecare_app_qa_run9`, `shecare_app_qa_run10`, `shecare_restore_drill_20261126`). Earlier QA data is untouched.
- The backend suite uses its own dedicated `shecare_app_test`, which its harness prepares at the start of every run, as it always has.
- Nothing was committed, pushed or deployed. The only deletion was the npm download cache, with your approval.

## What is NOT claimed

- Production scalability: laptop tests only.
- An external penetration test.
- HIPAA or other compliance.
- That Stripe, AI, SMTP, R2 or Sentry work with real credentials.
