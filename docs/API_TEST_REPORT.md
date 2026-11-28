# API test report

Every API operation with its recorded scenarios (success, validation, auth, ownership, concurrency). Same evidence as `API_SECURITY_REPORT.md`.

Generated from the recorded live run: `qa/results/api-results-run11.json` (run at 2026-11-26T17:30:01.024Z, 15 min, against the running development stack with **PostgreSQL row-level security enabled**, real rate limits, CSRF and sessions). Regenerate with `tsx qa/report/gen-api-report.ts qa/results/api-results-run11.json`.

## Summary

| | Count |
|---|---|
| API operations discovered (OpenAPI 306 + health 2 + signed file transfer 2 + provider webhook 1) | **311** |
| Operations exercised against the live server | **311** |
| Recorded scenarios | **377** |
| PASS | **369** |
| FAIL | **0** |
| BLOCKED (external credentials) | **8** |
| Rate-limit waits honoured (no bypass) | 3 |

## Security scenario coverage

| Category (keyword match on scenario text; one scenario can count in several) | Scenarios |
|---|---|
| Unauthenticated (401) | 34 |
| Other user’s records / manipulated IDs (404) | 153 |
| Role / privilege (403) | 39 |
| Validation / malicious payloads (400/422) | 113 |
| Concurrency / duplicates (409, idempotency) | 70 |
| Rate limiting (429) | 1 |
| CSRF / origin | 5 |

Auth column: **public** (no session), **session** (any signed-in account), **verified session + owner** (verified email; the record must belong to the caller, enforced in the service, the repository query **and** PostgreSQL RLS), **admin RBAC** (role permission, audited), **signed URL** / **signature** (HMAC or provider signature).

## Per-endpoint results

