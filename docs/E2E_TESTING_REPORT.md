# End-to-end testing report

26 Nov 2026. Two independent E2E layers, both against the **real** API, worker, PostgreSQL and Redis. Nothing is mocked.

## 1. Isolated E2E suite (Playwright, bundled Chromium)

| | |
|---|---|
| Stack | Its own database `shecare_app_e2e`, API on :4100, web on :3100 (production build `pnpm build:e2e`); Playwright starts and stops it |
| Command | `cd shecare-frontend && pnpm build:e2e && playwright test` |
| **Result** | **48/48 passed** (final run on 26 Nov: 1.5 min, after all fixes) |

Covers the 9 critical journeys:
1. Register, verify, sign in, onboarding. Includes the new "Show period estimates" choice, which is saved and respected.
2. Cycle.
3. Logging and timeline.
4. Life stages.
5. Privacy, export and deletion.
6. Documents.
7. Session expiry keeps unsaved drafts.
8. Cross-user isolation.
9. Logout.

It also covers every public and private page with axe accessibility checks, reports and admin, and mobile layout at 360 px.

**Build note:** the E2E production build crashed three times today (Turbopack's PostCSS worker was killed with SIGKILL). Moving the E2E build's Turbopack cache aside fixed it, and the build then compiled in 9 s. A damaged cache on a memory-starved machine is the likely cause. The old cache was moved, not deleted.

## 2. Google Chrome QA suite (installed Google Chrome)

See `CHROME_BROWSER_TESTING_REPORT.md`. **Final run: 73/73 passed in one clean run.**

## Journeys verified end to end

| Journey | Where |
|---|---|
| Register → email verification (real dev outbox) → sign in → onboarding → dashboard | E2E 01; Chrome `account` |
| Forgot password → reset email → new password; old password and reused link refused | Chrome `account` |
| Profile edit persists after refresh | Chrome `member` (settings) |
| Create, edit and delete every record type; UI equals the API; persisted after refresh | Chrome `records`; E2E 03/04 |
| Calendar: edit and backdate a period | Chrome `member` (cycle) |
| Notifications and settings | Chrome `member`; API suite |
| Logout → private pages redirect; API returns 401; login again | E2E 09; Chrome `account` and `member` |
| User B cannot reach User A's data | E2E 08; API suite (153 scenarios) |
| Desktop, tablet and mobile layouts | Chrome `responsive` (1440/820/390); E2E responsive (360) |
