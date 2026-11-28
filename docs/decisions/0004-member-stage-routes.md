# 0004 — Member life-stage workspaces live under `/my/*`

Date: 25 Nov 2026 · Status: accepted

## Context

§13.2 lists both public SEO pages (`/pcos`, `/fertility`, `/pregnancy`, `/postpartum`, `/menopause`) and member workspaces at the same paths. Next.js cannot serve two pages at one path, so the production build failed, and the route-protection proxy treated the public pages as private (visitors were redirected to sign-in, breaking FR-WEB-01/02).

## Decision

- Public pages keep the root paths (indexed, cached, FR-WEB-01).
- Member workspaces move to `/my/pcos`, `/my/fertility`, `/my/pregnancy`, `/my/pregnancy/[id]`, `/my/postpartum`, `/my/menopause` (private, `no-store`, `noindex`).
- Spec routes that are sections of a combined page redirect to the section: `/cycle/periods → /cycle?tab=periods`, `/nutrition → /wellness?tab=nutrition`, `/exercise → /wellness?tab=exercise`. Every tabbed page keeps its tab in `?tab=` so sections are linkable.

## Consequences

The API is unchanged. The route map in `PROJECT_DOCUMENTATION.md` §13.2 is updated. Covered by `e2e/10-pages.spec.ts` and `src/lib/__tests__/proxy.test.ts`.
