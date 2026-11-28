# Testing report: complaint-driven improvements

Run 26 Nov 2026. Every test below ran against real Postgres and Redis, or in real Google Chrome against the production build. No security control was bypassed and no existing test was weakened. One test (`rate-limits`, "hashed keys") was **rewritten** because its first version asserted a key format the guard does not use. The new version checks the actual security property: no session token appears in any Redis key.

## New tests

| Improvement | Backend integration | Chrome | Result |
|---|---|---|---|
| UC-01 estimates off | `user-control.int-spec.ts` (2) | `user-control.chrome.spec.ts` UC-01 | ✅ |
| UC-02 hidden topics | `user-control.int-spec.ts` (3) | UC-02 | ✅ |
| UC-03 Recently deleted | `trash.int-spec.ts` (8) | UC-03 (Undo toast and Privacy Center restore) | ✅ |
| UC-03 API | live API suite: `GET /trash`, `POST /trash/{id}/restore`, `DELETE /trash/{id}` | — | see `docs/FINAL_APPLICATION_STATUS.md` |
| UC-04 disabled notifications stay silent | `user-control.int-spec.ts` (1) | — | ✅ |
| UC-05 no upsell in member pages | — | UC-05 (11 pages) | ✅ |
| UC-08 estimates pause during a recorded pregnancy | `user-control.int-spec.ts` (2) | — | ✅ |
| RLS covers the new table | `rls.int-spec.ts` (count updated 64 → 65; policy and model lists must match) | — | ✅ |

## Regression runs after the changes

| Suite | Result |
|---|---|
| Backend (Jest), all 16 suites | 142/142 |
| Frontend (Vitest) | 26/26 |
| Isolated E2E (Playwright) | 47/47 (second run; see `docs/FRONTEND_TESTING_REPORT.md` for the transient first run) |
| Google Chrome QA suite, all specs | 66/66 |

## Bugs found by these tests and fixed

| Bug | Fix |
|---|---|
| `GET /predictions/period` ignored the "show estimates" setting | `latest()` returns `status: 'off'` |
| "Recently deleted" list showed "Pcos journal" | Uses the shared `RECORD_TYPE_LABELS` |
| Test fixtures: published content needs reviewer fields; list `limit` max is 50; pregnancy update needs `version` | Fixtures corrected (the app's validation was right) |
