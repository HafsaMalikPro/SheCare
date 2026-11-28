# Implementation roadmap (complaint-driven)

| Phase | Scope | State |
|---|---|---|
| 1: Data integrity and security | RLS on every owner table (65); encrypted Recently deleted; delete snapshots in the same transaction as the delete; restore re-checks integrity | **Done, tested** |
| 2: Cycle reliability | Switch estimates off everywhere; pause during a recorded pregnancy; abstain on irregular cycles (existing); estimated vs confirmed kept separate (existing) | **Done, tested** |
| 3: PCOS and irregular cycles | Abstain plus ranges (existing); PCOS module (existing); ability to disable predictions (done) | **Done**. A clinician copy review is pending |
| 4: UX | Hide topics; Undo; no streaks (existing); no upsell in logging (tested) | **Done**, including the onboarding estimates question |
| 5: Notifications | Granular, quiet hours, timezone, dedup, retries (existing); "disabled means silent" (tested) | **Done** (in-app). Email waits on B5 |
| 6: Privacy and monetization | No trackers (verified); billing requirements written | Tracker CI guard **done** (`scripts/check-no-trackers.mjs`, in CI). Billing is **deferred by your decision** |
| 7: Next, after clinical input | Pregnancy test record (UC-12); breastfeeding state; pregnancy-loss handling | Not started |
| 8: Next, research | First-party interviews (see `USER_COMPLAINT_ANALYSIS.md`) | Not started |
