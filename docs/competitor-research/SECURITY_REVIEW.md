# Security review: complaint-driven changes

Reviewed 26 Nov 2026. Scope: the changes from this phase (UC-01, UC-02, UC-03, UC-08 and the symptom Undo). No security control was weakened, and no test was disabled or loosened.

## New attack surface: `/api/v1/trash`

| Check | Result | Proof |
|---|---|---|
| Authentication | The global `SessionGuard` applies (no `@Public`) | Route has no public decorator |
| CSRF and Origin | Global; POST and DELETE need the token and an allowed Origin | Global middleware, unchanged |
| Owner isolation (app) | Every query filters on `ownerUserId` | `trash.service.ts` |
| Owner isolation (DB) | `deleted_records` has `ENABLE` + `FORCE ROW LEVEL SECURITY` and the `owner_isolation` policy | Migration `20261126000300`; `rls.int-spec.ts` now asserts 65 tables, and asserts the model list matches the policies |
| Cross-user access | Another user gets 404 on list, restore and purge | `trash.int-spec.ts` "another user can neither see, restore nor purge" |
| IDOR via `:id` | UUID validated by `UuidParam`; other users' IDs are 404 (no existence leak) | Same test |
| Data at rest | Payload **and** label are AES-256-GCM (`enc:v1:`); no plaintext health text | "snapshots are encrypted at rest" test |
| Key rotation | Uses `FieldCipher`, so the previous key still decrypts | Existing crypto design |
| Mass assignment on restore | Restore writes only the stored snapshot, never client input; the request body is ignored | `restore()` takes only `trashId` |
| Integrity on restore | Restore goes through Prisma and DB constraints, so a period overlap returns 409, a missing parent returns 409 and nothing is half-restored (single transaction) | Period-overlap test; missing-parent test (409 `REFERENCE_CONFLICT`) |
| Retention | Expired items are excluded from list and restore; the hourly sweep deletes them; account deletion cascades | Expiry and cascade tests |
| Audit | `<type>.deleted`, `<type>.restored` and `trash.purged` are recorded | First trash test checks the history |
| Rate limiting | Global per-session throttle applies | Unchanged |

### Residual risks

- **Snapshot schema drift: mitigated.** Before restoring, each snapshot (and its children) is compared with the current Prisma model. Unknown columns, or missing required columns, return 409 `TRASH_SNAPSHOT_INCOMPATIBLE` with a plain-language message, and the item is kept. Tested in `trash.int-spec`.
- **Duplicated sensitive data for 30 days.** It is disclosed in the data inventory, encrypted, and members can purge it immediately.

## Preference changes (UC-01, UC-02)

- `hiddenContentTopics` is an allow-listed enum array. `safety` and unknown values return 400 (tested). It is not free text, so there is no injection or inference surface.
- Content filtering happens in the server query, not the client, and other users are unaffected (tested).

## Predictions pause (UC-08)

- Reads only the requesting member's `pregnancy` rows (owner-scoped and RLS). Another member's pregnancy has no effect (tested).
- Nothing is inferred; only the member's explicit record counts (NN-9).

## Verification run

| Check | Result |
|---|---|
| Backend integration and unit tests | 142/142 (141 in the full run, plus the missing-parent test run on its own afterwards) |
| `pnpm audit --prod` | No known vulnerabilities |
| Backend ESLint | 0 problems |
| Frontend ESLint | 0 errors, 3 warnings (React Compiler skip notices) |
| Secrets | No new environment variables; no `NEXT_PUBLIC_` additions |

**Not done:** an external penetration test (B8).
