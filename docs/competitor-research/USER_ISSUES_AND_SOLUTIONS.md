# User issues and SheCare solutions

Updated 26 Nov 2026. Evidence IDs (E-xx = verified, L-xx = unverified lead) refer to `REVIEW_EVIDENCE_DATABASE.md`.

**Metrics:** SheCare has no real users yet, so every "metric" below is a **target to measure after launch**, not a measured result. Analytics must be first-party and must not contain health data (see `PRIVACY_AND_TRUST_IMPROVEMENTS.md`).

**Status values:**
- **NEW** — built in this phase.
- **EXISTING** — was already in SheCare; re-verified now.
- **NOT DONE** — gap left open, with the reason.

---

## UC-01: Let members switch period estimates off

| | |
|---|---|
| Complaint | Predictions are wrong for some people, including irregular cycles and cycles after pregnancy or while breastfeeding, and a wrong prediction is worse than none |
| Evidence | E-09, E-10 (verified, Clue App Store); L-05 (lead) |
| SheCare status | **NEW.** Before this change, the `showEstimates` setting existed, but `GET /predictions/period` ignored it |
| Solution | When estimates are off, the backend returns `status: 'off'` with no window or confidence. The calendar shows no estimated days, and the "period due" reminder is suppressed because it requires `status === 'estimate'`. Turning estimates back on restores them without re-entering any data |
| Backend | `predictions.service.ts` `latest()` |
| Frontend | `prediction-card.tsx`: an "Estimates are off" card with a link to turn them back on and a "My period started today" button. Settings switch label updated. Onboarding asks once (optional cycle-details step) |
| DB | None. Uses the existing `user_preferences.showEstimates` |
| Security | Owner-scoped preference. No new data stored |
| Tests | `user-control.int-spec.ts` UC-01 (2 tests); Chrome `user-control.chrome.spec.ts` UC-01 |
| Acceptance | With estimates off, no estimate appears on the card, the calendar or in reminders, and recorded history is unchanged. **Met** |
| Target metric | Share of members who switch estimates off; support tickets about wrong predictions |

## UC-02: Let members hide pregnancy, fertility and postpartum content

| | |
|---|---|
| Complaint | Pregnancy content can be painful after a loss, or unwanted when not trying to conceive |
| Evidence | L-08 (lead only, a single anecdote). This was also an explicit requirement in the brief. It is **not** counted as a confirmed complaint |
| SheCare status | **NEW** |
| Solution | Settings has a "Topics I don't want suggested" section with three switches. Hidden topics are left out of browsing and suggestions. An explicit category view still opens, so information stays available on request. Safety content can **never** be hidden |
| Backend | `content.service.ts` list filter; `account.service.ts` preferences |
| Frontend | `settings-sections.tsx` |
| DB | Migration `20261126000200_hidden_content_topics`: `user_preferences.hiddenContentTopics text[]` |
| Security | Allow-listed values only (`HIDEABLE_CONTENT_TOPICS`). Unknown values and `safety` are rejected with 400 |
| Tests | Integration UC-02 (3 tests); Chrome UC-02 |
| Acceptance | Choose once and it is remembered, and it affects only that member. **Met** |
| Target metric | Use of the setting; complaints about unwanted content |

## UC-03: Never lose history silently ("Recently deleted")

