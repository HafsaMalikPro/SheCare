# UX improvement plan

| # | Improvement | State | Where |
|---|---|---|---|
| 1 | "Estimates are off" card, with logging still one tap away | Done | `prediction-card.tsx` |
| 2 | "Estimates are paused" card during a recorded pregnancy | Done | `prediction-card.tsx` |
| 3 | Undo in the delete toast | Done | `record-workspace.tsx`, `periods.tsx` |
| 4 | Privacy Center → "Recently deleted" (restore / delete now) | Done | `privacy/page.tsx` |
| 5 | "Topics I don't want suggested" in Settings | Done | `settings-sections.tsx` |
| 6 | Undo for symptom deletes | Done | `symptoms/page.tsx` |
| 7 | Onboarding question "Show period estimates?", asked once inside the optional cycle-details step (no extra screen) | Done | `onboarding/page.tsx`; E2E `01-onboarding` |
| 8 | Explicit "breastfeeding" state that pauses estimates | Not done; needs clinical wording | — |
| 9 | Copy review of every estimate message by a clinician | Not done (B9) | — |

Rules followed: no modal interrupts logging, every choice is remembered, and every destructive action can be undone or is confirmed.
