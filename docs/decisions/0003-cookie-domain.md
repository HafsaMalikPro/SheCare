# 0003 — Cookie domain and API origin (G-03)

Date: 25 Nov 2026 · Status: accepted

- **Development / E2E:** the web app proxies `/api/v1/*` to the API (Next.js rewrite), so the browser sees one origin and the session cookie is first-party. Local signed file URLs can point at the web origin with `STORAGE_LOCAL_URL_BASE`.
- **Production:** web on `app.<domain>` (Vercel), API on `api.<domain>` (VPS behind Cloudflare). The browser calls `NEXT_PUBLIC_API_URL` with credentialed CORS restricted to the web origin. Cookies: `COOKIE_SECURE=true`, `SameSite=Lax`, `COOKIE_DOMAIN=.<domain>` so the `sc_auth` indicator is visible to the web app's route proxy. The session cookie stays HttpOnly.
- CSRF: Origin allowlist plus double-submit token (`sc_csrf` cookie echoed as `X-CSRF-Token`).
- The web CSP `connect-src` lists only `'self'`, the API origin and the R2 origin (`NEXT_PUBLIC_STORAGE_ORIGIN`).

Open: the registrable domain itself (G-22, trademark/domain clearance).