| | |
|---|---|
| Complaint | Members lose years of period history to app updates or phone changes |
| Evidence | L-03, L-04 (leads; the Fitbit thread itself was BLOCKED) |
| SheCare status | **NEW.** Data lives on the server, so updates or a new phone do not lose it, and export already existed. What was missing was recovery from an *accidental delete* |
| Solution | Every delete stores an encrypted snapshot of the record, plus its cascaded children (per-day flow, dose logs), in the same transaction as the delete. "Undo" in the toast; Privacy Center → "Recently deleted" for 30 days; "Delete now" removes it permanently at once. The hourly retention job purges expired snapshots |
| Backend | New `trash` module: `GET /trash`, `POST /trash/:id/restore`, `DELETE /trash/:id`. Hooked into the delete paths for records, periods and symptoms. `processors.ts` retention |
| Frontend | `lib/undo-delete.ts`; Undo actions in `record-workspace.tsx` and `periods.tsx`; `privacy/page.tsx` "Recently deleted" tab |
| DB | Migration `20261126000300_recently_deleted`: `deleted_records` with an owner RLS policy (now 65 RLS tables) and FK cascade on account deletion |
| Security | Payload **and** label are encrypted with AES-256-GCM (`FieldCipher`). Owner-scoped through both the service and RLS. A restore re-runs the integrity rules, so an overlapping period returns 409 `PERIOD_ENTRY_OVERLAP`, a missing parent returns 409 `REFERENCE_CONFLICT`, and the item stays restorable. Every restore and purge is audited. The privacy notice states the 30-day retention |
| Tests | `trash.int-spec.ts` (8): same-id restore, period with flows, medication with logs, missing parent returns 409, cross-user isolation, encryption at rest, expiry and purge, account-deletion cascade. Chrome UC-03 (Undo and Recently deleted) |
| Acceptance | No accidental delete is permanent for 30 days, and no other user can see or act on the snapshot. **Met** |
| Target metric | Restores per 1,000 deletes; data-loss support tickets (target: 0) |

## UC-04: A switched-off reminder never arrives

| | |
|---|---|
| Complaint | Reminders that keep arriving after being turned off, or that disappear |
| Evidence | L-02 (lead) |
| SheCare status | **EXISTING, re-verified.** Per-category email and in-app switches, quiet hours in the member's current timezone, pause-all, deduplication by key, delivery retried 3 times with exponential backoff and then dead-lettered |
| Solution | No code change. New test proves a disabled category sends on **neither** channel and creates no record, while essential security messages still arrive |
| Backend / Frontend / DB | None |
| Security | Notification text is neutral, with no health details in emails (existing test) |
| Tests | `user-control.int-spec.ts` UC-04 (new); `operations.int-spec.ts` quiet hours, timezone, pause and dedup, and once-per-slot medication reminders (existing) |
| Acceptance | **Met** |
| Target metric | Complaints about unwanted notifications; opt-out rate per category |

## UC-05: No premium pop-ups or paywalls in core tracking

| | |
|---|---|
| Complaint | Frequent premium pop-ups; paying for basic information |
| Evidence | E-07, E-15 (verified); L-01 (lead) |
| SheCare status | **EXISTING, re-verified.** Logging, history, calendar, export and deletion are free. Premium is limited to `PREMIUM_FEATURES` (for example, the detailed doctor report). Payments are deferred, by your decision |
| Solution | New Chrome test opens 11 member pages and asserts no dialog and no upgrade/trial wording |
| Tests | Chrome UC-05 |
| Acceptance | **Met** for the current build. It must be re-run when payments are enabled |
| Target metric | Mentions of paywalls in reviews (target: none) |

## UC-06: No health data to advertisers or analytics vendors

| | |
|---|---|
| Complaint | Health data shared with Facebook, Google and analytics firms despite privacy promises |
| Evidence | E-01, E-02, E-03 (verified, FTC); E-04 (verified, TechCrunch) |
| SheCare status | **EXISTING, re-verified by code search.** No analytics or ad SDK in either app (`gtag`, GTM, PostHog, Mixpanel, Segment, Amplitude, Meta pixel, Hotjar: 0 matches). The production CSP only allows the app's own origins and the API. Sentry events are scrubbed, with no default integrations |
| Solution | **NEW (26 Nov):** `scripts/check-no-trackers.mjs` runs in CI and fails the build if a tracker, ad or session-replay package or domain appears. It has 4 tests, including one that plants a tracker |
| Security | Constraint from the brief: no health-targeted advertising and no sale of health data |
| Acceptance | No third-party receives health data. **Met**, and enforced in CI |

## UC-07: Privacy claims must be accurate

