# Remaining issues

Updated 26 Nov 2026 (final QA closure). Everything resolvable without credentials or your approval has been fixed and verified. What is left is below.

## Application defects

**None open.** The 4 found in this round are fixed, each with a regression test that fails on the old code (`BUGS_FOUND_AND_FIXED.md`):
- BUG-IDEM-01: duplicate records on retry;
- BUG-NOTIF-01: skipped reminders after a late scan;
- BUG-HTTP-01: proxy ECONNRESET;
- BUG-OPS-04: backups failing under RLS.

## Hardening recommendation (not a defect; needs your decision)

- **RLS is "allow when unscoped".** Inside a member's request, Postgres limits every query to her rows. Worker and admin paths run without a member and see all rows by design.
- A stricter "deny unless explicitly scoped" policy would also catch an unscoped query in a member code path. It is an architectural change touching every worker and admin query, so it wasn't made without approval.

## Blocked: external credentials (nothing faked, no production keys used)

| Service | Exact configuration needed (API env) | Testable today without it |
|---|---|---|
| **Stripe** | `STRIPE_SECRET_KEY` (test-mode key), `STRIPE_WEBHOOK_SECRET` (from `stripe listen`/dashboard); plans need `providerPriceId` set via `POST /admin/plans` | ✅ Checkout returns 503 `PAYMENTS_NOT_CONFIGURED`; webhook signature checks and idempotency pass with a test secret in backend tests. **Blocked:** a real Checkout session and a Stripe-signed event |
| **AI provider** | `AI_PROVIDER=anthropic`, `ANTHROPIC_API_KEY`, optional `AI_MODEL` (default `claude-opus-5-5`), plus the `ai_assistant` feature flag, which the clinical readiness gate (§19.3) keeps off | ✅ Refusal paths, consent and safety filters. **Blocked:** 6 functional assistant operations |
| **SMTP** | `MAIL_DRIVER=smtp`, `SMTP_URL=smtp(s)://user:pass@host:port`, `MAIL_FROM`; DNS SPF/DKIM/DMARC for the sending domain | ✅ The real worker writes every email to the dev outbox; the adapter is verified against a local SMTP sink. **Blocked:** delivery through a real provider |
| **Cloudflare R2** | `STORAGE_DRIVER=s3`, `S3_ENDPOINT=https://<account>.r2.cloudflarestorage.com`, `S3_BUCKET`, `S3_REGION=auto`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` (bucket-scoped token), `STORAGE_SIGNING_SECRET`; backups also need a separate bucket and `AGE_RECIPIENT` | ✅ Uploads, scanning and signed downloads with the local driver. **Prepared:** `restore-drill.sh` and `backup.sh` only need the bucket. **Blocked:** a real R2 round-trip |
| **Sentry** | `SENTRY_DSN` (https URL), optional `SHECARE_RELEASE` | ✅ Event scrubbing and envelope verified against a local endpoint. **Blocked:** events reaching Sentry |

Production also refuses to start unless `MALWARE_SCANNER=clamav` (with `CLAMAV_HOST`/`CLAMAV_PORT`), the S3 driver and SMTP are set (config guards in `configuration.ts`).

## Not done: needs people or infrastructure

- An external penetration test and a ZAP/DAST scan (needs staging).
- Load testing on production-equivalent hardware. Laptop results: 0% errors up to 1,000 virtual users, but p95 latency meets the target only at 100. **Production scalability is not claimed.**
- Clinical content review; legal review and DPIA.
- Firefox and Safari, real phones, a screen-reader review by a person.

## Your machine (environment, not the app)

| Finding | Detail |
|---|---|
| Disk nearly full | It fell to **1 GB free** during testing. macOS swap grew to **12 GB**, and swap shares the disk. With your approval the npm cache was cleared (18 GB), leaving **about 23 GB free** now |
| iCloud evicting project files | "Optimize Mac Storage" is on and the repo lives in iCloud-synced `~/Desktop`. Hundreds of source files were evicted repeatedly; builds stalled; test processes and dev servers were killed |
| Memory | 8 GB RAM, with SheCare, PetCare, VS Code, Chrome, Slack and Teams all running |

**Recommended plan. Nothing here is done without your approval:**
1. Move the repo to `~/Projects/SheCare`, next to PetCare and outside iCloud. Stop the servers first; `mv` within the same disk is instant; then rerun `pnpm install` so the paths resolve.
2. Optional regenerable space:
   - Docker Desktop's 37 GB disk image (SheCare's Postgres and Redis are **not** in Docker, so its QA data is unaffected; check other projects first);
   - Yarn cache (5.4 GB);
   - SheCare's `.next-dev.nosync` (1.1 GB).
3. Keep at least 20 GB free while running the suites.