| Module | Method | Endpoint | Auth | Scenario | Expected | Actual | Status |
|---|---|---|---|---|---|---|---|
| admin | GET | `/admin/ai/prompts` | admin RBAC | list prompt versions | contains v1 | as expected | ✅ PASS |
| admin | POST | `/admin/ai/prompts` | admin RBAC | store prompt version; too short | 201; 400 | as expected | ✅ PASS |
| admin | POST | `/admin/ai/prompts/{id}/activate` | admin RBAC | activate; member forbidden | 200; 403 | as expected | ✅ PASS |
| admin | GET | `/admin/ai/readiness` | admin RBAC | readiness checklist; member forbidden | 200 gate items; 403 | as expected | ✅ PASS |
| admin | GET | `/admin/audit-logs` | admin RBAC | filter by subject; privacy officer allowed; editor forbidden | 200 entries; 403 | as expected | ✅ PASS |
| admin | POST | `/admin/categories` | admin RBAC | clinical reviewer (content.publish) adds; editor, super admin and member cannot | 201; 403 ×3 | as expected | ✅ PASS |
| admin | GET | `/admin/content` | admin RBAC | editor list with workflow state | article published | as expected | ✅ PASS |
| admin | POST | `/admin/content` | admin RBAC | editor creates article; member forbidden; bad slug | 201; 403; 400 | as expected | ✅ PASS |
| admin | GET | `/admin/content/{id}` | admin RBAC | detail with versions and reviews | 200 | as expected | ✅ PASS |
| admin | POST | `/admin/content/{id}/archive` | admin RBAC | editor cannot archive; reviewer archives | 403; 200 | as expected | ✅ PASS |
| admin | POST | `/admin/content/{id}/versions` | admin RBAC | editor drafts version 1 citing a source | 201 draft | as expected | ✅ PASS |
| admin | PUT | `/admin/content/versions/{versionId}` | admin RBAC | editor edits draft; reviewer-only fields ignored | 200 | as expected | ✅ PASS |
| admin | PUT | `/admin/content/versions/{versionId}` | admin RBAC | published version is immutable | 409 CONTENT_VERSION_IMMUTABLE | as expected | ✅ PASS |
| admin | POST | `/admin/content/versions/{versionId}/publish` | admin RBAC | NN-6: unreviewed draft cannot be published | 409/400/403 | as expected | ✅ PASS |
| admin | POST | `/admin/content/versions/{versionId}/publish` | admin RBAC | editor cannot publish; reviewer publishes approved version | 403; 200 | as expected | ✅ PASS |
| admin | POST | `/admin/content/versions/{versionId}/reviews` | admin RBAC | editor cannot review own; reviewer approves with credentials | 403; 201 approved | as expected | ✅ PASS |
| admin | POST | `/admin/content/versions/{versionId}/submit` | admin RBAC | editor submits for review | 200 in_review | as expected | ✅ PASS |
| admin | GET | `/admin/feature-flags` | admin RBAC | super admin only | 200 flags; 403 for reviewer | as expected | ✅ PASS |
| admin | PATCH | `/admin/feature-flags/{key}` | admin RBAC | toggle csv_import off/on; unknown flag | 200; 404/400 | as expected | ✅ PASS |
| admin | GET | `/admin/privacy-requests` | admin RBAC | privacy officer sees requests; super admin does not (separation) | 200; 403 | as expected | ✅ PASS |
| admin | POST | `/admin/privacy-requests/users/{userId}/access` | admin RBAC | scoped access needs a reason, is audited and visible to the user | 200 counts; 400 short reason; DataAccessEvent for Amara | as expected | ✅ PASS |
| admin | GET | `/admin/reviewer-profile` | admin RBAC | read credentials | MRCOG present | as expected | ✅ PASS |
| admin | PUT | `/admin/reviewer-profile` | admin RBAC | reviewer records credentials | 200 | as expected | ✅ PASS |
| admin | GET | `/admin/sources` | admin RBAC | list sources | contains NHS source | as expected | ✅ PASS |
| admin | POST | `/admin/sources` | admin RBAC | add reviewed source (https only); http rejected; member forbidden | 201; 400; 403 | as expected | ✅ PASS |
| admin | GET | `/admin/system/health` | admin RBAC | super admin: db/redis/queues/DLQ; member forbidden | 200; 403 | as expected | ✅ PASS |
| admin | GET | `/admin/users` | admin RBAC | super admin: metadata only; support agent allowed; member/editor forbidden | 200 without health data; 403 | as expected | ✅ PASS |
| admin | GET | `/admin/users` | admin RBAC | encrypted fields: condition notes are ciphertext at rest | DB value is not plaintext | as expected | ✅ PASS |
| admin | POST | `/admin/users/{id}/roles` | admin RBAC | super admin grants support_agent to Sofia then revokes; others forbidden | 200 ×2; 403 | as expected | ✅ PASS |
| appointments | GET | `/appointments` | verified session + owner | list own records with cursor pagination; other user sees none | 6 rows; limit=1 has nextCursor; B empty | as expected | ✅ PASS |
| appointments | POST | `/appointments` | verified session + owner | create 6 realistic appointment records | 201 each, uuid id, version 1 | 6 created; future-dated log rejected: false | ✅ PASS |
| appointments | POST | `/appointments` | verified session + owner | invalid body / anonymous | 400 VALIDATION_FAILED with details; 401 | as expected | ✅ PASS |
| appointments | DELETE | `/appointments/{id}` | verified session + owner | other user; owner; read after delete | 404; 204; 404 | as expected | ✅ PASS |
| appointments | GET | `/appointments/{id}` | verified session + owner | read own; other user; unknown id | 200 typed fields; 404; 404 | as expected | ✅ PASS |
| appointments | PATCH | `/appointments/{id}` | verified session + owner | update with version; stale version; other user; invalid | 200 v2 persisted; 409; 404; 400 | as expected | ✅ PASS |
| appointments | GET | `/appointments/{id}/history` | verified session + owner | audit history; other user | created + updated (field names only); 404 | as expected | ✅ PASS |
| appointments | GET | `/clinicians` | verified session + owner | list own records with cursor pagination; other user sees none | 2 rows; limit=1 has nextCursor; B empty | as expected | ✅ PASS |
| appointments | POST | `/clinicians` | verified session + owner | create 2 realistic clinician records | 201 each, uuid id, version 1 | 2 created; future-dated log rejected: false | ✅ PASS |
| appointments | POST | `/clinicians` | verified session + owner | invalid body / anonymous | 400 VALIDATION_FAILED with details; 401 | as expected | ✅ PASS |
| appointments | DELETE | `/clinicians/{id}` | verified session + owner | other user; owner; read after delete | 404; 204; 404 | as expected | ✅ PASS |
| appointments | GET | `/clinicians/{id}` | verified session + owner | read own; other user; unknown id | 200 typed fields; 404; 404 | as expected | ✅ PASS |
| appointments | PATCH | `/clinicians/{id}` | verified session + owner | update with version; stale version; other user; invalid | 200 v2 persisted; 409; 404; 400 | as expected | ✅ PASS |
| appointments | GET | `/clinicians/{id}/history` | verified session + owner | audit history; other user | created + updated (field names only); 404 | as expected | ✅ PASS |
| assistant | GET | `/assistant/conversations` | session | disabled while the feature flag is off (NN-6) | 403 FEATURE_DISABLED (or 404 for unknown id) | as expected | ✅ PASS |
| assistant | GET | `/assistant/conversations` | session | functional assistant conversation | — | AI provider not configured (AI_PROVIDER=none, no ANTHROPIC_API_KEY) and the clinical AI readiness gate (§19.3) is not signed off | ⛔ BLOCKED |
| assistant | POST | `/assistant/conversations` | session | disabled while the feature flag is off (NN-6) | 403 FEATURE_DISABLED (or 404 for unknown id) | as expected | ✅ PASS |
| assistant | POST | `/assistant/conversations` | session | functional assistant conversation | — | AI provider not configured (AI_PROVIDER=none, no ANTHROPIC_API_KEY) and the clinical AI readiness gate (§19.3) is not signed off | ⛔ BLOCKED |
| assistant | DELETE | `/assistant/conversations/{id}` | session | disabled while the feature flag is off (NN-6) | 403 FEATURE_DISABLED (or 404 for unknown id) | as expected | ✅ PASS |
| assistant | DELETE | `/assistant/conversations/{id}` | session | functional assistant conversation | — | AI provider not configured (AI_PROVIDER=none, no ANTHROPIC_API_KEY) and the clinical AI readiness gate (§19.3) is not signed off | ⛔ BLOCKED |
| assistant | GET | `/assistant/conversations/{id}` | session | disabled while the feature flag is off (NN-6) | 403 FEATURE_DISABLED (or 404 for unknown id) | as expected | ✅ PASS |
| assistant | GET | `/assistant/conversations/{id}` | session | functional assistant conversation | — | AI provider not configured (AI_PROVIDER=none, no ANTHROPIC_API_KEY) and the clinical AI readiness gate (§19.3) is not signed off | ⛔ BLOCKED |
| assistant | POST | `/assistant/conversations/{id}/messages` | session | disabled while the feature flag is off (NN-6) | 403 FEATURE_DISABLED (or 404 for unknown id) | as expected | ✅ PASS |
| assistant | POST | `/assistant/conversations/{id}/messages` | session | functional assistant conversation | — | AI provider not configured (AI_PROVIDER=none, no ANTHROPIC_API_KEY) and the clinical AI readiness gate (§19.3) is not signed off | ⛔ BLOCKED |
| assistant | POST | `/assistant/messages/{id}/feedback` | session | disabled while the feature flag is off (NN-6) | 403 FEATURE_DISABLED (or 404 for unknown id) | as expected | ✅ PASS |
| assistant | POST | `/assistant/messages/{id}/feedback` | session | functional assistant conversation | — | AI provider not configured (AI_PROVIDER=none, no ANTHROPIC_API_KEY) and the clinical AI readiness gate (§19.3) is not signed off | ⛔ BLOCKED |
| assistant | GET | `/assistant/status` | session | flag off by default (AI readiness gate) | 200 enabled=false | as expected | ✅ PASS |
| auth | GET | `/auth/csrf` | public | issues a CSRF cookie | 200 + sc_csrf cookie | as expected | ✅ PASS |
| auth | POST | `/auth/email/change` | session | requires current password; sends verification to the new address | 4xx on wrong password; 200/202 and email to new address | as expected | ✅ PASS |
| auth | POST | `/auth/login` | public | valid credentials | 200, HttpOnly session cookie, user payload | as expected | ✅ PASS |
| auth | POST | `/auth/login` | public | wrong password vs unknown email | same 401 status, code and message | as expected | ✅ PASS |
| auth | POST | `/auth/logout` | session | revokes current session server-side | 200/204; same cookie then 401 | as expected | ✅ PASS |
| auth | POST | `/auth/password/change` | session | wrong current password / success | 4xx; then 200 and sign-in with new password | as expected | ✅ PASS |
| auth | POST | `/auth/password/forgot` | public | known and unknown email | 202 both (no enumeration); reset email only for known | as expected | ✅ PASS |
| auth | POST | `/auth/password/forgot` | public | rate limit (5/min per IP) | 429 RATE_LIMITED after the limit, with Retry-After | as expected | ✅ PASS |
| auth | POST | `/auth/password/reset` | public | valid token sets password and revokes all sessions; token single-use | 200; old session 401; reuse 400 | as expected | ✅ PASS |
| auth | POST | `/auth/refresh` | session | rotates the session token | 200, new sc_session, old token stops working | as expected | ✅ PASS |
| auth | POST | `/auth/refresh` | session | anonymous | 401 | as expected | ✅ PASS |
| auth | POST | `/auth/register` | public | invalid email / short password / missing 18+ | 400 VALIDATION_FAILED with field details | as expected | ✅ PASS |
| auth | POST | `/auth/register` | public | 11 realistic accounts registered (5/min limit honoured) | 202 each; verification email sent | 11 accounts, throttled waits so far: 2 | ✅ PASS |
| auth | POST | `/auth/register` | public | duplicate email | 202 generic (no account enumeration), no second account | as expected | ✅ PASS |
| auth | POST | `/auth/verify-email` | public | valid token (via real email from the worker) | 200, emailVerifiedAt set | as expected | ✅ PASS |
| auth | POST | `/auth/verify-email` | public | reused / bogus token | 400 or 410 invalid token | as expected | ✅ PASS |
| auth | POST | `/auth/verify-email/resend` | session | unverified user requests a new link | 202 and a new email | as expected | ✅ PASS |
| auth | POST | `/auth/verify-email/resend` | session | anonymous | 401 | as expected | ✅ PASS |
| auth | DELETE | `/sessions` | session | log out everywhere except current | other sessions revoked, current still valid | as expected | ✅ PASS |
| auth | GET | `/sessions` | session | lists own active sessions without token hashes | 200 array with current flag | as expected | ✅ PASS |
| auth | DELETE | `/sessions/{id}` | session | revoke another of my sessions; cannot revoke someone else’s | 200/204; foreign id 404 | as expected | ✅ PASS |
| content | GET | `/content` | public | public library shows only published content with reviewer + sources | article listed | as expected | ✅ PASS |
| content | GET | `/content/{slug}` | public | public article: sources, reviewer credentials, version; unknown slug | 200; 404 | as expected | ✅ PASS |
| content | GET | `/content/bookmarks` | public | own bookmarks | contains the article | as expected | ✅ PASS |
| content | POST | `/content/bookmarks` | verified session + owner | member bookmarks; anonymous | 201; 401 | as expected | ✅ PASS |
| content | DELETE | `/content/bookmarks/{articleId}` | verified session + owner | remove bookmark | 204 | as expected | ✅ PASS |
| content | GET | `/content/categories` | public | public categories | 200 list | as expected | ✅ PASS |
| cycle | GET | `/cycles` | verified session + owner | derived cycle history from confirmed entries only | 13 complete cycles with the seeded lengths | as expected | ✅ PASS |
| cycle | GET | `/cycles/calendar` | verified session + owner | month range; missing/invalid range | 200 typed items (confirmed_period/estimated_period); 400 | as expected | ✅ PASS |
| cycle | GET | `/period-entries` | verified session + owner | cursor pagination over 14 entries | limit=5 → 3 pages, no duplicates, newest first | as expected | ✅ PASS |
| cycle | GET | `/period-entries` | verified session + owner | invalid cursor | 400 (not 500) | as expected | ✅ PASS |
| cycle | POST | `/period-entries` | verified session + owner | 14 backdated periods with per-day flow (Idempotency-Key) | 201 each, version 1, confirmed | as expected | ✅ PASS |
| cycle | POST | `/period-entries` | verified session + owner | idempotent replay returns the same entry | 201 + Idempotent-Replay: true; no duplicate row | as expected | ✅ PASS |
| cycle | POST | `/period-entries` | verified session + owner | overlap, end before start, future start, invalid date | 409 PERIOD_ENTRY_OVERLAP; 400/422 for the rest | as expected | ✅ PASS |
| cycle | POST | `/period-entries` | verified session + owner | unverified user cannot write health data | 403 EMAIL_NOT_VERIFIED | as expected | ✅ PASS |
| cycle | DELETE | `/period-entries/{id}` | verified session + owner | other user 404; owner 204; then 404 | 404, 204, 404 | as expected | ✅ PASS |
| cycle | GET | `/period-entries/{id}` | verified session + owner | own entry / other user / malformed id | 200 with flows; 404; 404 (malformed id never reveals anything) | as expected | ✅ PASS |
| cycle | PATCH | `/period-entries/{id}` | verified session + owner | edit with version; stale version; other user | 200 v2; 409 VERSION_CONFLICT; 404 | as expected | ✅ PASS |
| cycle | GET | `/period-entries/{id}/history` | verified session + owner | correction history | created + updated with changed field names only (no values) | as expected | ✅ PASS |
| cycle | GET | `/spotting-entries` | verified session + owner | list own records with cursor pagination; other user sees none | 6 rows; limit=1 has nextCursor; B empty | as expected | ✅ PASS |
| cycle | POST | `/spotting-entries` | verified session + owner | create 6 realistic spotting records | 201 each, uuid id, version 1 | 6 created; future-dated log rejected: true | ✅ PASS |
| cycle | POST | `/spotting-entries` | verified session + owner | invalid body / anonymous | 400 VALIDATION_FAILED with details; 401 | as expected | ✅ PASS |
| cycle | DELETE | `/spotting-entries/{id}` | verified session + owner | other user; owner; read after delete | 404; 204; 404 | as expected | ✅ PASS |
| cycle | GET | `/spotting-entries/{id}` | verified session + owner | read own; other user; unknown id | 200 typed fields; 404; 404 | as expected | ✅ PASS |
| cycle | PATCH | `/spotting-entries/{id}` | verified session + owner | update with version; stale version; other user; invalid | 200 v2 persisted; 409; 404; 400 | as expected | ✅ PASS |
| cycle | GET | `/spotting-entries/{id}/history` | verified session + owner | audit history; other user | created + updated (field names only); 404 | as expected | ✅ PASS |
| documents | GET | `/documents` | verified session + owner | list own documents (no public URLs/keys) | array, no storage keys | as expected | ✅ PASS |
| documents | DELETE | `/documents/{id}` | verified session + owner | other user; owner | 404; 204 | as expected | ✅ PASS |
| documents | GET | `/documents/{id}/download-url` | verified session + owner | signed GET + file; other user; access logged | 200 short-lived URL; bytes match; 404; DocumentAccessLog row | as expected | ✅ PASS |
| documents | POST | `/documents/complete` | verified session + owner | complete own; other user | 200 pending_scan → available; 404 | as expected | ✅ PASS |
| documents | POST | `/documents/complete` | verified session + owner | disguised executable (MZ header named .pdf) | rejected after scan, never downloadable | as expected | ✅ PASS |
| documents | POST | `/documents/upload-url` | verified session + owner | valid PDF; disallowed type; too large | 201 signed PUT URL; 400; 400 | as expected | ✅ PASS |
| documents | GET | `/files/{token}` | signed URL | expired/invalid token | 4xx | as expected | ✅ PASS |
| documents | PUT | `/files/{token}` | signed URL | upload bytes to signed URL; tampered token | 200/204; 4xx | as expected | ✅ PASS |
| fertility | GET | `/fertility/bbt` | verified session + owner | list own records with cursor pagination; other user sees none | 6 rows; limit=1 has nextCursor; B empty | as expected | ✅ PASS |
| fertility | POST | `/fertility/bbt` | verified session + owner | create 6 realistic bbt records | 201 each, uuid id, version 1 | 6 created; future-dated log rejected: true | ✅ PASS |
| fertility | POST | `/fertility/bbt` | verified session + owner | invalid body / anonymous | 400 VALIDATION_FAILED with details; 401 | as expected | ✅ PASS |
| fertility | DELETE | `/fertility/bbt/{id}` | verified session + owner | other user; owner; read after delete | 404; 204; 404 | as expected | ✅ PASS |
| fertility | GET | `/fertility/bbt/{id}` | verified session + owner | read own; other user; unknown id | 200 typed fields; 404; 404 | as expected | ✅ PASS |
| fertility | PATCH | `/fertility/bbt/{id}` | verified session + owner | update with version; stale version; other user; invalid | 200 v2 persisted; 409; 404; 400 | as expected | ✅ PASS |
| fertility | GET | `/fertility/bbt/{id}/history` | verified session + owner | audit history; other user | created + updated (field names only); 404 | as expected | ✅ PASS |
| fertility | GET | `/fertility/cervical-mucus` | verified session + owner | list own records with cursor pagination; other user sees none | 6 rows; limit=1 has nextCursor; B empty | as expected | ✅ PASS |
| fertility | POST | `/fertility/cervical-mucus` | verified session + owner | create 6 realistic cervical_mucus records | 201 each, uuid id, version 1 | 6 created; future-dated log rejected: true | ✅ PASS |
| fertility | POST | `/fertility/cervical-mucus` | verified session + owner | invalid body / anonymous | 400 VALIDATION_FAILED with details; 401 | as expected | ✅ PASS |
| fertility | DELETE | `/fertility/cervical-mucus/{id}` | verified session + owner | other user; owner; read after delete | 404; 204; 404 | as expected | ✅ PASS |
| fertility | GET | `/fertility/cervical-mucus/{id}` | verified session + owner | read own; other user; unknown id | 200 typed fields; 404; 404 | as expected | ✅ PASS |
| fertility | PATCH | `/fertility/cervical-mucus/{id}` | verified session + owner | update with version; stale version; other user; invalid | 200 v2 persisted; 409; 404; 400 | as expected | ✅ PASS |
| fertility | GET | `/fertility/cervical-mucus/{id}/history` | verified session + owner | audit history; other user | created + updated (field names only); 404 | as expected | ✅ PASS |
| fertility | GET | `/fertility/lh-tests` | verified session + owner | list own records with cursor pagination; other user sees none | 6 rows; limit=1 has nextCursor; B empty | as expected | ✅ PASS |
| fertility | POST | `/fertility/lh-tests` | verified session + owner | create 6 realistic lh_test records | 201 each, uuid id, version 1 | 6 created; future-dated log rejected: true | ✅ PASS |
| fertility | POST | `/fertility/lh-tests` | verified session + owner | invalid body / anonymous | 400 VALIDATION_FAILED with details; 401 | as expected | ✅ PASS |
| fertility | DELETE | `/fertility/lh-tests/{id}` | verified session + owner | other user; owner; read after delete | 404; 204; 404 | as expected | ✅ PASS |
| fertility | GET | `/fertility/lh-tests/{id}` | verified session + owner | read own; other user; unknown id | 200 typed fields; 404; 404 | as expected | ✅ PASS |
| fertility | PATCH | `/fertility/lh-tests/{id}` | verified session + owner | update with version; stale version; other user; invalid | 200 v2 persisted; 409; 404; 400 | as expected | ✅ PASS |
| fertility | GET | `/fertility/lh-tests/{id}/history` | verified session + owner | audit history; other user | created + updated (field names only); 404 | as expected | ✅ PASS |
| fertility | GET | `/fertility/logs` | verified session + owner | list own records with cursor pagination; other user sees none | 6 rows; limit=1 has nextCursor; B empty | as expected | ✅ PASS |
| fertility | POST | `/fertility/logs` | verified session + owner | create 6 realistic fertility_log records | 201 each, uuid id, version 1 | 6 created; future-dated log rejected: true | ✅ PASS |
| fertility | POST | `/fertility/logs` | verified session + owner | invalid body / anonymous | 400 VALIDATION_FAILED with details; 401 | as expected | ✅ PASS |
| fertility | DELETE | `/fertility/logs/{id}` | verified session + owner | other user; owner; read after delete | 404; 204; 404 | as expected | ✅ PASS |
| fertility | GET | `/fertility/logs/{id}` | verified session + owner | read own; other user; unknown id | 200 typed fields; 404; 404 | as expected | ✅ PASS |
| fertility | PATCH | `/fertility/logs/{id}` | verified session + owner | update with version; stale version; other user; invalid | 200 v2 persisted; 409; 404; 400 | as expected | ✅ PASS |
| fertility | GET | `/fertility/logs/{id}/history` | verified session + owner | audit history; other user | created + updated (field names only); 404 | as expected | ✅ PASS |
| health | GET | `/health/live` | public | liveness | 200 ok | as expected | ✅ PASS |
| health | GET | `/health/ready` | public | readiness reports db, redis, queue | 200 with all components true | as expected | ✅ PASS |
| import | GET | `/imports` | verified session + owner | list own import jobs | 1 job | as expected | ✅ PASS |
| import | POST | `/imports` | verified session + owner | upload CSV (periods); empty; anonymous | 201 headers + suggested mapping; 400; 401 | as expected | ✅ PASS |
| import | POST | `/imports/{id}/commit` | verified session + owner | commit skipping duplicates; source=import | 2 periods imported | as expected | ✅ PASS |
| import | POST | `/imports/{id}/preview` | verified session + owner | preview: duplicate + invalid rows flagged; bad mapping | 200 4 rows, 1 duplicate, 1 error; 400 | as expected | ✅ PASS |
| import | POST | `/imports/{id}/undo` | verified session + owner | undo batch removes only imported rows; other user | 200; 14 manual periods remain; 404 | as expected | ✅ PASS |
| life-stage profiles | GET | `/fertility/profile` | verified session + owner | no profile yet | 200 null | as expected | ✅ PASS |
| life-stage profiles | PUT | `/fertility/profile` | verified session + owner | start TTC journey; invalid status | 200; 400 | as expected | ✅ PASS |
| life-stage profiles | GET | `/menopause/profile` | session | read | 200 | as expected | ✅ PASS |
| life-stage profiles | PATCH | `/menopause/profile` | session | set perimenopause; invalid stage | 200; 400 | as expected | ✅ PASS |
| life-stage profiles | GET | `/wellness/nutrition-preferences` | verified session + owner | read | 200 | as expected | ✅ PASS |
| life-stage profiles | PUT | `/wellness/nutrition-preferences` | verified session + owner | set allergies; too many | 200; 400 | as expected | ✅ PASS |
| medications | GET | `/medication-logs` | session | list own records with cursor pagination; other user sees none | 6 rows; limit=1 has nextCursor; B empty | as expected | ✅ PASS |
| medications | GET | `/medication-logs` | session | IDOR: log against another user’s medication | 404/400 (reference must be owned) | as expected | ✅ PASS |
| medications | POST | `/medication-logs` | session | create 6 realistic medication_log records | 201 each, uuid id, version 1 | 6 created; future-dated log rejected: true | ✅ PASS |
| medications | POST | `/medication-logs` | session | invalid body / anonymous | 400 VALIDATION_FAILED with details; 401 | as expected | ✅ PASS |
| medications | DELETE | `/medication-logs/{id}` | session | other user; owner; read after delete | 404; 204; 404 | as expected | ✅ PASS |
| medications | GET | `/medication-logs/{id}` | session | read own; other user; unknown id | 200 typed fields; 404; 404 | as expected | ✅ PASS |
| medications | PATCH | `/medication-logs/{id}` | session | update with version; stale version; other user; invalid | 200 v2 persisted; 409; 404; 400 | as expected | ✅ PASS |
| medications | GET | `/medication-logs/{id}/history` | session | audit history; other user | created + updated (field names only); 404 | as expected | ✅ PASS |
| medications | GET | `/medications` | session | list own records with cursor pagination; other user sees none | 2 rows; limit=1 has nextCursor; B empty | as expected | ✅ PASS |
| medications | POST | `/medications` | session | create 2 realistic medication records | 201 each, uuid id, version 1 | 2 created; future-dated log rejected: false | ✅ PASS |
| medications | POST | `/medications` | session | invalid body / anonymous | 400 VALIDATION_FAILED with details; 401 | as expected | ✅ PASS |
| medications | DELETE | `/medications/{id}` | session | other user; owner; read after delete | 404; 204; 404 | as expected | ✅ PASS |
| medications | GET | `/medications/{id}` | session | read own; other user; unknown id | 200 typed fields; 404; 404 | as expected | ✅ PASS |
| medications | PATCH | `/medications/{id}` | session | update with version; stale version; other user; invalid | 200 v2 persisted; 409; 404; 400 | as expected | ✅ PASS |
| medications | GET | `/medications/{id}/history` | session | audit history; other user | created + updated (field names only); 404 | as expected | ✅ PASS |
| menopause | GET | `/menopause/symptom-episodes` | session | list own records with cursor pagination; other user sees none | 12 rows; limit=1 has nextCursor; B empty | as expected | ✅ PASS |
| menopause | POST | `/menopause/symptom-episodes` | session | create 12 realistic menopause_episode records | 201 each, uuid id, version 1 | 12 created; future-dated log rejected: true | ✅ PASS |
| menopause | POST | `/menopause/symptom-episodes` | session | invalid body / anonymous | 400 VALIDATION_FAILED with details; 401 | as expected | ✅ PASS |
| menopause | DELETE | `/menopause/symptom-episodes/{id}` | session | other user; owner; read after delete | 404; 204; 404 | as expected | ✅ PASS |
| menopause | GET | `/menopause/symptom-episodes/{id}` | session | read own; other user; unknown id | 200 typed fields; 404; 404 | as expected | ✅ PASS |
| menopause | PATCH | `/menopause/symptom-episodes/{id}` | session | update with version; stale version; other user; invalid | 200 v2 persisted; 409; 404; 400 | as expected | ✅ PASS |
| menopause | GET | `/menopause/symptom-episodes/{id}/history` | session | audit history; other user | created + updated (field names only); 404 | as expected | ✅ PASS |
| menopause | GET | `/menopause/treatments` | session | list own records with cursor pagination; other user sees none | 2 rows; limit=1 has nextCursor; B empty | as expected | ✅ PASS |
| menopause | POST | `/menopause/treatments` | session | create 2 realistic treatment records | 201 each, uuid id, version 1 | 2 created; future-dated log rejected: false | ✅ PASS |
| menopause | POST | `/menopause/treatments` | session | invalid body / anonymous | 400 VALIDATION_FAILED with details; 401 | as expected | ✅ PASS |
| menopause | DELETE | `/menopause/treatments/{id}` | session | other user; owner; read after delete | 404; 204; 404 | as expected | ✅ PASS |
| menopause | GET | `/menopause/treatments/{id}` | session | read own; other user; unknown id | 200 typed fields; 404; 404 | as expected | ✅ PASS |
| menopause | PATCH | `/menopause/treatments/{id}` | session | update with version; stale version; other user; invalid | 200 v2 persisted; 409; 404; 400 | as expected | ✅ PASS |
| menopause | GET | `/menopause/treatments/{id}/history` | session | audit history; other user | created + updated (field names only); 404 | as expected | ✅ PASS |
| menopause | GET | `/menopause/triggers` | session | list own records with cursor pagination; other user sees none | 6 rows; limit=1 has nextCursor; B empty | as expected | ✅ PASS |
| menopause | POST | `/menopause/triggers` | session | create 6 realistic trigger records | 201 each, uuid id, version 1 | 6 created; future-dated log rejected: true | ✅ PASS |
| menopause | POST | `/menopause/triggers` | session | invalid body / anonymous | 400 VALIDATION_FAILED with details; 401 | as expected | ✅ PASS |
| menopause | DELETE | `/menopause/triggers/{id}` | session | other user; owner; read after delete | 404; 204; 404 | as expected | ✅ PASS |
| menopause | GET | `/menopause/triggers/{id}` | session | read own; other user; unknown id | 200 typed fields; 404; 404 | as expected | ✅ PASS |
| menopause | PATCH | `/menopause/triggers/{id}` | session | update with version; stale version; other user; invalid | 200 v2 persisted; 409; 404; 400 | as expected | ✅ PASS |
| menopause | GET | `/menopause/triggers/{id}/history` | session | audit history; other user | created + updated (field names only); 404 | as expected | ✅ PASS |
| metrics | GET | `/health-metrics` | public | list own records with cursor pagination; other user sees none | 6 rows; limit=1 has nextCursor; B empty | as expected | ✅ PASS |
| metrics | POST | `/health-metrics` | verified session + owner | create 6 realistic metric records | 201 each, uuid id, version 1 | 6 created; future-dated log rejected: true | ✅ PASS |
| metrics | POST | `/health-metrics` | verified session + owner | invalid body / anonymous | 400 VALIDATION_FAILED with details; 401 | as expected | ✅ PASS |
| metrics | DELETE | `/health-metrics/{id}` | verified session + owner | other user; owner; read after delete | 404; 204; 404 | as expected | ✅ PASS |
| metrics | GET | `/health-metrics/{id}` | public | read own; other user; unknown id | 200 typed fields; 404; 404 | as expected | ✅ PASS |
| metrics | PATCH | `/health-metrics/{id}` | verified session + owner | update with version; stale version; other user; invalid | 200 v2 persisted; 409; 404; 400 | as expected | ✅ PASS |
| metrics | GET | `/health-metrics/{id}/history` | public | audit history; other user | created + updated (field names only); 404 | as expected | ✅ PASS |
| mood | GET | `/mood-logs` | verified session + owner | list own records with cursor pagination; other user sees none | 6 rows; limit=1 has nextCursor; B empty | as expected | ✅ PASS |
| mood | GET | `/mood-logs` | verified session + owner | list with invalid from date | 400 (not 500) | as expected | ✅ PASS |
| mood | POST | `/mood-logs` | verified session + owner | CSRF: missing token | 403 CSRF_TOKEN_INVALID | as expected | ✅ PASS |
| mood | POST | `/mood-logs` | verified session + owner | CSRF: foreign Origin | 403 ORIGIN_NOT_ALLOWED | as expected | ✅ PASS |
| mood | POST | `/mood-logs` | verified session + owner | malformed JSON | 400 MALFORMED_JSON | as expected | ✅ PASS |
| mood | POST | `/mood-logs` | verified session + owner | oversized body (3 MB) | 413 PAYLOAD_TOO_LARGE | as expected | ✅ PASS |
| mood | POST | `/mood-logs` | verified session + owner | create 6 realistic mood records | 201 each, uuid id, version 1 | 6 created; future-dated log rejected: true | ✅ PASS |
| mood | POST | `/mood-logs` | verified session + owner | invalid body / anonymous | 400 VALIDATION_FAILED with details; 401 | as expected | ✅ PASS |
| mood | POST | `/mood-logs` | verified session + owner | stored XSS payload is returned as inert JSON text | 201; Content-Type application/json; payload unchanged | as expected | ✅ PASS |
| mood | DELETE | `/mood-logs/{id}` | verified session + owner | other user; owner; read after delete | 404; 204; 404 | as expected | ✅ PASS |
| mood | GET | `/mood-logs/{id}` | verified session + owner | read own; other user; unknown id | 200 typed fields; 404; 404 | as expected | ✅ PASS |
| mood | PATCH | `/mood-logs/{id}` | verified session + owner | update with version; stale version; other user; invalid | 200 v2 persisted; 409; 404; 400 | as expected | ✅ PASS |
| mood | GET | `/mood-logs/{id}/history` | verified session + owner | audit history; other user | created + updated (field names only); 404 | as expected | ✅ PASS |
| notifications | GET | `/notifications` | session | empty before any reminder | 200 { unread: 0, items: [] } | as expected | ✅ PASS |
| notifications | GET | `/notifications` | session | scheduled scan delivers the opted-in appointment reminder once (dedup), neutral wording | 1 unread, no health details in text | as expected | ✅ PASS |
| notifications | PATCH | `/notifications/{id}/read` | session | mark one read; other user cannot | 200 unread 0; 404 | as expected | ✅ PASS |
| notifications | GET | `/notifications/preferences` | session | defaults: essential only, quiet hours set | 200; non-essential off | as expected | ✅ PASS |
| notifications | PUT | `/notifications/preferences` | session | enable medication reminders with quiet hours; invalid time | 200 persisted; 400 | as expected | ✅ PASS |
| notifications | POST | `/notifications/read-all` | session | mark all read | 200; unread 0 | as expected | ✅ PASS |
| pcos | GET | `/conditions` | verified session + owner | list own records with cursor pagination; other user sees none | 2 rows; limit=1 has nextCursor; B empty | as expected | ✅ PASS |
| pcos | POST | `/conditions` | verified session + owner | create 2 realistic condition records | 201 each, uuid id, version 1 | 2 created; future-dated log rejected: false | ✅ PASS |
| pcos | POST | `/conditions` | verified session + owner | invalid body / anonymous | 400 VALIDATION_FAILED with details; 401 | as expected | ✅ PASS |
| pcos | DELETE | `/conditions/{id}` | verified session + owner | other user; owner; read after delete | 404; 204; 404 | as expected | ✅ PASS |
| pcos | GET | `/conditions/{id}` | verified session + owner | read own; other user; unknown id | 200 typed fields; 404; 404 | as expected | ✅ PASS |
| pcos | PATCH | `/conditions/{id}` | verified session + owner | update with version; stale version; other user; invalid | 200 v2 persisted; 409; 404; 400 | as expected | ✅ PASS |
| pcos | GET | `/conditions/{id}/history` | verified session + owner | audit history; other user | created + updated (field names only); 404 | as expected | ✅ PASS |
| pcos | GET | `/pcos/journal` | verified session + owner | list own records with cursor pagination; other user sees none | 6 rows; limit=1 has nextCursor; B empty | as expected | ✅ PASS |
| pcos | POST | `/pcos/journal` | verified session + owner | create 6 realistic pcos_journal records | 201 each, uuid id, version 1 | 6 created; future-dated log rejected: true | ✅ PASS |
| pcos | POST | `/pcos/journal` | verified session + owner | invalid body / anonymous | 400 VALIDATION_FAILED with details; 401 | as expected | ✅ PASS |
| pcos | DELETE | `/pcos/journal/{id}` | verified session + owner | other user; owner; read after delete | 404; 204; 404 | as expected | ✅ PASS |
| pcos | GET | `/pcos/journal/{id}` | verified session + owner | read own; other user; unknown id | 200 typed fields; 404; 404 | as expected | ✅ PASS |
| pcos | PATCH | `/pcos/journal/{id}` | verified session + owner | update with version; stale version; other user; invalid | 200 v2 persisted; 409; 404; 400 | as expected | ✅ PASS |
| pcos | GET | `/pcos/journal/{id}/history` | verified session + owner | audit history; other user | created + updated (field names only); 404 | as expected | ✅ PASS |
| postpartum | GET | `/postpartum/feeding-logs` | verified session + owner | list own records with cursor pagination; other user sees none | 12 rows; limit=1 has nextCursor; B empty | as expected | ✅ PASS |
| postpartum | POST | `/postpartum/feeding-logs` | verified session + owner | create 12 realistic feeding records | 201 each, uuid id, version 1 | 12 created; future-dated log rejected: true | ✅ PASS |
| postpartum | POST | `/postpartum/feeding-logs` | verified session + owner | invalid body / anonymous | 400 VALIDATION_FAILED with details; 401 | as expected | ✅ PASS |
| postpartum | DELETE | `/postpartum/feeding-logs/{id}` | verified session + owner | other user; owner; read after delete | 404; 204; 404 | as expected | ✅ PASS |
| postpartum | GET | `/postpartum/feeding-logs/{id}` | verified session + owner | read own; other user; unknown id | 200 typed fields; 404; 404 | as expected | ✅ PASS |
| postpartum | PATCH | `/postpartum/feeding-logs/{id}` | verified session + owner | update with version; stale version; other user; invalid | 200 v2 persisted; 409; 404; 400 | as expected | ✅ PASS |
| postpartum | GET | `/postpartum/feeding-logs/{id}/history` | verified session + owner | audit history; other user | created + updated (field names only); 404 | as expected | ✅ PASS |
| postpartum | GET | `/postpartum/logs` | verified session + owner | list own records with cursor pagination; other user sees none | 6 rows; limit=1 has nextCursor; B empty | as expected | ✅ PASS |
| postpartum | POST | `/postpartum/logs` | verified session + owner | create 6 realistic postpartum_journal records | 201 each, uuid id, version 1 | 6 created; future-dated log rejected: true | ✅ PASS |
| postpartum | POST | `/postpartum/logs` | verified session + owner | invalid body / anonymous | 400 VALIDATION_FAILED with details; 401 | as expected | ✅ PASS |
| postpartum | DELETE | `/postpartum/logs/{id}` | verified session + owner | other user; owner; read after delete | 404; 204; 404 | as expected | ✅ PASS |
| postpartum | GET | `/postpartum/logs/{id}` | verified session + owner | read own; other user; unknown id | 200 typed fields; 404; 404 | as expected | ✅ PASS |
| postpartum | PATCH | `/postpartum/logs/{id}` | verified session + owner | update with version; stale version; other user; invalid | 200 v2 persisted; 409; 404; 400 | as expected | ✅ PASS |
| postpartum | GET | `/postpartum/logs/{id}/history` | verified session + owner | audit history; other user | created + updated (field names only); 404 | as expected | ✅ PASS |
| postpartum | GET | `/postpartum/pumping-logs` | verified session + owner | list own records with cursor pagination; other user sees none | 6 rows; limit=1 has nextCursor; B empty | as expected | ✅ PASS |
| postpartum | POST | `/postpartum/pumping-logs` | verified session + owner | create 6 realistic pumping records | 201 each, uuid id, version 1 | 6 created; future-dated log rejected: true | ✅ PASS |
| postpartum | POST | `/postpartum/pumping-logs` | verified session + owner | invalid body / anonymous | 400 VALIDATION_FAILED with details; 401 | as expected | ✅ PASS |
| postpartum | DELETE | `/postpartum/pumping-logs/{id}` | verified session + owner | other user; owner; read after delete | 404; 204; 404 | as expected | ✅ PASS |
| postpartum | GET | `/postpartum/pumping-logs/{id}` | verified session + owner | read own; other user; unknown id | 200 typed fields; 404; 404 | as expected | ✅ PASS |
| postpartum | PATCH | `/postpartum/pumping-logs/{id}` | verified session + owner | update with version; stale version; other user; invalid | 200 v2 persisted; 409; 404; 400 | as expected | ✅ PASS |
| postpartum | GET | `/postpartum/pumping-logs/{id}/history` | verified session + owner | audit history; other user | created + updated (field names only); 404 | as expected | ✅ PASS |
| predictions | GET | `/predictions/{id}/explanation` | verified session + owner | explanation lists cycles used + missing data; other user 404 | 200; 404 | as expected | ✅ PASS |
| predictions | GET | `/predictions/period` | verified session + owner | latest estimate; abstains for a user without data | Amara estimate; Zoe insufficient | as expected | ✅ PASS |
| predictions | POST | `/predictions/recalculate` | verified session + owner | recalculate on demand | 200 estimate with range + confidence | as expected | ✅ PASS |
| predictions | POST | `/predictions/recalculate` | verified session + owner | NN-2: predictions never create confirmed entries | period_entries count unchanged | as expected | ✅ PASS |
| pregnancy | GET | `/pregnancies` | verified session + owner | own episodes only | Leila 2; Sofia 0 | as expected | ✅ PASS |
| pregnancy | POST | `/pregnancies` | verified session + owner | two separate episodes (DI-3); invalid basis | 201 ×2; 400 | as expected | ✅ PASS |
| pregnancy | GET | `/pregnancies/{id}` | verified session + owner | own; other user | 200; 404 | as expected | ✅ PASS |
| pregnancy | PATCH | `/pregnancies/{id}` | verified session + owner | update label; other user | 200; 404 | as expected | ✅ PASS |
| pregnancy | GET | `/pregnancies/{id}/birth-record` | verified session + owner | read outcome; other user | 200 vaginal; 404 | as expected | ✅ PASS |
| pregnancy | PUT | `/pregnancies/{id}/birth-record` | verified session + owner | record outcome for ended episode; other user | 200; 404 | as expected | ✅ PASS |
| pregnancy | GET | `/pregnancies/{parentId}/appointments` | verified session + owner | list own records with cursor pagination; other user sees none | 2 rows; limit=1 has nextCursor; B empty | as expected | ✅ PASS |
| pregnancy | POST | `/pregnancies/{parentId}/appointments` | verified session + owner | create 2 realistic pregnancy_appointment records | 201 each, uuid id, version 1 | 2 created; future-dated log rejected: false | ✅ PASS |
| pregnancy | POST | `/pregnancies/{parentId}/appointments` | verified session + owner | invalid body / anonymous | 400 VALIDATION_FAILED with details; 401 | as expected | ✅ PASS |
| pregnancy | DELETE | `/pregnancies/{parentId}/appointments/{id}` | verified session + owner | other user; owner; read after delete | 404; 204; 404 | as expected | ✅ PASS |
| pregnancy | GET | `/pregnancies/{parentId}/appointments/{id}` | verified session + owner | read own; other user; unknown id | 200 typed fields; 404; 404 | as expected | ✅ PASS |
| pregnancy | PATCH | `/pregnancies/{parentId}/appointments/{id}` | verified session + owner | update with version; stale version; other user; invalid | 200 v2 persisted; 409; 404; 400 | as expected | ✅ PASS |
| pregnancy | GET | `/pregnancies/{parentId}/appointments/{id}/history` | verified session + owner | audit history; other user | created + updated (field names only); 404 | as expected | ✅ PASS |
| pregnancy | GET | `/pregnancies/{parentId}/events` | verified session + owner | list own records with cursor pagination; other user sees none | 2 rows; limit=1 has nextCursor; B empty | as expected | ✅ PASS |
| pregnancy | POST | `/pregnancies/{parentId}/events` | verified session + owner | create 2 realistic pregnancy_event records | 201 each, uuid id, version 1 | 2 created; future-dated log rejected: false | ✅ PASS |
| pregnancy | POST | `/pregnancies/{parentId}/events` | verified session + owner | invalid body / anonymous | 400 VALIDATION_FAILED with details; 401 | as expected | ✅ PASS |
| pregnancy | DELETE | `/pregnancies/{parentId}/events/{id}` | verified session + owner | other user; owner; read after delete | 404; 204; 404 | as expected | ✅ PASS |
| pregnancy | GET | `/pregnancies/{parentId}/events/{id}` | verified session + owner | read own; other user; unknown id | 200 typed fields; 404; 404 | as expected | ✅ PASS |
| pregnancy | PATCH | `/pregnancies/{parentId}/events/{id}` | verified session + owner | update with version; stale version; other user; invalid | 200 v2 persisted; 409; 404; 400 | as expected | ✅ PASS |
| pregnancy | GET | `/pregnancies/{parentId}/events/{id}/history` | verified session + owner | audit history; other user | created + updated (field names only); 404 | as expected | ✅ PASS |
| privacy | GET | `/privacy/access-events` | session | user sees staff access to their data | event with reason listed | as expected | ✅ PASS |
| privacy | GET | `/privacy/consents` | session | current + history; optional off by default | essential granted & required; others false | as expected | ✅ PASS |
| privacy | POST | `/privacy/consents` | session | grant research then withdraw; cannot withdraw essential; ledger append-only | 200; history 2 rows; 400 for essential | as expected | ✅ PASS |
| privacy | GET | `/privacy/data-map` | session | plain-language data map + subprocessors | 200 categories/neverDone/subprocessors | as expected | ✅ PASS |
| privacy | POST | `/privacy/delete` | session | wrong password; wrong confirm text; valid → scheduled with grace | 4xx; 400; 202 confirmed | as expected | ✅ PASS |
| privacy | POST | `/privacy/delete/cancel` | session | cancel during grace period; data intact | 200; status cancelled | as expected | ✅ PASS |
| privacy | POST | `/privacy/export` | session | request full export (free) | 202 requested | as expected | ✅ PASS |
| privacy | GET | `/privacy/requests` | session | status progresses to ready | requested → ready | as expected | ✅ PASS |
| privacy | GET | `/privacy/requests/{id}/download-url` | session | signed URL → zip with JSON + CSV; other user 404 | PK zip; 404 | as expected | ✅ PASS |
| profile | GET | `/life-stages` | public | reference list | 200, 8 stages | as expected | ✅ PASS |
| profile | GET | `/me` | session | Bearer token (future native clients) works without cookies or CSRF | 200 | as expected | ✅ PASS |
| profile | GET | `/me` | session | security headers on API responses | nosniff, frame-ancestors none, no-store, no x-powered-by | as expected | ✅ PASS |
| profile | GET | `/me` | session | CORS: web origin allowed with credentials; others not | ACAO echoes web origin only | as expected | ✅ PASS |
| profile | GET | `/me` | session | own profile | 200 with profile, preferences, modules, no secrets | as expected | ✅ PASS |
| profile | GET | `/me` | session | anonymous | 401 UNAUTHORIZED | as expected | ✅ PASS |
| profile | GET | `/me` | session | logs contain no health content or tokens | no notes text or session token in API log | as expected | ✅ PASS |
| profile | PATCH | `/me` | session | update profile; invalid country and timezone rejected | 200 persisted; 400 on invalid | as expected | ✅ PASS |
| profile | GET | `/me/goals` | session | reads goals back | same goals | as expected | ✅ PASS |
| profile | PUT | `/me/goals` | session | set goals; unknown goal rejected | 200; 400 | as expected | ✅ PASS |
| profile | GET | `/me/life-stages` | session | current + history | general_cycle ended, irregular_pcos current | as expected | ✅ PASS |
| profile | PUT | `/me/life-stages` | session | set stages; history appended | 200; history has entries | as expected | ✅ PASS |
| profile | GET | `/me/modules` | session | reads module settings | documents enabled | as expected | ✅ PASS |
| profile | PUT | `/me/modules` | session | enable all modules; empty list rejected | 200; 400 | as expected | ✅ PASS |
| profile | GET | `/me/preferences` | session | read preferences | 200 with units | as expected | ✅ PASS |
| profile | PATCH | `/me/preferences` | session | set cycle length 34 days; out-of-range rejected | 200; 400 for 120 | as expected | ✅ PASS |
| profile | POST | `/onboarding/complete` | session | marks onboarding done | 200; onboardingCompleted true | as expected | ✅ PASS |
| profile | POST | `/onboarding/progress` | session | save step (resumable); invalid step; unverified account | 200 persisted; 400; 403 EMAIL_NOT_VERIFIED (onboarding is for verified members, §13.2) | as expected | ✅ PASS |
| reports | GET | `/insights` | verified session + owner | basic insights with sample size, range and caveats | 200, each insight has evidence/sampleSize | as expected | ✅ PASS |
| reports | GET | `/insights/trends` | verified session + owner | trend series for charts | 200 | as expected | ✅ PASS |
| reports | GET | `/reports` | verified session + owner | list own reports | 2 reports | as expected | ✅ PASS |
| reports | POST | `/reports` | verified session + owner | PDF and CSV (doctor template); invalid | 202 queued; 400 | as expected | ✅ PASS |
| reports | DELETE | `/reports/{id}` | verified session + owner | other user; owner | 404; 204 | as expected | ✅ PASS |
| reports | GET | `/reports/{id}` | verified session + owner | worker generates; signed download returns the file; other user 404 | status ready; PDF magic %PDF; CSV header; 404 | as expected | ✅ PASS |
| reports | GET | `/reports/preview` | verified session + owner | preview counts; invalid categories | 200 with counts per category; 400 | as expected | ✅ PASS |
| sleep | GET | `/sleep-logs` | verified session + owner | list own records with cursor pagination; other user sees none | 6 rows; limit=1 has nextCursor; B empty | as expected | ✅ PASS |
| sleep | POST | `/sleep-logs` | verified session + owner | create 6 realistic sleep records | 201 each, uuid id, version 1 | 6 created; future-dated log rejected: true | ✅ PASS |
| sleep | POST | `/sleep-logs` | verified session + owner | invalid body / anonymous | 400 VALIDATION_FAILED with details; 401 | as expected | ✅ PASS |
| sleep | DELETE | `/sleep-logs/{id}` | verified session + owner | other user; owner; read after delete | 404; 204; 404 | as expected | ✅ PASS |
| sleep | GET | `/sleep-logs/{id}` | verified session + owner | read own; other user; unknown id | 200 typed fields; 404; 404 | as expected | ✅ PASS |
| sleep | PATCH | `/sleep-logs/{id}` | verified session + owner | update with version; stale version; other user; invalid | 200 v2 persisted; 409; 404; 400 | as expected | ✅ PASS |
| sleep | GET | `/sleep-logs/{id}/history` | verified session + owner | audit history; other user | created + updated (field names only); 404 | as expected | ✅ PASS |
| subscriptions | GET | `/admin/plans` | admin RBAC | admin plan list | 200 | as expected | ✅ PASS |
| subscriptions | POST | `/admin/plans` | admin RBAC | super admin creates plan; member forbidden; invalid currency | 201; 403; 400 | as expected | ✅ PASS |
| subscriptions | GET | `/admin/subscriptions` | admin RBAC | super admin list; member forbidden | 200; 403 | as expected | ✅ PASS |
| subscriptions | POST | `/checkout` | session | start Stripe checkout | — | No Stripe account configured (STRIPE_SECRET_KEY unset); API answered 503 PAYMENTS_NOT_CONFIGURED | ⛔ BLOCKED |
| subscriptions | POST | `/checkout` | session | unknown plan; anonymous | 404/400; 401 | as expected | ✅ PASS |
| subscriptions | GET | `/plans` | public | public plan list | SheCare Plus £4.99/month | as expected | ✅ PASS |
| subscriptions | GET | `/subscription` | session | free member | 200 free/none, entitlements empty | as expected | ✅ PASS |
| subscriptions | POST | `/subscription/cancel` | session | no active subscription | 4xx, never deletes data | as expected | ✅ PASS |
| subscriptions | POST | `/webhooks/{provider}` | signature | unsigned / forged webhook | 400 signature invalid; no state change | as expected | ✅ PASS |
| subscriptions | POST | `/webhooks/{provider}` | signature | valid signed Stripe event → entitlement granted | — | Needs a Stripe webhook secret and test account (covered by backend integration tests with a test secret) | ⛔ BLOCKED |
| support | GET | `/admin/support/tickets` | admin RBAC | support agent sees queue; editor forbidden | 200 includes ticket; 403 | as expected | ✅ PASS |
| support | GET | `/admin/support/tickets` | admin RBAC | support agent has no health-record access | 403 on records/admin users detail of health | as expected | ✅ PASS |
| support | PATCH | `/admin/support/tickets/{id}` | admin RBAC | agent resolves; invalid status | 200; 400 | as expected | ✅ PASS |
| support | POST | `/admin/support/tickets/{id}/replies` | admin RBAC | agent replies | 201 | as expected | ✅ PASS |
| support | POST | `/contact` | public | public contact form; honeypot filled; invalid | 202; silently accepted/not stored or 400; 400 | as expected | ✅ PASS |
| support | GET | `/support/tickets` | session | own tickets only | Amara 1; Sofia 0 | as expected | ✅ PASS |
| support | POST | `/support/tickets` | session | member raises ticket; too short | 201; 400 | as expected | ✅ PASS |
| support | POST | `/support/tickets/{id}/replies` | session | member replies to own; other user | 201; 404 | as expected | ✅ PASS |
| symptoms | GET | `/custom-symptoms` | verified session + owner | own custom symptoms only | Amara sees hers; Sofia sees none | as expected | ✅ PASS |
| symptoms | POST | `/custom-symptoms` | verified session + owner | create custom symptom; duplicate; empty name | 201; 409; 400 | as expected | ✅ PASS |
| symptoms | DELETE | `/custom-symptoms/{id}` | verified session + owner | delete custom symptom with logs (archived or blocked, logs kept) | 200/204/409; existing logs intact | as expected | ✅ PASS |
| symptoms | PATCH | `/custom-symptoms/{id}` | verified session + owner | rename / archive; other user | 200; 404 | as expected | ✅ PASS |
| symptoms | GET | `/symptom-definitions` | verified session + owner | system catalog | 200, ≥40 neutral symptoms | as expected | ✅ PASS |
| symptoms | GET | `/symptom-favourites` | verified session + owner | list with names | Headache present | as expected | ✅ PASS |
| symptoms | POST | `/symptom-favourites` | verified session + owner | favourite; duplicate | 201; 409 or idempotent 200/201 | as expected | ✅ PASS |
| symptoms | DELETE | `/symptom-favourites/{id}` | verified session + owner | other user 404; owner 204 | 404; 204 | as expected | ✅ PASS |
| symptoms | GET | `/symptom-templates` | verified session + owner | list | contains template with 3 items | as expected | ✅ PASS |
| symptoms | POST | `/symptom-templates` | verified session + owner | create template of 3 symptoms; empty | 201; 400 | as expected | ✅ PASS |
| symptoms | DELETE | `/symptom-templates/{id}` | verified session + owner | other user 404; owner 204 | 404; 204 | as expected | ✅ PASS |
| symptoms | PUT | `/symptom-templates/{id}` | verified session + owner | replace; other user | 200; 404 | as expected | ✅ PASS |
| symptoms | GET | `/symptoms` | verified session + owner | large dataset pagination (420 logs) and date filter | pages of 100, all 420 unique; from/to filter narrows | as expected | ✅ PASS |
| symptoms | POST | `/symptoms` | verified session + owner | log one symptom with severity and notes; validation | 201; 400 when both/neither symptom refs | as expected | ✅ PASS |
| symptoms | POST | `/symptoms` | verified session + owner | log a custom symptom | 201 referencing the custom symptom | as expected | ✅ PASS |
| symptoms | DELETE | `/symptoms/{id}` | verified session + owner | other user 404; owner 204 | 404; 204 | as expected | ✅ PASS |
| symptoms | PATCH | `/symptoms/{id}` | verified session + owner | edit; stale; other user | 200 v2; 409; 404 | as expected | ✅ PASS |
| symptoms | GET | `/symptoms/{id}/history` | verified session + owner | history; other user 404 | 200; 404 | as expected | ✅ PASS |
| symptoms | POST | `/symptoms/batch` | verified session + owner | one submission, several symptoms | 201 with 3 logs | as expected | ✅ PASS |
| timeline | GET | `/timeline` | verified session + owner | all record types, newest first, cursor pages | items from ≥8 types; pages unique | 70 items, 14 types, 2 pages | ✅ PASS |
| timeline | GET | `/timeline` | verified session + owner | filter by type + date range + text search; SQL injection string | only matching items; injection treated as text | as expected | ✅ PASS |
| timeline | GET | `/timeline` | verified session + owner | estimates never listed as history (FR-TML-04) | no prediction items | as expected | ✅ PASS |
| trash | GET | `/trash` | verified session + owner | a deleted entry is listed with a readable label; another member sees nothing of it | listed for owner; absent for other user | as expected | ✅ PASS |
| trash | DELETE | `/trash/{id}` | verified session + owner | "delete now" removes the snapshot permanently; other member gets 404 | 204; then not restorable | as expected | ✅ PASS |
| trash | POST | `/trash/{id}/restore` | verified session + owner | restore brings the entry back with the same id; other member gets 404; malformed id 404 (no format leak) | 201 restored; 404; 404 | as expected | ✅ PASS |
| wellness | GET | `/wellness/exercise` | verified session + owner | list own records with cursor pagination; other user sees none | 6 rows; limit=1 has nextCursor; B empty | as expected | ✅ PASS |
| wellness | POST | `/wellness/exercise` | verified session + owner | create 6 realistic exercise records | 201 each, uuid id, version 1 | 6 created; future-dated log rejected: true | ✅ PASS |
| wellness | POST | `/wellness/exercise` | verified session + owner | invalid body / anonymous | 400 VALIDATION_FAILED with details; 401 | as expected | ✅ PASS |
| wellness | DELETE | `/wellness/exercise/{id}` | verified session + owner | other user; owner; read after delete | 404; 204; 404 | as expected | ✅ PASS |
| wellness | GET | `/wellness/exercise/{id}` | verified session + owner | read own; other user; unknown id | 200 typed fields; 404; 404 | as expected | ✅ PASS |
| wellness | PATCH | `/wellness/exercise/{id}` | verified session + owner | update with version; stale version; other user; invalid | 200 v2 persisted; 409; 404; 400 | as expected | ✅ PASS |
| wellness | GET | `/wellness/exercise/{id}/history` | verified session + owner | audit history; other user | created + updated (field names only); 404 | as expected | ✅ PASS |
| wellness | GET | `/wellness/hydration` | verified session + owner | list own records with cursor pagination; other user sees none | 6 rows; limit=1 has nextCursor; B empty | as expected | ✅ PASS |
| wellness | POST | `/wellness/hydration` | verified session + owner | create 6 realistic hydration records | 201 each, uuid id, version 1 | 6 created; future-dated log rejected: true | ✅ PASS |
| wellness | POST | `/wellness/hydration` | verified session + owner | invalid body / anonymous | 400 VALIDATION_FAILED with details; 401 | as expected | ✅ PASS |
| wellness | DELETE | `/wellness/hydration/{id}` | verified session + owner | other user; owner; read after delete | 404; 204; 404 | as expected | ✅ PASS |
| wellness | GET | `/wellness/hydration/{id}` | verified session + owner | read own; other user; unknown id | 200 typed fields; 404; 404 | as expected | ✅ PASS |
| wellness | PATCH | `/wellness/hydration/{id}` | verified session + owner | update with version; stale version; other user; invalid | 200 v2 persisted; 409; 404; 400 | as expected | ✅ PASS |
| wellness | GET | `/wellness/hydration/{id}/history` | verified session + owner | audit history; other user | created + updated (field names only); 404 | as expected | ✅ PASS |
| wellness | GET | `/wellness/nutrition` | verified session + owner | list own records with cursor pagination; other user sees none | 6 rows; limit=1 has nextCursor; B empty | as expected | ✅ PASS |
| wellness | POST | `/wellness/nutrition` | verified session + owner | create 6 realistic nutrition records | 201 each, uuid id, version 1 | 6 created; future-dated log rejected: true | ✅ PASS |
| wellness | POST | `/wellness/nutrition` | verified session + owner | invalid body / anonymous | 400 VALIDATION_FAILED with details; 401 | as expected | ✅ PASS |
| wellness | DELETE | `/wellness/nutrition/{id}` | verified session + owner | other user; owner; read after delete | 404; 204; 404 | as expected | ✅ PASS |
| wellness | GET | `/wellness/nutrition/{id}` | verified session + owner | read own; other user; unknown id | 200 typed fields; 404; 404 | as expected | ✅ PASS |
| wellness | PATCH | `/wellness/nutrition/{id}` | verified session + owner | update with version; stale version; other user; invalid | 200 v2 persisted; 409; 404; 400 | as expected | ✅ PASS |
| wellness | GET | `/wellness/nutrition/{id}/history` | verified session + owner | audit history; other user | created + updated (field names only); 404 | as expected | ✅ PASS |

