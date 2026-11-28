# Feature gap analysis

Each competitor complaint compared with what SheCare's code actually does. Every "existing" behaviour was checked in code and tests on 26 Nov 2026.

| Need | Before this phase | Now | Remaining gap |
|---|---|---|---|
| Switch predictions off | Setting stored but ignored by the API | Honoured everywhere (UC-01) | — |
| Pause estimates during a recorded pregnancy | Estimates still shown | Paused (UC-08) | Postpartum and breastfeeding: relies on the engine's abstain rule, with no explicit "breastfeeding" state |
| Abstain on irregular or sparse history | Yes (engine) | Yes | — |
| Ranges and confidence, never one date | Yes | Yes | — |
| Estimated vs recorded kept separate | Yes | Yes | — |
| Hide pregnancy, fertility or postpartum topics | No | Yes (UC-02) | Dashboard cards from life-stage modules depend on the module being enabled. Disabling the module already hides them |
| Recover from accidental deletes | No (hard delete) | 30-day Recently deleted plus Undo (UC-03) | Custom symptoms and clinician references are not snapshotted. Documents (files) are not covered. Clinician deletes skip the snapshot on purpose (it is reference data, not health history) |
| Export | JSON plus CSV, free | Same | No direct import from Flo or Clue export formats (generic CSV import is flag-gated) |
| Granular notifications, quiet hours, timezone, dedup, retries | Yes | Yes, plus a "disabled means silent" test | Email channel waits on an SMTP provider (B5) |
| No trackers or ads | Yes | Yes, enforced by a CI guard | — |
| No upsell in tracking flows | Yes | Yes, plus a Chrome test | Must be re-tested when payments are enabled |
| Transparent billing and one-step cancel | Endpoint only | Requirements written (UC-11) | Blocked by the decision to defer payments |
| Pregnancy test record | No | No | Needs clinical specification (UC-12) |
| Streaks or guilt mechanics | None (by design) | None | — |
