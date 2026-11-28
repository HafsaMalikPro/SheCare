# Privacy and trust improvements

Evidence: E-01 to E-06 (Flo and the FTC; Stardust and TechCrunch).

## Verified current state

- No third-party analytics, advertising or session-replay code in the frontend or backend (code search, 26 Nov 2026).
- Production CSP allows only first-party origins and the API.
- Error reporting (Sentry) is off unless a DSN is set. Default integrations are disabled. Events are scrubbed of emails, UUIDs, quoted strings and digit runs.
- Owner isolation is enforced twice: in the services and by Postgres RLS on 65 tables, including the new `deleted_records`.
- Selected high-risk fields are encrypted with AES-256-GCM. "Recently deleted" snapshots are fully encrypted.
- Export and deletion are self-serve. The data inventory in the privacy notice now includes "Recently deleted" (30 days).

## Improvements this phase

| Change | Why |
|---|---|
| Encrypted 30-day "Recently deleted" with "Delete now" | Recovery without keeping plaintext copies; the member decides |
| Data inventory row for deleted items | No undisclosed data store |
| Hidden topics stored as an allow-listed preference | No free text, so nothing sensitive is inferred from it |

## Still needed (owners: you, counsel)

1. ~~A CI guard that blocks tracker packages or domains~~: **done**. `scripts/check-no-trackers.mjs` fails the build on 25 package patterns and 20 tracker domains; it has 4 tests and runs in CI.
2. A legal review of the privacy notice, a DPIA and a jurisdiction review (B10). Until then, do not publish claims like "never shared".
3. Any future product analytics must be first-party, aggregated, and free of health data, and must be disclosed in the inventory before it ships.
4. Law-enforcement request policy and transparency report. This is a policy decision, not code.