| | |
|---|---|
| Complaint | Encryption claims that were later quietly withdrawn |
| Evidence | E-05 (verified) |
| SheCare status | **EXISTING, re-verified.** No "end-to-end", "zero-knowledge" or "military-grade" claim anywhere in the frontend (0 matches). The privacy notice describes field encryption only for selected fields, and no HIPAA or other compliance claim is made |
| Acceptance | **Met.** Legal review is still required (B10) |

## UC-08: Estimates pause during a pregnancy the member recorded

| | |
|---|---|
| Complaint | Predictions that make no sense during pregnancy or breastfeeding |
| Evidence | E-09 (verified; the review is about pregnancy and breastfeeding cycles) |
| SheCare status | **NEW.** Before this change, estimates kept being shown while a pregnancy was active |
| Solution | While a pregnancy the member recorded is `active`, the card shows "Estimates are paused", and the calendar and reminders show no estimate. Marking it ended resumes them. After that, the engine's existing variability check abstains until regular cycles are recorded. SheCare **never infers** pregnancy (NN-9); only the member's own record counts |
| Backend | `predictions.service.ts`. Frontend: `prediction-card.tsx`. Shared: `PredictionDto.status` adds `'paused'` |
| DB | None |
| Security | Owner-scoped count. Another member's pregnancy has no effect (tested) |
| Tests | Integration UC-08 (2) |
| Acceptance | **Met** |

## UC-09: Irregular cycles and PCOS get no false precision

| | |
|---|---|
| Complaint | Predictions "wildly off", or 12 days out, for irregular cycles |
| Evidence | E-10 (verified); L-05 (lead) |
| SheCare status | **EXISTING, re-verified.** The engine abstains (`not_enough_cycles`, `highly_irregular`) instead of guessing. When it does estimate, it shows a range with a confidence level, never a single date. There is an "estimate passed" message with no blame, and a PCOS module |
| Tests | Engine unit tests and prediction integration tests (existing) |
| Acceptance | **Met** |

## UC-10: Estimated days are never confused with recorded ones

| | |
|---|---|
| Complaint | Confusing projected period days with logged ones |
| Evidence | L-06 (a design note from Ovia's help page, not a complaint) |
| SheCare status | **EXISTING.** Estimates are stored apart from confirmed records. The calendar uses separate `estimated_period` and `confirmed_period` kinds with distinct styling and a badge. An estimate becomes a record only when the member confirms it ("My period started today") |
| Tests | Calendar integration tests; the UC-01 test checks both kinds |

## UC-11: Billing transparency and cancellation

| | |
|---|---|
| Complaint | Charged after cancelling; unclear subscriptions; price higher than expected |
| Evidence | E-11, E-12, E-13 (verified, Trustpilot) |
| SheCare status | **NOT DONE: payments are deferred by your decision.** The webhook and entitlement ledger exist. A cancel endpoint exists (`POST /subscription/cancel`). Checkout is blocked |
| Requirements for when payments are enabled | Show the price, renewal date and cancel link on one screen. Cancel in one step, inside the app. Send an email receipt with the cancel link. Make no charge after a cancel (the webhook test must cover it). Show no trial that converts silently. Each item needs a test before checkout is turned on |

## UC-12: Recording pregnancy test results

| | |
|---|---|
| Complaint | Could not record pregnancy test results |
| Evidence | E-14 (verified, a single review) |
| SheCare status | **NOT DONE.** SheCare has pregnancy events, appointments and documents (an uploaded file can hold a test result), but there is no structured "pregnancy test" record |
| Why not now | Adding a test-result record type touches clinical wording: what a positive result means, and when to seek care. It should be specified with the clinical reviewer (B9) |

## UC-13: Exporting data to switch apps

| | |
|---|---|
| Complaint | Exporting data is hard or paywalled |
| Evidence | L-09 (unreliable; not used as a justification) |
| SheCare status | **EXISTING.** Free export as `data.json` plus `timeline.csv`, and CSV import behind a feature flag |
