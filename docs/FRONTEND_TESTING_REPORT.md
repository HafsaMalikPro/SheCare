# Frontend testing report

26 Nov 2026. `shecare-frontend` (Next.js 16).

| Check | Command | Result |
|---|---|---|
| Production build | `next build` (QA, :3300) and `pnpm build:e2e` (:3100) | ✅ Compiles. The E2E build first needed its stale Turbopack cache moved aside (see `E2E_TESTING_REPORT.md`) |
| Development server | `next dev -p 3300` (the project script uses port 3000, which another local project was using) | ✅ Starts; first compile took 128 s on this machine, then every route compiled in under 1 s |
| Typecheck | `tsc --noEmit` | ✅ Clean |
| Lint | `eslint .` | ✅ 0 errors, 3 warnings (React Compiler "compilation skipped" notices) |
| Unit and component tests (Vitest + RTL) | `vitest run` | ✅ 26/26 |
| Isolated E2E (Playwright) | `playwright test` | ✅ 48/48 |
| Google Chrome QA suite | `playwright test -c playwright.chrome.config.ts` | ✅ 73/73 effective (see the Chrome report) |
| Environment variables | `next.config.ts` build guard | ✅ No secret-like `NEXT_PUBLIC_*`; the API is reached through the same-origin `/api/v1` rewrite (`API_INTERNAL_URL`) |
| Runtime errors, hydration, failed requests | Every Chrome test fails on a console error, page error or API 5xx | ✅ None on the production build; dev-mode result in `FINAL_APPLICATION_STATUS.md` |

## Pages tested

- **Public:** `/`, features, how-it-works, life-stages, pcos, fertility, pregnancy, postpartum, menopause, pricing, privacy-security, resources, help, about, contact, medical-disclaimer.
- **Auth:** register, verify-email, login, forgot-password, reset-password, session-expired.
- **Member:** dashboard, cycle, symptoms, mood, sleep, measurements, timeline, insights, reports, documents, education, appointments, medications, privacy, settings, onboarding, and `/my/{pcos,fertility,pregnancy,postpartum,menopause}`.
- **Admin:** users, content and review, flags, audit, support, subscriptions.
