# Google Chrome browser testing report

**26 Nov 2026.** Playwright driving the installed **Google Chrome** (`channel: 'chrome'`, not bundled Chromium) against the running app.

## Final run: 26 Nov 2026, **73/73 passed (3.1 min), in one clean run with no reruns**

Against the production build on :3300 and the API on :4300 with the run-10 data. The full list output is in `qa/logs/final/chrome.log`.

Earlier runs on the same day are kept below for history. Their failures happened while the disk was full or Chrome workers were killed by the OS; every one of those tests passes in the final run.

| | |
|---|---|
| Web | **http://localhost:3300**: the production build (`next build`, then `next start -p 3300` via `qa/start-web.sh`), proxying `/api/v1` to the API |
| API | **http://localhost:4300**: NestJS plus worker, run database `shecare_app_qa_run9` (created for this run) |
| Data | Created through the real API by the live API suite (run 9), plus new accounts created in the browser |
| Command | `export QA_RUN=qa_run9 QA_REDIS_DB=11; source qa/env.sh; cd shecare-frontend; playwright test -c playwright.chrome.config.ts` |

## Result

**Full run: 72 passed, 1 failed (5.9 min).** The failure was the mobile responsive test, at Chrome's `browser.newContext` step: *"Target page, context or browser has been closed"* while setting up. No page loaded and no assertion ran, so this was an environment failure (the laptop was under heavy memory pressure). **Rerun of that spec: 3/3 passed** at desktop, tablet and mobile widths, and passed again after the screenshot change below.

**Effective result: 73/73.** The failed attempt is recorded here and not hidden.

| Spec | Tests | What runs in Chrome |
|---|---|---|
| `setup.chrome.ts` | 11 | Real UI sign-in for every QA account: 6 members (one unverified) and the admin roles |
| `account.chrome.spec.ts` (**new**) | 4 | All 16 public pages render, with a link from home to registration. **Register in the UI → verification link from the real dev email outbox → sign in → onboarding → dashboard → sign out → private pages redirect and the API returns 401.** **Forgot password → real reset email → new password works, old one fails, the reset link is single-use.** Unknown account: generic sign-in error and the same neutral reset notice (no enumeration) |
| `member.chrome.spec.ts` | 11 | Dashboard with real data; cycle calendar and history match the API (edit and backdate a period); quick symptom log; timeline filters and pagination match the API; insight charts equal API values; PDF report generate and download; document upload → malware scan → download → delete; reviewed article with bookmark; privacy centre (consents, export, devices, data map); settings persist after refresh; session refresh, direct URL and logout |
| `records.chrome.spec.ts` | 1 per record type | For each record type: the list equals the API response, then create → edit → refresh → delete in the UI |
| `roles.chrome.spec.ts` | 28 | Admin, content editor, clinical reviewer, privacy officer and support: allowed and forbidden actions; audit log matches the API |
| `user-control.chrome.spec.ts` | 4 | Estimates off and on; hidden topics remembered; Undo toast plus Recently deleted restore; no upgrade prompts on 11 member pages |
| `responsive.chrome.spec.ts` (**new**) | 3 | 1440 / 820 / 390 px across 7 member pages: no horizontal overflow, navigation reachable, Quick log visible, no console errors and no 5xx |

## Against the development server (`next dev -p 3300`)

- **First run: 45 passed.** Then macOS killed the Playwright worker (SIGKILL) while the dev server was compacting its cache: 1 timed out, 4 failed at 0 ms, and 23 did not run.
- **Rerun of the affected specs (records, responsive, roles, user-control): 47/47 passed.**
- All 73 tests have passed against `next dev`, with no hydration warnings, console errors or API 5xx (any of these fails a test).

## What every page test also checks

- Console errors and uncaught page errors, which fail the test.
- Any `/api/v1` response with a 5xx status, which fails the test.
- Visible "undefined", "null", "NaN" or "[object Object]" text.
- UI values compared with the API response for the same account (no mock data).

## Evidence

Screenshots: `docs/evidence/chrome/`, for example:
- `journey-new-member-dashboard.png`
- `responsive-{desktop,tablet,mobile}-dashboard.png`
- `uc01-estimates-off.png`
- `uc03-recently-deleted.png`

Traces for failures: `qa/results/chrome-artifacts/`.

## Issues found in the browser this round

| Issue | Type | Fix |
|---|---|---|
| Recently deleted showed "Pcos journal" | App bug (Low) | Shared display labels |
| Forgot-password test looked for a heading; the page correctly shows a notice | Test bug | Selector fixed |
| Responsive screenshot captured loading skeletons | Evidence quality | Waits for data before capturing |

## Not covered

- Firefox and Safari.
- Real phones (viewport emulation only).
- Screen readers (axe checks run in the isolated E2E suite).

