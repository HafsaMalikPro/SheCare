# Production readiness report

Updated 26 Nov 2026.

## Verdict: **not ready to launch.** The engineering is ready for a staging deployment.

The code, tests and deployment artefacts are in place. The things that stop a launch are not code. They are accounts, infrastructure, a load test on real hardware, and legal and clinical sign-off (`REMAINING_ISSUES.md` B1–B11). Nothing has been deployed, and no live infrastructure was changed.

| Area | State | Evidence |
|---|---|---|
| Functionality | Phases 1–5 and 7 built | `IMPLEMENTATION_STATUS.md` |
| API correctness | 308 operations exercised: 366 PASS, 0 FAIL, 8 BLOCKED (Stripe checkout and webhook, AI assistant). These are the run-7 figures; that run predates `/trash` | `API_SECURITY_REPORT.md` |
| Backend tests | 142 passing (unit and integration, against real Postgres and Redis) | `FINAL_APPLICATION_STATUS.md` |
| Frontend tests | 26 unit tests; Google Chrome QA suite (see `FINAL_APPLICATION_STATUS.md` for the latest run) | `FINAL_APPLICATION_STATUS.md` |
| Security | RLS on 65 tables; CSRF plus Origin checks; hashed sessions; throttling; field encryption; scrubbed logs; strict validation; production config guards; `pnpm audit` clean | `SECURITY_HARDENING_REPORT.md`, `competitor-research/SECURITY_REVIEW.md` |
| Scalability | 0% errors up to 1,000 members on one laptop, but latency exceeds the targets above 100. **Not proven at scale** | `SCALABILITY_AND_LOAD_TEST_REPORT.md` |
| Deployment | Compose for production, Caddy, migrate service, role SQL, env templates, backup script. **Never run on a real server** | `DEPLOYMENT_GUIDE.md`, `ENVIRONMENT_CONFIGURATION.md` |
| Backups | Script written. **The restore drill has not been done** (B7) | — |
| Observability | Structured logs, security events, and a Sentry adapter verified against a local endpoint. **No real DSN** | — |
| Third-party services | SMTP, R2, Sentry, Stripe and Anthropic: adapters are built, but **none has been verified with real credentials** | — |
| Legal and clinical | Not started (B9, B10). No regulatory compliance is claimed | — |

## Minimum steps to a staging launch

1. B1–B4: domain, VPS, Vercel and R2.
2. Deploy to staging with `DEPLOYMENT_GUIDE.md`, then do the restore drill (B7).
3. Run the load test on staging (B11).
4. Run a ZAP baseline and an external penetration test (B8).
5. Get clinical content review (B9) and legal review (B10) before any real health data is collected.