## Blocked items

* `POST /checkout` — start Stripe checkout: No Stripe account configured (STRIPE_SECRET_KEY unset); API answered 503 PAYMENTS_NOT_CONFIGURED
* `POST /webhooks/{provider}` — valid signed Stripe event → entitlement granted: Needs a Stripe webhook secret and test account (covered by backend integration tests with a test secret)
* `GET /assistant/conversations` — functional assistant conversation: AI provider not configured (AI_PROVIDER=none, no ANTHROPIC_API_KEY) and the clinical AI readiness gate (§19.3) is not signed off
* `POST /assistant/conversations` — functional assistant conversation: AI provider not configured (AI_PROVIDER=none, no ANTHROPIC_API_KEY) and the clinical AI readiness gate (§19.3) is not signed off
* `GET /assistant/conversations/{id}` — functional assistant conversation: AI provider not configured (AI_PROVIDER=none, no ANTHROPIC_API_KEY) and the clinical AI readiness gate (§19.3) is not signed off
* `DELETE /assistant/conversations/{id}` — functional assistant conversation: AI provider not configured (AI_PROVIDER=none, no ANTHROPIC_API_KEY) and the clinical AI readiness gate (§19.3) is not signed off
* `POST /assistant/conversations/{id}/messages` — functional assistant conversation: AI provider not configured (AI_PROVIDER=none, no ANTHROPIC_API_KEY) and the clinical AI readiness gate (§19.3) is not signed off
* `POST /assistant/messages/{id}/feedback` — functional assistant conversation: AI provider not configured (AI_PROVIDER=none, no ANTHROPIC_API_KEY) and the clinical AI readiness gate (§19.3) is not signed off
